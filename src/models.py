"""Veri modelleri ve kimlik normalizasyonu."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

DOI_PREFIX_RE = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", re.IGNORECASE)


def normalize_doi(raw_doi: str) -> str:
    """DOI metninden https://doi.org/, dx.doi.org, doi: öneklerini ve boşlukları temizler."""
    cleaned = DOI_PREFIX_RE.sub("", (raw_doi or "").strip())
    return cleaned.strip().rstrip(".").lower()


def normalize_pmcid(raw_pmcid: str) -> str:
    """PMCID değerini standart 'PMC12345' biçimine getirir."""
    cleaned = (raw_pmcid or "").strip().upper()
    if not cleaned:
        return ""
    if cleaned.isdigit():
        return f"PMC{cleaned}"
    return cleaned


@dataclass
class Article:
    """PubMed, ScienceDirect/Crossref veya Europe PMC'den çekilen ham makale."""

    source: str  # "PubMed" | "ScienceDirect" | "Europe PMC"
    title: str
    abstract: str
    journal: str
    published_date: str  # YYYY-MM-DD
    url: str
    doi: str = ""
    pmid: str = ""
    pmcid: str = ""
    authors: list[str] = field(default_factory=list)
    publication_types: list[str] = field(default_factory=list)
    topic_tags: list[str] = field(default_factory=list)
    evidence_score: float = 0.0

    def __post_init__(self) -> None:
        self.doi = normalize_doi(self.doi)
        self.pmid = (self.pmid or "").strip()
        self.pmcid = normalize_pmcid(self.pmcid)

    @property
    def canonical_id(self) -> str:
        """Kaynaklar arası tekil kimlik (öncelik DOI, sonra PMID, sonra PMCID, sonra başlık)."""
        if self.doi:
            return f"doi:{self.doi}"
        if self.pmid:
            return f"pmid:{self.pmid}"
        if self.pmcid:
            return f"pmcid:{self.pmcid}"
        normalized = "".join(ch for ch in self.title.lower() if ch.isalnum())
        return f"title:{normalized[:120]}"


@dataclass
class CuratedArticle:
    """Yapay zeka tarafından seçilip PICO odaklı Türkçe klinik özet çıkarılan makale."""

    article: Article
    title_tr: str
    category: str
    evidence_level: str
    key_finding: str
    clinical_takeaway: str
    importance_score: int  # 1-10
    is_ai: bool = True
    population: str = ""
    intervention: str = ""
    limitations: str = ""
    tags: list[str] = field(default_factory=list)
    client_relevance_score: int = 8  # 1-10: bireysel/poliklinik danışan pratiği değeri
    flashcard_q: str = ""
    flashcard_a: str = ""
    prompt_version: str = "v2.1"
