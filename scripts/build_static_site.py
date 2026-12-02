"""GitHub Pages üzerinde 7/24 çalışan ücretsiz mobil PWA (docs/) oluşturucu.

Özellikler:
- Telif güvenliği: Ham İngilizce abstract metinleri herkese açık docs/data/articles.json içine
  KONULMAZ; yalnızca özgün Türkçe PICO sentezi ve tam akademik atıf (Dergi, Yazar, Yıl, DOI) yayınlanır.
- Gözlemlenebilirlik: Her çalışmada GitHub Actions Job Summary ($GITHUB_STEP_SUMMARY) ve
  opsiyonel Telegram/Webhook günlük pipeline raporu üretir.
"""

from __future__ import annotations

import argparse
import html
import json
import logging
import os
import re
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.config import Settings
from src.curator import (
    batch_translate_and_summarize,
    compute_evidence_score,
    is_human_clinical_study,
    normalize_category,
    normalize_evidence_level,
)
from src.dedup import deduplicate_articles
from src.fetchers import (
    fetch_europe_pmc_articles,
    fetch_pubmed_articles,
    fetch_sciencedirect_articles,
)
from src.models import Article, CuratedArticle
from src.storage import ArticleStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("build_static_site")

STATIC_SRC = PROJECT_ROOT / "src" / "web" / "static"
DOCS_DIR = PROJECT_ROOT / "docs"
DOCS_DATA_PATH = DOCS_DIR / "data" / "articles.json"
HTML_TAG_RE = re.compile(r"<[^>]+>")

SUB_TAG_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Obezite", ("obezite", "obesity", "kilo kayb", "weight loss", "vki", "bmi")),
    ("Diyabet", ("diyabet", "diabetes", "hba1c", "glisemik", "insülin", "insulin")),
    ("Mikrobiyota", ("mikrobiyota", "microbiota", "probiyotik", "prebiyotik", "bağırsak", "ibs", "fodmap")),
    ("PKOS", ("pkos", "pcos", "polikistik")),
    ("Gebelik", ("gebelik", "pregnancy", "gestasyonel", "emzirme")),
    ("Menopoz", ("menopoz", "menopause", "postmenopozal")),
    ("Sporcu", ("sporcu", "egzersiz", "kreatin", "kas kütlesi", "direnç", "athlet")),
    ("Akdeniz Diyeti", ("akdeniz diyeti", "mediterranean diet")),
    ("GLP-1", ("glp-1", "semaglutid", "liraglutid", "tirzepatid")),
    ("Onkoloji", ("kanser", "cancer", "onkoloji", "kaşeksi")),
    ("Pediatri", ("çocuk", "pediatri", "adolesan", "bebek", "infant")),
    ("Takviye", ("takviye", "omega-3", "d vitamini", "polifenol", "magnezyum", "demir")),
)


def _clean_text(text: str) -> str:
    return " ".join(HTML_TAG_RE.sub(" ", html.unescape(text or "")).split())


def _infer_tags(art: dict[str, Any]) -> list[str]:
    existing = art.get("tags") or []
    if existing:
        return [str(t).strip().lstrip("#") for t in existing[:4] if str(t).strip()]
    haystack = " ".join(
        [
            art.get("title_tr") or "",
            art.get("title") or "",
            art.get("key_finding") or "",
        ]
    ).lower()
    tags: list[str] = []
    for label, keywords in SUB_TAG_RULES:
        if any(kw in haystack for kw in keywords):
            tags.append(label)
        if len(tags) >= 3:
            break
    return tags


