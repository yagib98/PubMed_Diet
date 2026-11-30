"""Veri modelleri."""

from __future__ import annotations

from dataclasses import dataclass, field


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
    authors: list[str] = field(default_factory=list)
    publication_types: list[str] = field(default_factory=list)
    topic_tags: list[str] = field(default_factory=list)
    evidence_score: float = 0.0

    @property
    def canonical_id(self) -> str:
        """Kaynaklar arası tekil kimlik (öncelik DOI, sonra PMID, sonra başlık)."""
        if self.doi:
            return f"doi:{self.doi.lower().strip()}"
        if self.pmid:
            return f"pmid:{self.pmid.strip()}"
        normalized = "".join(ch for ch in self.title.lower() if ch.isalnum())
        return f"title:{normalized[:120]}"


@dataclass
class CuratedArticle:
    """Yapay zeka tarafından seçilip Türkçe klinik özet çıkarılan makale."""

    article: Article
    title_tr: str
    category: str
    evidence_level: str
    key_finding: str
    clinical_takeaway: str
    importance_score: int  # 1-10
    is_ai: bool = True
