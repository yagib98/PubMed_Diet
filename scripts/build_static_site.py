"""GitHub Pages üzerinde 7/24 çalışan ücretsiz mobil PWA (docs/) oluşturucu.

Kullanım:
  python scripts/build_static_site.py                # Lokal veritabanından docs/ üretir
  python scripts/build_static_site.py --fetch-live   # PubMed+ScienceDirect+Europe PMC tarar, Gemini ile Türkçeleştirir ve docs/ üretir
"""

from __future__ import annotations

import argparse
import html
import json
import logging
import re
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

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

HTML_TAG_RE = re.compile(r"<[^>]+>")


def _clean_text(text: str) -> str:
    return " ".join(HTML_TAG_RE.sub(" ", html.unescape(text or "")).split())


def _sanitize_public_article(art: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(art)
    cleaned["title"] = _clean_text(cleaned.get("title") or "")
    cleaned["title_tr"] = _clean_text(cleaned.get("title_tr") or "")
    cleaned["abstract"] = _clean_text(cleaned.get("abstract") or "")
    cleaned["category"] = normalize_category(cleaned.get("category") or "")
    cleaned["evidence_level"] = normalize_evidence_level(cleaned.get("evidence_level") or "")
    cleaned["is_bookmarked"] = False
    cleaned["user_note"] = ""
    return cleaned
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


def _curated_to_public_dict(item: CuratedArticle) -> dict[str, Any]:
    art = item.article
    return {
        "id": art.canonical_id,
        "source": art.source,
        "title": art.title,
        "abstract": art.abstract,
        "journal": art.journal,
        "published_date": art.published_date,
        "url": art.url,
        "doi": art.doi,
        "pmid": art.pmid,
        "authors": art.authors,
        "publication_types": art.publication_types,
        "topic_tags": art.topic_tags,
        "evidence_score": art.evidence_score,
        "title_tr": item.title_tr,
        "category": item.category,
        "evidence_level": item.evidence_level,
        "key_finding": item.key_finding,
        "clinical_takeaway": item.clinical_takeaway,
        "importance_score": item.importance_score,
        "is_ai_summarized": item.is_ai,
    }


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

    # Her dağıtımda tarayıcı/PWA önbellek uyumsuzluğunu tamamen önlemek için benzersiz sürüm damgası bas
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
        sw_txt = re.sub(r'const CACHE_NAME = "[^"]+";', f'const CACHE_NAME = "aydan-diet-pwa-{build_ver}";', sw_txt)
        sw_path.write_text(sw_txt, encoding="utf-8")

    # GitHub Pages'te Jekyll işlemesini devre dışı bırak
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")


def _is_eligible_dict(art: dict[str, Any]) -> bool:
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
    return is_human_clinical_study(obj, require_abstract=True)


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


def build_from_local_db(settings: Settings) -> list[dict[str, Any]]:
    db = ArticleStore()
    rows = db.list_articles(ai_only=True, sort_by="newest", limit=300)
    merged: dict[str, dict[str, Any]] = {}
    for aid, art in _load_existing_docs_articles().items():
        sanitized = _sanitize_public_article(art)
        if _is_eligible_dict(sanitized):
            merged[sanitized["id"]] = sanitized
    for r in rows:
        sanitized = _sanitize_public_article(r)
        if _is_eligible_dict(sanitized):
            merged[sanitized["id"]] = sanitized
    articles = list(merged.values())
    articles.sort(
        key=lambda a: (
            a.get("published_date") or "",
            int(a.get("importance_score") or 0),
            float(a.get("evidence_score") or 0.0),
        ),
        reverse=True,
    )
    return articles[:300]


def build_live(settings: Settings, days_back: int, max_new_translate: int) -> list[dict[str, Any]]:
    existing_map = _load_existing_docs_articles()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")

    # 1 yıldan eski veya uygunluk filtresine takılan kayıtları arşivden temizle
    kept: dict[str, dict[str, Any]] = {}
    for aid, art in existing_map.items():
        sanitized = _sanitize_public_article(art)
        if (sanitized.get("published_date") or "") >= cutoff and _is_eligible_dict(sanitized):
            kept[sanitized["id"]] = sanitized

    run_settings = Settings(**{**settings.__dict__, "days_back": days_back})
    raw: list[Article] = []
    raw.extend(fetch_pubmed_articles(run_settings))
    raw.extend(fetch_sciencedirect_articles(run_settings))
    raw.extend(fetch_europe_pmc_articles(run_settings))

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
    logger.info("Canlı taramada %d yeni aday bulundu; %d tanesi Türkçeleştiriliyor...", len(fresh_human), len(to_translate))

    if to_translate and settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here":
        translated = batch_translate_and_summarize(to_translate, settings, batch_size=8)
        for item in translated:
            if item.is_ai:
                d = _curated_to_public_dict(item)
                kept[d["id"]] = d
        logger.info("Toplam %d yeni çalışma Türkçeleştirilip eklendi.", len(translated))
    else:
        logger.warning("GEMINI_API_KEY tanımlı değil veya yeni aday yok; mevcut arşiv korunuyor.")

    articles = list(kept.values())
    articles.sort(
        key=lambda a: (
            a.get("published_date") or "",
            int(a.get("importance_score") or 0),
            float(a.get("evidence_score") or 0.0),
        ),
        reverse=True,
    )
    return articles[:300]


def main() -> None:
    parser = argparse.ArgumentParser(description="Statik 7/24 mobil PWA derleyici")
    parser.add_argument("--fetch-live", action="store_true", help="Canlı kaynakları tarayıp Gemini ile Türkçeleştirir.")
    parser.add_argument("--days-back", type=int, default=5, help="Canlı tarama gün penceresi.")
    parser.add_argument("--max-new", type=int, default=16, help="Her çalışmada Türkçeleştirilecek maks yeni çalışma.")
    args = parser.parse_args()

    settings = Settings.from_env()
    _copy_pwa_assets()

    if args.fetch_live:
        articles = build_live(settings, days_back=args.days_back, max_new_translate=args.max_new)
    else:
        articles = build_from_local_db(settings)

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
        },
        "articles": articles,
    }

    DOCS_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    DOCS_DATA_PATH.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    logger.info("Mobil PWA başarıyla oluşturuldu: %s (%d Türkçe çalışma)", DOCS_DIR, len(articles))


if __name__ == "__main__":
    main()