def _sanitize_public_article(art: dict[str, Any]) -> dict[str, Any]:
    """Herkese açık statik pakete yazılacak telif-güvenli (ham abstract içermeyen) kayıt."""
    return {
        "id": art.get("id") or "",
        "source": art.get("source") or "",
        "title": _clean_text(art.get("title") or ""),
        "title_tr": _clean_text(art.get("title_tr") or ""),
        "journal": _clean_text(art.get("journal") or ""),
        "published_date": (art.get("published_date") or "")[:10],
        "url": (art.get("url") or "").strip(),
        "doi": (art.get("doi") or "").strip(),
        "pmid": (art.get("pmid") or "").strip(),
        "pmcid": (art.get("pmcid") or "").strip(),
        "authors": list(art.get("authors") or [])[:5],
        "publication_types": list(art.get("publication_types") or []),
        "evidence_score": float(art.get("evidence_score") or 0.0),
        "category": normalize_category(art.get("category") or ""),
        "evidence_level": normalize_evidence_level(art.get("evidence_level") or ""),
        "population": _clean_text(art.get("population") or ""),
        "intervention": _clean_text(art.get("intervention") or ""),
        "key_finding": _clean_text(art.get("key_finding") or ""),
        "clinical_takeaway": _clean_text(art.get("clinical_takeaway") or ""),
        "limitations": _clean_text(art.get("limitations") or ""),
        "tags": _infer_tags(art),
        "client_relevance_score": int(art.get("client_relevance_score") or art.get("importance_score") or 8),
        "flashcard_q": _clean_text(art.get("flashcard_q") or ""),
        "flashcard_a": _clean_text(art.get("flashcard_a") or ""),
        "importance_score": int(art.get("importance_score") or 7),
        "prompt_version": art.get("prompt_version") or "v2.1",
        "is_ai_summarized": True,
    }


def _curated_to_public_dict(item: CuratedArticle) -> dict[str, Any]:
    art = item.article
    return _sanitize_public_article(
        {
            "id": art.canonical_id,
            "source": art.source,
            "title": art.title,
            "title_tr": item.title_tr,
            "journal": art.journal,
            "published_date": art.published_date,
            "url": art.url,
            "doi": art.doi,
            "pmid": art.pmid,
            "pmcid": art.pmcid,
            "authors": art.authors,
            "publication_types": art.publication_types,
            "evidence_score": art.evidence_score,
            "category": item.category,
            "evidence_level": item.evidence_level,
            "population": item.population,
            "intervention": item.intervention,
            "key_finding": item.key_finding,
            "clinical_takeaway": item.clinical_takeaway,
            "limitations": item.limitations,
            "tags": item.tags,
            "client_relevance_score": item.client_relevance_score,
            "flashcard_q": item.flashcard_q,
            "flashcard_a": item.flashcard_a,
            "importance_score": item.importance_score,
            "prompt_version": item.prompt_version,
        }
    )


def _load_existing_docs_articles() -> dict[str, dict[str, Any]]:
    if not DOCS_DATA_PATH.exists():
        return {}
    try:
        payload = json.loads(DOCS_DATA_PATH.read_text(encoding="utf-8"))
        return {a["id"]: a for a in payload.get("articles", []) if a.get("id")}
    except Exception as exc:
        logger.warning("Mevcut docs/data/articles.json okunamadı: %s", exc)
        return {}


def _copy_pwa_assets() -> None:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    for item in STATIC_SRC.iterdir():
        dest = DOCS_DIR / item.name
        if item.is_dir():
            if dest.exists():
                shutil.rmtree(dest)
            shutil.copytree(item, dest)
        else:
            shutil.copy2(item, dest)

    build_ver = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    index_path = DOCS_DIR / "index.html"
    if index_path.exists():
        html_txt = index_path.read_text(encoding="utf-8")
        html_txt = re.sub(r'\./styles\.css(\?v=[^"]*)?', f"./styles.css?v={build_ver}", html_txt)
        html_txt = re.sub(r'\./app\.js(\?v=[^"]*)?', f"./app.js?v={build_ver}", html_txt)
        index_path.write_text(html_txt, encoding="utf-8")

    sw_path = DOCS_DIR / "sw.js"
    if sw_path.exists():
        sw_txt = sw_path.read_text(encoding="utf-8")
        sw_txt = re.sub(
            r'const CACHE_NAME = "[^"]+";',
            f'const CACHE_NAME = "aydan-diet-pwa-{build_ver}";',
            sw_txt,
        )
        sw_path.write_text(sw_txt, encoding="utf-8")

    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")


