"""PubMed (NCBI E-utilities) resmi API üzerinden yüksek kanıt düzeyli makale çekici."""

from __future__ import annotations

import logging
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import requests

from src.config import (
    PUBMED_EVIDENCE_FILTER,
    PUBMED_EXCLUSION_FILTER,
    PUBMED_TOPIC_QUERIES,
    Settings,
)
from src.models import Article

logger = logging.getLogger(__name__)

ESEARCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
EFETCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"

MONTH_MAP = {
    "jan": "01",
    "feb": "02",
    "mar": "03",
    "apr": "04",
    "may": "05",
    "jun": "06",
    "jul": "07",
    "aug": "08",
    "sep": "09",
    "oct": "10",
    "nov": "11",
    "dec": "12",
}


def _parse_pub_date(article_el: ET.Element) -> str:
    """PubMed XML'inden YYYY-MM-DD formatında tarih çıkarır."""
    for path in (
        ".//Article/ArticleDate",
        ".//JournalIssue/PubDate",
        ".//PubmedData/History/PubMedPubDate[@PubStatus='pubmed']",
    ):
        el = article_el.find(path)
        if el is None:
            continue
        year = (el.findtext("Year") or "").strip()
        if not year:
            medline_date = (el.findtext("MedlineDate") or "").strip()
            year = medline_date[:4] if len(medline_date) >= 4 else ""
        if not year.isdigit():
            continue
        month_raw = (el.findtext("Month") or "01").strip().lower()
        month = MONTH_MAP.get(month_raw[:3], month_raw.zfill(2) if month_raw.isdigit() else "01")
        day_raw = (el.findtext("Day") or "01").strip()
        day = day_raw.zfill(2) if day_raw.isdigit() else "01"
        return f"{year}-{month}-{day}"
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _extract_text(el: ET.Element | None) -> str:
    if el is None:
        return ""
    return " ".join("".join(el.itertext()).split())


def parse_pubmed_xml(xml_text: str, topic_by_pmid: dict[str, list[str]]) -> list[Article]:
    """PubMed efetch XML çıktısını Article nesnelerine dönüştürür."""
    articles: list[Article] = []
    if not xml_text.strip():
        return articles

    root = ET.fromstring(xml_text)
    for pubmed_article in root.findall(".//PubmedArticle"):
        pmid = (pubmed_article.findtext(".//MedlineCitation/PMID") or "").strip()
        title = _extract_text(pubmed_article.find(".//Article/ArticleTitle"))
        if not title:
            continue

        abstract_parts: list[str] = []
        for ab_el in pubmed_article.findall(".//Article/Abstract/AbstractText"):
            label = ab_el.attrib.get("Label", "").strip()
            text = _extract_text(ab_el)
            if not text:
                continue
            abstract_parts.append(f"{label}: {text}" if label else text)
        abstract = " ".join(abstract_parts)

        journal = (
            pubmed_article.findtext(".//Article/Journal/Title")
            or pubmed_article.findtext(".//Article/Journal/ISOAbbreviation")
            or "PubMed"
        ).strip()

        doi = ""
        pmcid = ""
        for aid in pubmed_article.findall(".//PubmedData/ArticleIdList/ArticleId"):
            id_type = aid.attrib.get("IdType")
            if id_type == "doi" and aid.text and not doi:
                doi = aid.text.strip()
            elif id_type == "pmc" and aid.text and not pmcid:
                pmcid = aid.text.strip()

        pub_types = [
            pt.text.strip()
            for pt in pubmed_article.findall(".//Article/PublicationTypeList/PublicationType")
            if pt.text and pt.text.strip()
        ]

        authors: list[str] = []
        for author in pubmed_article.findall(".//Article/AuthorList/Author")[:5]:
            last = (author.findtext("LastName") or "").strip()
            initials = (author.findtext("Initials") or "").strip()
            if last:
                authors.append(f"{last} {initials}".strip())

        published_date = _parse_pub_date(pubmed_article)
        url = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else (
            f"https://doi.org/{doi}" if doi else ""
        )

        articles.append(
            Article(
                source="PubMed",
                title=title.rstrip("."),
                abstract=abstract,
                journal=journal,
                published_date=published_date,
                url=url,
                doi=doi,
                pmid=pmid,
                pmcid=pmcid,
                authors=authors,
                publication_types=pub_types,
                topic_tags=topic_by_pmid.get(pmid, []),
            )
        )
    return articles


def fetch_pubmed_articles(settings: Settings, max_per_topic: int = 15) -> list[Article]:
    """Tüm uzmanlık alanları için PubMed'den yüksek kanıt düzeyli makaleleri çeker."""
    delay = 0.15 if settings.ncbi_api_key else 0.40
    session = requests.Session()
    session.headers.update({"User-Agent": f"AydanBilginDietDigest/1.0 ({settings.ncbi_email})"})

    topic_by_pmid: dict[str, list[str]] = {}

    for topic_name, topic_query in PUBMED_TOPIC_QUERIES.items():
        full_query = (
            f"({topic_query}) AND {PUBMED_EVIDENCE_FILTER} "
            f'AND ("english"[la]) {PUBMED_EXCLUSION_FILTER}'
        )
        params = {
            "db": "pubmed",
            "term": full_query,
            "retmax": str(max_per_topic),
            "retmode": "json",
            "sort": "pub date",
            "datetype": "edat",
            "reldate": str(settings.days_back),
            "email": settings.ncbi_email,
        }
        if settings.ncbi_api_key:
            params["api_key"] = settings.ncbi_api_key

        try:
            resp = session.get(ESEARCH_URL, params=params, timeout=25)
            resp.raise_for_status()
            id_list = resp.json().get("esearchresult", {}).get("idlist", [])
            logger.info("PubMed [%s]: %d makale bulundu.", topic_name, len(id_list))
            for pmid in id_list:
                topic_by_pmid.setdefault(pmid, []).append(topic_name)
        except Exception as exc:
            logger.warning("PubMed arama hatası (%s): %s", topic_name, exc)
        time.sleep(delay)

    if not topic_by_pmid:
        return []

    all_pmids = list(topic_by_pmid.keys())
    articles: list[Article] = []

    # 50'lik gruplar halinde detayları çek
    for i in range(0, len(all_pmids), 50):
        batch = all_pmids[i : i + 50]
        params = {
            "db": "pubmed",
            "id": ",".join(batch),
            "retmode": "xml",
            "email": settings.ncbi_email,
        }
        if settings.ncbi_api_key:
            params["api_key"] = settings.ncbi_api_key
        try:
            resp = session.get(EFETCH_URL, params=params, timeout=30)
            resp.raise_for_status()
            articles.extend(parse_pubmed_xml(resp.text, topic_by_pmid))
        except Exception as exc:
            logger.warning("PubMed detay çekme hatası: %s", exc)
        time.sleep(delay)

    logger.info("PubMed toplam çekilen makale: %d", len(articles))
    return articles
