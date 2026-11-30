"""Makale tekilleştirme (DOI / PMID / PMCID / başlık) ve gönderim geçmişi takibi."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.config import SEEN_ARTICLES_PATH
from src.models import Article, normalize_doi, normalize_pmcid

logger = logging.getLogger(__name__)


def _article_lookup_keys(art: Article) -> list[str]:
    """Bir makale için normalize edilmiş tüm çapraz kaynak eşleştirme anahtarlarını üretir."""
    keys: list[str] = []
    doi = normalize_doi(art.doi)
    pmid = (art.pmid or "").strip()
    pmcid = normalize_pmcid(art.pmcid)
    norm_title = "".join(ch for ch in (art.title or "").lower() if ch.isalnum())[:120]

    if doi:
        keys.append(f"doi:{doi}")
    if pmid:
        keys.append(f"pmid:{pmid}")
    if pmcid:
        keys.append(f"pmcid:{pmcid}")
    if norm_title:
        keys.append(f"title:{norm_title}")
    return keys


def _normalize_seen_map(raw_seen: dict[str, str]) -> set[str]:
    """seen_ids sözlüğündeki anahtarları DOI/PMCID önek ve büyük/küçük harf farklarından arındırır."""
    normalized: set[str] = set()
    for key in raw_seen:
        k = str(key).strip()
        lower = k.lower()
        if lower.startswith("doi:"):
            normalized.add(f"doi:{normalize_doi(k[4:])}")
        elif lower.startswith("http://") or lower.startswith("https://"):
            normalized.add(f"doi:{normalize_doi(k)}")
        elif lower.startswith("pmcid:"):
            normalized.add(f"pmcid:{normalize_pmcid(k[6:])}")
        elif lower.startswith("pmid:"):
            normalized.add(f"pmid:{k[5:].strip()}")
        else:
            normalized.add(lower)
    return normalized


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
    """Yeni gönderilen makaleleri DOI/PMID/PMCID bazlı ekler ve eski kayıtları temizler."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cutoff = (datetime.now(timezone.utc) - timedelta(days=retention_days)).strftime("%Y-%m-%d")

    updated = {k: v for k, v in seen.items() if v >= cutoff}
    for article in new_articles:
        for key in _article_lookup_keys(article):
            if not key.startswith("title:"):
                updated[key] = today
        updated[article.canonical_id] = today

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(updated, indent=2, ensure_ascii=False, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def deduplicate_articles(
    articles: list[Article],
    seen_ids: dict[str, str],
) -> list[Article]:
    """PubMed, ScienceDirect ve Europe PMC arası DOI/PMID/PMCID/başlık tekrarlarını tekilleştirir."""
    normalized_seen = _normalize_seen_map(seen_ids)
    by_key: dict[str, Article] = {}

    for art in articles:
        keys = _article_lookup_keys(art)
        if not keys:
            continue

        # Daha önce işlendiyse atla
        if any(k in normalized_seen for k in keys):
            continue

        existing = None
        for k in keys:
            if k in by_key:
                existing = by_key[k]
                break

        if existing is not None:
            # Daha uzun özet veya eksik metadata varsa mevcut kaydı zenginleştir
            if len(art.abstract) > len(existing.abstract):
                existing.abstract = art.abstract
            if not existing.doi and art.doi:
                existing.doi = art.doi
            if not existing.pmid and art.pmid:
                existing.pmid = art.pmid
            if not existing.pmcid and art.pmcid:
                existing.pmcid = art.pmcid
            if not existing.url and art.url:
                existing.url = art.url
            for pt in art.publication_types:
                if pt not in existing.publication_types:
                    existing.publication_types.append(pt)
            for tag in art.topic_tags:
                if tag not in existing.topic_tags:
                    existing.topic_tags.append(tag)
            # Yeni kimlik anahtarlarını da aynı nesneye bağla
            for k in _article_lookup_keys(existing):
                by_key[k] = existing
            continue

        for k in keys:
            by_key[k] = art

    unique: list[Article] = []
    visited: set[int] = set()
    for art in by_key.values():
        if id(art) not in visited:
            visited.add(id(art))
            unique.append(art)

    logger.info("Tekilleştirme sonrası yeni aday makale sayısı: %d", len(unique))
    return unique