def _is_eligible_dict(art: dict[str, Any], require_abstract: bool = False) -> bool:
    obj = Article(
        source=art.get("source") or "",
        title=art.get("title") or "",
        abstract=art.get("abstract") or "",
        journal=art.get("journal") or "",
        published_date=art.get("published_date") or "",
        url=art.get("url") or "",
        doi=art.get("doi") or "",
        pmid=art.get("pmid") or "",
        pmcid=art.get("pmcid") or "",
        publication_types=art.get("publication_types") or [],
    )
    return is_human_clinical_study(obj, require_abstract=require_abstract)


def _build_seen_lookup(articles_map: dict[str, dict[str, Any]]) -> dict[str, str]:
    seen: dict[str, str] = {}
    for aid, art in articles_map.items():
        seen[aid] = "seen"
        if art.get("doi"):
            seen[f"doi:{art['doi']}"] = "seen"
        if art.get("pmid"):
            seen[f"pmid:{art['pmid']}"] = "seen"
        if art.get("pmcid"):
            seen[f"pmcid:{art['pmcid']}"] = "seen"
    return seen


def _emit_pipeline_report(metrics: dict[str, Any]) -> None:
    """GitHub Actions Job Summary ve opsiyonel Telegram/Webhook günlük rapor bildirimi."""
    summary_line = (
        f"Dyt. Aydan Bilgin Literatür Raporu: "
        f"{metrics['raw_fetched']} tarandı -> {metrics['eligible_new']} yeni uygun -> "
        f"{metrics['translated_new']} Türkçeleştirildi -> Toplam {metrics['total_archive']} çalışma "
        f"({metrics['errors']} hata)"
    )
    logger.info("PIPELINE_REPORT: %s", summary_line)

    gh_summary = os.getenv("GITHUB_STEP_SUMMARY", "").strip()
    if gh_summary:
        md = (
            "### Günlük Literatür Tarama Özeti\n\n"
            "| Metrik | Değer |\n|---|---|\n"
            f"| Taranan ham kayıt | {metrics['raw_fetched']} |\n"
            f"| Filtreden geçen yeni çalışma | {metrics['eligible_new']} |\n"
            f"| Gemini ile Türkçeleştirilen | {metrics['translated_new']} |\n"
            f"| Toplam canlı arşiv (1 yıl) | {metrics['total_archive']} |\n"
            f"| Hata sayısı | {metrics['errors']} |\n"
        )
        try:
            with open(gh_summary, "a", encoding="utf-8") as fh:
                fh.write(md + "\n")
        except Exception:
            pass

    tg_token = os.getenv("TELEGRAM_ALERT_BOT_TOKEN", "").strip()
    tg_chat = os.getenv("TELEGRAM_ALERT_CHAT_ID", "").strip()
    if tg_token and tg_chat:
        try:
            requests.post(
                f"https://api.telegram.org/bot{tg_token}/sendMessage",
                json={"chat_id": tg_chat, "text": summary_line},
                timeout=10,
            )
        except Exception as exc:
            logger.warning("Telegram rapor bildirimi gönderilemedi: %s", exc)

    webhook_url = os.getenv("ALERT_WEBHOOK_URL", "").strip()
    if webhook_url:
        try:
            requests.post(webhook_url, json={"text": summary_line, "metrics": metrics}, timeout=10)
        except Exception as exc:
            logger.warning("Webhook rapor bildirimi gönderilemedi: %s", exc)


def build_from_local_db(settings: Settings) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    db = ArticleStore()
    rows = db.list_articles(ai_only=True, sort_by="newest", limit=300)
    merged: dict[str, dict[str, Any]] = {}
    # Yalnızca PICO v2.0+ (popülasyon/müdahale dolu) bulut kayıtlarını koru, üzerine güncel v2.1 DB'yi yaz
    for aid, art in _load_existing_docs_articles().items():
        if (
            _is_eligible_dict(art, require_abstract=False)
            and art.get("title_tr")
            and art.get("key_finding")
            and art.get("population")
            and int(art.get("client_relevance_score") or 8) >= 4
        ):
            merged[aid] = _sanitize_public_article(art)
    for r in rows:
        if _is_eligible_dict(r, require_abstract=True):
            sanitized = _sanitize_public_article(r)
            merged[sanitized["id"]] = sanitized

    articles = list(merged.values())
    articles.sort(
        key=lambda a: (
            int(a.get("client_relevance_score") or 7),
            a.get("published_date") or "",
            int(a.get("importance_score") or 0),
        ),
        reverse=True,
    )
    final_list = articles[:300]
    return final_list, {
        "raw_fetched": len(rows),
        "eligible_new": 0,
        "translated_new": 0,
        "total_archive": len(final_list),
        "errors": 0,
    }


