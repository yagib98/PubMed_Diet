"""Makale tekilleştirme ve daha önce gönderilmiş makalelerin takibi."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.config import SEEN_ARTICLES_PATH
from src.models import Article

logger = logging.getLogger(__name__)


def load_seen_ids(path: Path = SEEN_ARTICLES_PATH) -> dict[str, str]:
    """Daha önce gönderilmiş makale kimliklerini {canonical_id: YYYY-MM-DD} olarak yükler."""
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {str(k): str(v) for k, v in data.items()}
    except Exception as exc:
        logger.warning("seen_articles.json okunamadı, sıfırdan başlanıyor: %s", exc)
    return {}


def save_seen_ids(
    seen: dict[str, str],
    new_articles: list[Article],
    path: Path = SEEN_ARTICLES_PATH,
    retention_days: int = 90,
) -> None:
    """Yeni gönderilen makaleleri ekler ve 90 günden eski kayıtları temizler."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cutoff = (datetime.now(timezone.utc) - timedelta(days=retention_days)).strftime("%Y-%m-%d")

    updated = {k: v for k, v in seen.items() if v >= cutoff}
    for article in new_articles:
        updated[article.canonical_id] = today
        if article.doi:
            updated[f"doi:{article.doi.lower().strip()}"] = today
        if article.pmid:
            updated[f"pmid:{article.pmid.strip()}"] = today

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(updated, indent=2, ensure_ascii=False, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def deduplicate_articles(
    articles: list[Article],
    seen_ids: dict[str, str],
) -> list[Article]:
    """Kaynaklar arası tekrarları ve daha önce gönderilen makaleleri eler."""
    by_key: dict[str, Article] = {}
    seen_titles: set[str] = set()

    for art in articles:
        keys = [art.canonical_id]
        if art.doi:
            keys.append(f"doi:{art.doi.lower().strip()}")
        if art.pmid:
            keys.append(f"pmid:{art.pmid.strip()}")

        # Daha önce gönderildiyse atla
        if any(k in seen_ids for k in keys):
            continue

        norm_title = "".join(ch for ch in art.title.lower() if ch.isalnum())[:120]
        if not norm_title:
            continue

        existing = None
        for k in keys:
            if k in by_key:
                existing = by_key[k]
                break

        if existing is not None:
            # Daha uzun özet veya eksik metadata varsa zenginleştir
            if len(art.abstract) > len(existing.abstract):
                existing.abstract = art.abstract
            if not existing.doi and art.doi:
                existing.doi = art.doi
            if not existing.pmid and art.pmid:
                existing.pmid = art.pmid
            for pt in art.publication_types:
                if pt not in existing.publication_types:
                    existing.publication_types.append(pt)
            for tag in art.topic_tags:
                if tag not in existing.topic_tags:
                    existing.topic_tags.append(tag)
            continue

        if norm_title in seen_titles:
            continue

        seen_titles.add(norm_title)
        for k in keys:
            by_key[k] = art

    # Benzersiz nesneleri sırayı koruyarak döndür
    unique: list[Article] = []
    visited: set[int] = set()
    for art in by_key.values():
        if id(art) not in visited:
            visited.add(id(art))
            unique.append(art)

    logger.info("Tekilleştirme sonrası yeni aday makale sayısı: %d", len(unique))
    return unique
