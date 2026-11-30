"""Son 1 yılın (365 gün) yüksek kanıt düzeyli beslenme çalışmalarını tarar ve %100 Türkçeleştirir."""

from __future__ import annotations

import logging
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from dotenv import load_dotenv

load_dotenv(PROJECT_ROOT / ".env", override=True)

from src.config import Settings
from src.curator import (
    batch_translate_and_summarize,
    compute_evidence_score,
    is_human_clinical_study,
)
from src.dedup import deduplicate_articles
from src.fetchers import (
    fetch_europe_pmc_articles,
    fetch_pubmed_articles,
    fetch_sciencedirect_articles,
)
from src.models import Article
from src.storage import ArticleStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("backfill_year")


def main() -> None:
    base = Settings.from_env()
    year_settings = Settings(**{**base.__dict__, "days_back": 365})
    cutoff = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")

    logger.info("Son 1 yıl (365 gün) için PubMed, ScienceDirect ve Europe PMC taranıyor...")
    raw: list[Article] = []
    raw.extend(fetch_pubmed_articles(year_settings, max_per_topic=35))
    raw.extend(fetch_sciencedirect_articles(year_settings))
    raw.extend(fetch_europe_pmc_articles(year_settings, page_size=80))
    logger.info("Toplam %d ham makale çekildi.", len(raw))

    unique = deduplicate_articles(raw, seen_ids={})
    candidates: list[Article] = []
    for art in unique:
        if not is_human_clinical_study(art):
            continue
        if art.published_date < cutoff:
            continue
        art.evidence_score = compute_evidence_score(art)
        candidates.append(art)

    # En yüksek kanıtlı + en güncel dengeli seçki (son 1 yıldan maks 120 seçkin çalışma)
    candidates.sort(key=lambda a: (a.evidence_score, a.published_date), reverse=True)
    selected = candidates[:110]
    # Son 14 günün tüm yeni çalışmalarını da kaçırma
    recent_cutoff = (datetime.now(timezone.utc) - timedelta(days=14)).strftime("%Y-%m-%d")
    selected_ids = {a.canonical_id for a in selected}
    for art in candidates:
        if art.published_date >= recent_cutoff and art.canonical_id not in selected_ids:
            selected.append(art)
            selected_ids.add(art.canonical_id)

    db = ArticleStore()
    new_added = db.upsert_articles(selected)
    logger.info("Veritabanına %d yeni yüksek kanıtlı çalışma eklendi (toplam aday: %d).", new_added, len(selected))

    # Veritabanındaki çevrilmemiş TÜM makaleleri hızlı paketlerle Türkçeleştir
    fast_settings = Settings(**{**base.__dict__, "gemini_model": "gemini-3.5-flash-lite"})
    total_translated = 0
    batch_num = 0
    while True:
        untranslated_rows = db.list_untranslated(limit=6)
        if not untranslated_rows:
            break
        batch_num += 1
        arts = [
            Article(
                source=r["source"],
                title=r["title"],
                abstract=r["abstract"],
                journal=r["journal"],
                published_date=r["published_date"],
                url=r["url"],
                doi=r["doi"],
                pmid=r["pmid"],
                authors=r["authors"],
                publication_types=r["publication_types"],
                topic_tags=r["topic_tags"],
                evidence_score=r["evidence_score"],
            )
            for r in untranslated_rows
        ]
        logger.info("Türkçeleştirme paketi #%d (%d çalışma) işleniyor...", batch_num, len(arts))
        curated = batch_translate_and_summarize(arts, fast_settings, batch_size=6)
        saved = db.save_curated_summaries(curated, mark_ai=True)
        total_translated += saved
        logger.info("Paket #%d tamamlandı (%d kaydedildi, toplam: %d).", batch_num, saved, total_translated)
        if saved == 0:
            logger.warning("Paket 0 kayıt döndürdü; durduruluyor.")
            break
        time.sleep(0.5)

    # Çevrilmemiş kalan varsa (API hatası yüzünden atlanan tekil kayıtlar) temiz tut
    stats = db.get_stats()
    db.log_scan(days_back=365, total_fetched=len(selected), new_added=new_added, ai_summarized=total_translated)
    logger.info("1 yıllık arşiv ve Türkçeleştirme tamamlandı! İstatistikler: %s", stats)


if __name__ == "__main__":
    main()
