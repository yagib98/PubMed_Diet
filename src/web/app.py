"""FastAPI web uygulaması ve REST API uç noktaları."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv, set_key
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.config import PROJECT_ROOT, Settings
from src.curator import (
    batch_translate_and_summarize,
    compute_evidence_score,
    curate_and_summarize,
    is_human_clinical_study,
    summarize_single_article,
)
from src.dedup import deduplicate_articles
from src.fetchers import (
    fetch_europe_pmc_articles,
    fetch_pubmed_articles,
    fetch_sciencedirect_articles,
)
from src.formatter import format_whatsapp_messages
from src.models import Article, CuratedArticle
from src.storage import ArticleStore

logger = logging.getLogger(__name__)

STATIC_DIR = Path(__file__).resolve().parent / "static"
ENV_FILE = PROJECT_ROOT / ".env"


class ScanRequest(BaseModel):
    days_back: int = Field(default=5, ge=1, le=365)
    max_ai_articles: int = Field(default=20, ge=1, le=100)
    run_ai: bool = Field(default=True)


class TranslateBatchRequest(BaseModel):
    limit: int = Field(default=24, ge=1, le=100)


class ClinicalAskRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=600)


class SummarizeLinkRequest(BaseModel):
    identifier: str = Field(..., min_length=4, max_length=300)


class BookmarkRequest(BaseModel):
    bookmarked: bool


class NoteRequest(BaseModel):
    note: str = Field(default="", max_length=2000)


class SettingsUpdateRequest(BaseModel):
    gemini_api_key: str | None = None
    gemini_model: str | None = None
    recipient_name: str | None = None
    elsevier_api_key: str | None = None
    ncbi_email: str | None = None


def _dict_to_article(row: dict[str, Any]) -> Article:
    return Article(
        source=row["source"],
        title=row["title"],
        abstract=row["abstract"],
        journal=row["journal"],
        published_date=row["published_date"],
        url=row["url"],
        doi=row["doi"],
        pmid=row["pmid"],
        authors=row["authors"],
        publication_types=row["publication_types"],
        topic_tags=row["topic_tags"],
        evidence_score=row["evidence_score"],
    )


def _dict_to_curated(row: dict[str, Any]) -> CuratedArticle:
    art = _dict_to_article(row)
    finding = row["key_finding"] or (
        (row["abstract"][:260] + "...") if len(row["abstract"]) > 260 else row["abstract"]
    )
    takeaway = (
        row["clinical_takeaway"]
        or "Detaylı metodoloji ve klinik değerlendirme için orijinal makale bağlantısını inceleyiniz."
    )
    return CuratedArticle(
        article=art,
        title_tr=row["title_tr"] or row["title"],
        category=row["category"] or "Klinik Beslenme",
        evidence_level=row["evidence_level"] or "Hakemli Klinik Çalışma",
        key_finding=finding,
        clinical_takeaway=takeaway,
        importance_score=row["importance_score"] or 8,
    )


def create_app(store: ArticleStore | None = None) -> FastAPI:
    app = FastAPI(
        title="Dyt. Aydan Bilgin — Kanıta Dayalı Beslenme Literatür Takip",
        version="1.0.0",
    )
    db = store or ArticleStore()
    app.state.store = db

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
        icons_dir = STATIC_DIR / "icons"
        if icons_dir.exists():
            app.mount("/icons", StaticFiles(directory=str(icons_dir)), name="icons")

    @app.get("/", include_in_schema=False)
    def serve_index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/manifest.json", include_in_schema=False)
    def serve_manifest() -> FileResponse:
        return FileResponse(STATIC_DIR / "manifest.json", media_type="application/manifest+json")

    @app.get("/sw.js", include_in_schema=False)
    def serve_sw() -> FileResponse:
        return FileResponse(STATIC_DIR / "sw.js", media_type="application/javascript")

    @app.get("/styles.css", include_in_schema=False)
    def serve_styles() -> FileResponse:
        return FileResponse(STATIC_DIR / "styles.css", media_type="text/css")

    @app.get("/app.js", include_in_schema=False)
    def serve_app_js() -> FileResponse:
        return FileResponse(STATIC_DIR / "app.js", media_type="application/javascript")

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok"}

    @app.get("/api/stats")
    def get_stats() -> dict[str, Any]:
        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        stats = db.get_stats()
        gemini_ready = bool(
            settings.gemini_api_key
            and settings.gemini_api_key != "your_gemini_api_key_here"
        )
        return {
            **stats,
            "recipient_name": settings.recipient_name,
            "gemini_configured": gemini_ready,
            "gemini_model": settings.gemini_model,
            "whatsapp_provider": settings.whatsapp_provider,
            "whatsapp_ready": settings.whatsapp_provider != "dry_run" and bool(settings.whatsapp_to),
        }

    @app.get("/api/articles")
    def list_articles(
        category: str = Query(default=""),
        evidence_level: str = Query(default=""),
        source: str = Query(default=""),
        q: str = Query(default=""),
        bookmarked_only: bool = Query(default=False),
        ai_only: bool = Query(default=False),
        sort_by: str = Query(default="newest"),
        limit: int = Query(default=250, ge=1, le=500),
    ) -> dict[str, Any]:
        items = db.list_articles(
            category=category,
            evidence_level=evidence_level,
            source=source,
            query=q,
            bookmarked_only=bookmarked_only,
            ai_only=ai_only,
            sort_by=sort_by,
            limit=limit,
        )
        return {"count": len(items), "articles": items}

    @app.post("/api/scan")
    def run_live_scan(req: ScanRequest) -> dict[str, Any]:
        """PubMed, ScienceDirect ve Europe PMC'den canlı tarama yapar ve kaydeder."""
        load_dotenv(ENV_FILE, override=True)
        base = Settings.from_env()
        settings = Settings(
            **{
                **base.__dict__,
                "days_back": req.days_back,
                "max_articles": req.max_ai_articles,
            }
        )

        raw_articles: list[Article] = []
        per_topic = 35 if req.days_back >= 90 else 15
        epmc_size = 60 if req.days_back >= 90 else 30
        raw_articles.extend(fetch_pubmed_articles(settings, max_per_topic=per_topic))
        raw_articles.extend(fetch_sciencedirect_articles(settings))
        raw_articles.extend(fetch_europe_pmc_articles(settings, page_size=epmc_size))

        unique = deduplicate_articles(raw_articles, seen_ids={})
        human_only: list[Article] = []
        for art in unique:
            if not is_human_clinical_study(art):
                continue
            art.evidence_score = compute_evidence_score(art)
            human_only.append(art)

        new_added = db.upsert_articles(human_only)

        ai_summarized = 0
        gemini_ready = bool(
            settings.gemini_api_key
            and settings.gemini_api_key != "your_gemini_api_key_here"
        )
        if req.run_ai and gemini_ready and human_only:
            # Idempotency & maliyet koruması: daha önce özetlenmiş DOI/PMID için asla ikinci kez Gemini çağırma
            already_summarized = db.get_summarized_lookup_keys()
            unsummarized_new = deduplicate_articles(human_only, seen_ids=already_summarized)
            if unsummarized_new:
                curated = curate_and_summarize(unsummarized_new, settings)
                ai_summarized = db.save_curated_summaries(curated, mark_ai=True)
            remaining = [
                _dict_to_article(r)
                for r in db.list_untranslated(limit=max(0, req.max_ai_articles - ai_summarized))
            ]
            if remaining:
                extra = batch_translate_and_summarize(remaining, settings, batch_size=6)
                ai_summarized += db.save_curated_summaries(extra, mark_ai=True)

        db.log_scan(
            days_back=req.days_back,
            total_fetched=len(human_only),
            new_added=new_added,
            ai_summarized=ai_summarized,
        )

        return {
            "total_fetched": len(human_only),
            "new_added": new_added,
            "ai_summarized": ai_summarized,
            "gemini_configured": gemini_ready,
            "stats": db.get_stats(),
        }

    @app.post("/api/translate-batch")
    def translate_batch_endpoint(req: TranslateBatchRequest) -> dict[str, Any]:
        """Henüz Türkçeleştirilmemiş çalışmaları paket halinde Türkçe klinik özete çevirir."""
        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        rows = db.list_untranslated(limit=req.limit)
        if not rows:
            return {"translated": 0, "remaining": 0, "stats": db.get_stats()}
        try:
            arts = [_dict_to_article(r) for r in rows]
            curated = batch_translate_and_summarize(arts, settings, batch_size=10)
            saved = db.save_curated_summaries(curated, mark_ai=True)
            stats = db.get_stats()
            remaining = max(0, stats["total_articles"] - stats["ai_summarized_count"])
            return {"translated": saved, "remaining": remaining, "stats": stats}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Toplu Türkçe çeviri hatası")
            raise HTTPException(status_code=500, detail=f"Türkçeleştirme hatası: {exc}") from exc

    @app.post("/api/articles/{article_id:path}/summarize")
    def summarize_article_endpoint(article_id: str) -> dict[str, Any]:
        row = db.get_article(article_id)
        if not row:
            raise HTTPException(status_code=404, detail="Makale bulunamadı.")
        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        try:
            curated = summarize_single_article(_dict_to_article(row), settings)
            db.save_curated_summaries([curated], mark_ai=True)
            return {"article": db.get_article(article_id)}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Tekil özetleme hatası")
            raise HTTPException(status_code=500, detail=f"Gemini özetleme hatası: {exc}") from exc

    @app.post("/api/articles/{article_id:path}/bookmark")
    def toggle_bookmark(article_id: str, req: BookmarkRequest) -> dict[str, Any]:
        updated = db.set_bookmark(article_id, req.bookmarked)
        if not updated:
            raise HTTPException(status_code=404, detail="Makale bulunamadı.")
        return {"article": updated}

    @app.post("/api/articles/{article_id:path}/note")
    def save_note(article_id: str, req: NoteRequest) -> dict[str, Any]:
        updated = db.set_note(article_id, req.note)
        if not updated:
            raise HTTPException(status_code=404, detail="Makale bulunamadı.")
        return {"article": updated}

    @app.get("/api/digest-preview")
    def digest_preview(limit: int = Query(default=5, ge=1, le=10)) -> dict[str, Any]:
        """WhatsApp'ta paylaşmaya hazır günlük bülten metnini üretir."""
        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        top_rows = db.list_articles(limit=limit)
        curated = [_dict_to_curated(r) for r in top_rows]
        stats = db.get_stats()
        messages = format_whatsapp_messages(
            curated_articles=curated,
            recipient_name=settings.recipient_name,
            total_scanned=stats["total_articles"],
        )
        return {"messages": messages, "article_count": len(curated)}

    @app.get("/api/settings")
    def get_settings() -> dict[str, Any]:
        load_dotenv(ENV_FILE, override=True)
        s = Settings.from_env()
        has_gemini = bool(s.gemini_api_key and s.gemini_api_key != "your_gemini_api_key_here")
        return {
            "recipient_name": s.recipient_name,
            "gemini_configured": has_gemini,
            "gemini_key_masked": f"...{s.gemini_api_key[-6:]}" if has_gemini and len(s.gemini_api_key) >= 6 else "",
            "gemini_model": s.gemini_model,
            "elsevier_configured": bool(s.elsevier_api_key),
            "ncbi_email": s.ncbi_email,
            "whatsapp_provider": s.whatsapp_provider,
        }

    @app.post("/api/settings")
    def update_settings(req: SettingsUpdateRequest) -> dict[str, Any]:
        if not ENV_FILE.exists():
            ENV_FILE.write_text("", encoding="utf-8")

        updates = {
            "GEMINI_API_KEY": req.gemini_api_key,
            "GEMINI_MODEL": req.gemini_model,
            "RECIPIENT_NAME": req.recipient_name,
            "ELSEVIER_API_KEY": req.elsevier_api_key,
            "NCBI_EMAIL": req.ncbi_email,
        }
        for key, value in updates.items():
            if value is not None:
                cleaned = value.strip()
                set_key(str(ENV_FILE), key, cleaned)
                os.environ[key] = cleaned

        return get_settings()

    @app.post("/api/ask")
    def clinical_ask(req: ClinicalAskRequest) -> dict[str, Any]:
        """Kaynakçalı klinik soru-cevap: yerel arşiv + canlı Europe PMC üzerinden kanıtlı Türkçe yanıt."""
        import requests as req_lib

        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        q = req.question.strip()

        # 1. Yerel 1 yıllık Türkçe arşivden ilgili çalışmaları bul
        local_matches = db.list_articles(query=q, ai_only=True, limit=6)
        sources: list[dict[str, Any]] = []
        seen_urls: set[str] = set()
        for r in local_matches:
            if r.get("url") and r["url"] not in seen_urls:
                seen_urls.add(r["url"])
                sources.append(
                    {
                        "title": r.get("title_tr") or r.get("title"),
                        "journal": r.get("journal"),
                        "year": (r.get("published_date") or "")[:4],
                        "evidence_level": r.get("evidence_level"),
                        "url": r.get("url"),
                        "summary": r.get("key_finding") or (r.get("abstract") or "")[:500],
                    }
                )

        # 2. Canlı Europe PMC taraması ile güncel makaleler ekle
        try:
            resp = req_lib.get(
                "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
                params={
                    "query": f'({q}) AND (SRC:MED) AND (PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Practice Guideline")',
                    "format": "json",
                    "resultType": "core",
                    "pageSize": "6",
                    "sort": "P_PDATE_D desc",
                },
                timeout=15,
            )
            if resp.ok:
                for item in resp.json().get("resultList", {}).get("result", []):
                    pmid = str(item.get("pmid") or "").strip()
                    doi = str(item.get("doi") or "").strip()
                    url = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else (f"https://doi.org/{doi}" if doi else "")
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)
                    sources.append(
                        {
                            "title": (item.get("title") or "").strip(),
                            "journal": item.get("journalTitle") or "Europe PMC",
                            "year": str(item.get("pubYear") or ""),
                            "evidence_level": "Hakemli Klinik Çalışma",
                            "url": url,
                            "summary": (item.get("abstractText") or "")[:700],
                        }
                    )
        except Exception as exc:
            logger.warning("Canlı Europe PMC soru tarama hatası: %s", exc)

        sources = sources[:6]
        if not sources:
            return {
                "answer": "Bu soruyla doğrudan eşleşen hakemli bir klinik beslenme çalışması bulunamadı. Farklı anahtar kelimelerle (ör. İngilizce terim ekleyerek) tekrar deneyebilirsiniz.",
                "sources": [],
            }

        if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
            return {
                "answer": "Aşağıdaki gerçek hakemli çalışmalar sorunuzla eşleşti. Yapay zeka sentezi için Ayarlar'dan ücretsiz Gemini anahtarınızı ekleyebilirsiniz.",
                "sources": sources,
            }

        from src.curator import _generate_json_with_fallback

        numbered = [
            f"[{i+1}] {s['title']} ({s['journal']}, {s['year']}): {s['summary']}"
            for i, s in enumerate(sources)
        ]
        prompt = f"""Sen kanıta dayalı klinik beslenme uzmanısın. Dyt. Aydan Bilgin'in aşağıdaki klinik sorusunu YALNIZCA verilen numaralı bilimsel kaynaklara dayanarak Türkçe yanıtla.
- Her önemli iddianın sonuna ilgili kaynak numarasını [1], [2] şeklinde koy.
- Kaynaklarda olmayan bilgi veya referans ASLA uydurma; yeterli kanıt yoksa dürüstçe belirt.
- Dozaj, süre, popülasyon ve istatistiksel anlamlılık varsa vurgula.

Yalnızca şu JSON nesnesini döndür: {{"answer": "Markdown içermeyen, net, paragraflı ve [1], [2] atıflı Türkçe klinik yanıt."}}

Soru: {q}

Kaynaklar:
{chr(10).join(numbered)}
"""
        try:
            import json as json_lib
            raw = _generate_json_with_fallback(settings.gemini_api_key, settings.gemini_model, prompt)
            parsed = json_lib.loads(raw.strip().strip("`").replace("json\n", "", 1))
            return {"answer": parsed.get("answer") or "", "sources": sources}
        except Exception as exc:
            logger.warning("Klinik soru sentez hatası: %s", exc)
            return {
                "answer": "İlgili gerçek bilimsel kaynaklar aşağıda listelendi.",
                "sources": sources,
            }

    @app.post("/api/summarize-link")
    def summarize_link(req: SummarizeLinkRequest) -> dict[str, Any]:
        """PubMed URL, PMID veya DOI vererek tek tıkla Türkçe PICO özeti üretir."""
        import re as re_lib
        import requests as req_lib

        ident = req.identifier.strip()
        pmid_m = re_lib.search(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", ident)
        doi_m = re_lib.search(r"(10\.\d{4,9}/[^\s]+)", ident)
        if pmid_m:
            query = f"EXT_ID:{pmid_m.group(1)} AND SRC:MED"
        elif ident.isdigit():
            query = f"EXT_ID:{ident} AND SRC:MED"
        elif doi_m:
            query = f'DOI:"{doi_m.group(1).rstrip(".")}"'
        else:
            raise HTTPException(status_code=400, detail="Geçerli bir PubMed bağlantısı, PMID veya DOI giriniz.")

        resp = req_lib.get(
            "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
            params={"query": query, "format": "json", "resultType": "core", "pageSize": "1"},
            timeout=15,
        )
        results = resp.json().get("resultList", {}).get("result", []) if resp.ok else []
        if not results:
            raise HTTPException(status_code=404, detail="Bu PMID/DOI ile eşleşen makale bulunamadı.")

        item = results[0]
        pmid = str(item.get("pmid") or "").strip()
        doi = str(item.get("doi") or "").strip()
        art = Article(
            source="PubMed" if pmid else "Europe PMC",
            title=(item.get("title") or "").strip().rstrip("."),
            abstract=(item.get("abstractText") or "").strip(),
            journal=item.get("journalTitle") or "PubMed",
            published_date=(item.get("firstPublicationDate") or "")[:10],
            url=f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else f"https://doi.org/{doi}",
            doi=doi,
            pmid=pmid,
            pmcid=str(item.get("pmcid") or "").strip(),
            authors=[a.get("fullName", "") for a in (item.get("authorList", {}).get("author") or [])[:5] if a.get("fullName")],
            publication_types=[pt for pt in (item.get("pubTypeList", {}).get("pubType") or []) if pt],
        )
        art.evidence_score = compute_evidence_score(art)
        db.upsert_articles([art])

        load_dotenv(ENV_FILE, override=True)
        settings = Settings.from_env()
        try:
            curated = summarize_single_article(art, settings)
            db.save_curated_summaries([curated], mark_ai=True)
            return {"article": db.get_article(art.canonical_id)}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return app


app = create_app()