def build_live(
    settings: Settings, days_back: int, max_new_translate: int
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    existing_map = _load_existing_docs_articles()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")

    kept: dict[str, dict[str, Any]] = {}
    for aid, art in existing_map.items():
        if (
            (art.get("published_date") or "") >= cutoff
            and _is_eligible_dict(art, require_abstract=False)
            and art.get("title_tr")
            and art.get("key_finding")
        ):
            sanitized = _sanitize_public_article(art)
            kept[sanitized["id"]] = sanitized

    run_settings = Settings(**{**settings.__dict__, "days_back": days_back})
    raw: list[Article] = []
    errors = 0
    for fetcher in (fetch_pubmed_articles, fetch_sciencedirect_articles, fetch_europe_pmc_articles):
        try:
            raw.extend(fetcher(run_settings))
        except Exception as exc:
            errors += 1
            logger.error("Kaynak tarama hatası (%s): %s", fetcher.__name__, exc)

    seen_ids = _build_seen_lookup(kept)
    unique = deduplicate_articles(raw, seen_ids=seen_ids)
    fresh_human: list[Article] = []
    for art in unique:
        if not is_human_clinical_study(art, require_abstract=True):
            continue
        if art.published_date < cutoff:
            continue
        art.evidence_score = compute_evidence_score(art)
        fresh_human.append(art)

    fresh_human.sort(key=lambda a: (a.published_date, a.evidence_score), reverse=True)
    to_translate = fresh_human[:max_new_translate]
    translated_count = 0

    if to_translate and settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here":
        translated = batch_translate_and_summarize(to_translate, settings, batch_size=6)
        for item in translated:
            if item.is_ai:
                d = _curated_to_public_dict(item)
                kept[d["id"]] = d
                translated_count += 1

    articles = list(kept.values())
    articles.sort(
        key=lambda a: (
            a.get("published_date") or "",
            int(a.get("importance_score") or 0),
            float(a.get("evidence_score") or 0.0),
        ),
        reverse=True,
    )
    final_list = articles[:300]
    metrics = {
        "raw_fetched": len(raw),
        "eligible_new": len(fresh_human),
        "translated_new": translated_count,
        "total_archive": len(final_list),
        "errors": errors,
    }
    return final_list, metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Statik 7/24 mobil PWA derleyici")
    parser.add_argument("--fetch-live", action="store_true", help="Canlı kaynakları tarayıp Gemini ile Türkçeleştirir.")
    parser.add_argument("--days-back", type=int, default=5, help="Canlı tarama gün penceresi.")
    parser.add_argument("--max-new", type=int, default=16, help="Her çalışmada Türkçeleştirilecek maks yeni çalışma.")
    args = parser.parse_args()

    settings = Settings.from_env()
    _copy_pwa_assets()

    if args.fetch_live:
        articles, metrics = build_live(settings, days_back=args.days_back, max_new_translate=args.max_new)
    else:
        articles, metrics = build_from_local_db(settings)

    by_source: dict[str, int] = {}
    for art in articles:
        src = art.get("source") or "Diğer"
        by_source[src] = by_source.get(src, 0) + 1

    payload = {
        "meta": {
            "recipient_name": settings.recipient_name,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "total_scanned": len(articles),
            "by_source": by_source,
            "repo_url": "https://github.com/yagib98/PubMed_Diet",
            "schema_version": "2.0",
        },
        "articles": articles,
    }

    DOCS_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    DOCS_DATA_PATH.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    _emit_pipeline_report(metrics)
    logger.info("Mobil PWA başarıyla oluşturuldu: %s (%d Türkçe çalışma)", DOCS_DIR, len(articles))


if __name__ == "__main__":
    main()
