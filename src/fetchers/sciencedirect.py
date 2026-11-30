"""ScienceDirect / Elsevier beslenme dergileri makale çekici.

- ELSEVIER_API_KEY tanımlıysa doğrudan resmi Elsevier ScienceDirect API'sini kullanır.
- Tanımlı değilse resmi Crossref API üzerinden ScienceDirect'in önde gelen
  beslenme & klinik diyetetik dergilerini (Clinical Nutrition, AJCN, JAND,
  Advances in Nutrition, Nutrition, vb.) ISSN bazlı olarak tarar.
"""

from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timedelta, timezone

import requests

from src.config import SCIENCEDIRECT_NUTRITION_ISSNS, Settings
from src.models import Article

logger = logging.getLogger(__name__)

ELSEVIER_SEARCH_URL = "https://api.elsevier.com/content/search/sciencedirect"
CROSSREF_WORKS_URL = "https://api.crossref.org/works"
EUROPE_PMC_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"

EVIDENCE_KEYWORDS = (
    "randomized",
    "randomised",
    "meta-analysis",
    "systematic review",
    "clinical trial",
    "guideline",
    "consensus",
    "double-blind",
    "placebo-controlled",
    "cohort",
)

HTML_TAG_RE = re.compile(r"<[^>]+>")


def _strip_tags(text: str) -> str:
    return " ".join(HTML_TAG_RE.sub(" ", text or "").split())


def _infer_pub_types(title: str, abstract: str) -> list[str]:
    combined = f"{title} {abstract}".lower()
    types: list[str] = []
    if "meta-analysis" in combined:
        types.append("Meta-Analysis")
    if "systematic review" in combined:
        types.append("Systematic Review")
    if "randomized" in combined or "randomised" in combined or "placebo-controlled" in combined:
        types.append("Randomized Controlled Trial")
    if "guideline" in combined or "consensus statement" in combined:
        types.append("Practice Guideline")
    return types


def _fetch_via_elsevier_api(settings: Settings) -> list[Article]:
    """Resmi Elsevier ScienceDirect API üzerinden arama yapar."""
    cutoff_year = (datetime.now(timezone.utc) - timedelta(days=settings.days_back)).year
    headers = {
        "X-ELS-APIKey": settings.elsevier_api_key,
        "Accept": "application/json",
    }
    query = (
        '(nutrition OR diet OR "gut microbiota" OR obesity OR diabetes OR PCOS OR "sports nutrition") '
        'AND ("randomized controlled trial" OR "meta-analysis" OR "systematic review" OR guideline)'
    )
    params = {
        "query": query,
        "date": str(cutoff_year),
        "count": "25",
        "sort": "date",
    }
    articles: list[Article] = []
    try:
        resp = requests.get(ELSEVIER_SEARCH_URL, headers=headers, params=params, timeout=25)
        resp.raise_for_status()
        entries = resp.json().get("search-results", {}).get("entry", [])
        for item in entries:
            title = (item.get("dc:title") or "").strip()
            if not title:
                continue
            doi = (item.get("prism:doi") or "").strip()
            journal = (item.get("prism:publicationName") or "ScienceDirect").strip()
            pub_date = (item.get("prism:coverDate") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))[:10]
            teaser = _strip_tags(item.get("dc:description") or "")
            url = f"https://doi.org/{doi}" if doi else (item.get("prism:url") or "")
            articles.append(
                Article(
                    source="ScienceDirect",
                    title=title,
                    abstract=teaser,
                    journal=journal,
                    published_date=pub_date,
                    url=url,
                    doi=doi,
                    publication_types=_infer_pub_types(title, teaser),
                    topic_tags=["ScienceDirect Klinik Beslenme"],
                )
            )
    except Exception as exc:
        logger.warning("Elsevier ScienceDirect API hatası: %s", exc)
    logger.info("Elsevier ScienceDirect API çekilen makale: %d", len(articles))
    return articles


def _fetch_via_crossref_sciencedirect_journals(settings: Settings) -> list[Article]:
    """Crossref API üzerinden ScienceDirect/Elsevier yüksek etki faktörlü beslenme dergilerini yayın tarihine göre tarar."""
    # Dergi yayın/çevrimiçi tarihleri indekslemeden birkaç gün önce olabildiği için pencereyi güvenli tut
    lookback_days = max(settings.days_back + 7, 14)
    since_date = (
        datetime.now(timezone.utc) - timedelta(days=lookback_days)
    ).strftime("%Y-%m-%d")

    issn_filters = ",".join(f"issn:{issn}" for issn in SCIENCEDIRECT_NUTRITION_ISSNS)
    params = {
        "filter": f"{issn_filters},from-pub-date:{since_date},type:journal-article",
        "rows": "60",
        "sort": "published",
        "order": "desc",
        "mailto": settings.ncbi_email,
    }

    headers = {
        "User-Agent": f"AydanBilginDietDigest/1.0 (mailto:{settings.ncbi_email})"
    }

    articles: list[Article] = []
    try:
        resp = requests.get(CROSSREF_WORKS_URL, headers=headers, params=params, timeout=25)
        resp.raise_for_status()
        items = resp.json().get("message", {}).get("items", [])
        for item in items:
            titles = item.get("title") or []
            title = _strip_tags(titles[0]) if titles else ""
            if not title or len(title) < 15:
                continue
            abstract = _strip_tags(item.get("abstract") or "")
            combined = f"{title} {abstract}".lower()
            # Yalnızca yüksek kanıt düzeyli klinik çalışmaları al
            if not any(kw in combined for kw in EVIDENCE_KEYWORDS):
                continue

            container_titles = item.get("container-title") or []
            item_issns = item.get("ISSN") or []
            journal_name = (
                container_titles[0]
                if container_titles
                else next(
                    (
                        SCIENCEDIRECT_NUTRITION_ISSNS[i]
                        for i in item_issns
                        if i in SCIENCEDIRECT_NUTRITION_ISSNS
                    ),
                    "ScienceDirect",
                )
            )

            doi = (item.get("DOI") or "").strip()
            url = f"https://doi.org/{doi}" if doi else (item.get("URL") or "")

            date_parts = (
                item.get("published-online", {}).get("date-parts")
                or item.get("published-print", {}).get("date-parts")
                or item.get("issued", {}).get("date-parts")
                or [[datetime.now(timezone.utc).year]]
            )[0]
            year = str(date_parts[0])
            month = str(date_parts[1]).zfill(2) if len(date_parts) > 1 else "01"
            day = str(date_parts[2]).zfill(2) if len(date_parts) > 2 else "01"
            pub_date = f"{year}-{month}-{day}"

            # Gerçekten güncel olmayan eski arşiv kayıtlarını ele
            if pub_date < since_date:
                continue

            authors: list[str] = []
            for author in (item.get("author") or [])[:5]:
                family = (author.get("family") or "").strip()
                given = (author.get("given") or "").strip()
                if family:
                    authors.append(f"{family} {given[:1]}".strip())

            articles.append(
                Article(
                    source="ScienceDirect",
                    title=title,
                    abstract=abstract,
                    journal=journal_name,
                    published_date=pub_date,
                    url=url,
                    doi=doi,
                    authors=authors,
                    publication_types=_infer_pub_types(title, abstract),
                    topic_tags=["ScienceDirect Klinik Beslenme"],
                )
            )
    except Exception as exc:
        logger.warning("Crossref/ScienceDirect toplu arama hatası: %s", exc)

    logger.info("ScienceDirect (Crossref ISSN) çekilen makale: %d", len(articles))
    return articles


def _enrich_missing_abstracts_from_epmc(articles: list[Article]) -> None:
    """Crossref'ten özet metni boş dönen ScienceDirect/Elsevier makalelerinin gerçek özetini Europe PMC'den DOI ile tamamlar."""
    missing = [a for a in articles if a.doi and len((a.abstract or "").strip()) < 80]
    if not missing:
        return
    # 15'lik gruplar halinde tek sorguda DOI eşleştir
    for i in range(0, len(missing), 15):
        batch = missing[i : i + 15]
        doi_query = " OR ".join(f'DOI:"{a.doi}"' for a in batch)
        try:
            resp = requests.get(
                EUROPE_PMC_URL,
                params={"query": doi_query, "format": "json", "resultType": "core", "pageSize": "25"},
                timeout=20,
            )
            if not resp.ok:
                continue
            by_doi: dict[str, dict] = {}
            for item in resp.json().get("resultList", {}).get("result", []):
                d = (item.get("doi") or "").strip().lower()
                if d:
                    by_doi[d] = item
            for art in batch:
                match = by_doi.get(art.doi.lower())
                if not match:
                    continue
                ab = _strip_tags(match.get("abstractText") or "")
                if len(ab) > len(art.abstract):
                    art.abstract = ab
                if not art.pmid and match.get("pmid"):
                    art.pmid = str(match["pmid"]).strip()
                if not art.pmcid and match.get("pmcid"):
                    art.pmcid = str(match["pmcid"]).strip().upper()
                pts = [pt.strip() for pt in (match.get("pubTypeList", {}).get("pubType") or []) if pt]
                for pt in pts:
                    if pt not in art.publication_types:
                        art.publication_types.append(pt)
        except Exception as exc:
            logger.warning("ScienceDirect özet zenginleştirme hatası: %s", exc)


def fetch_sciencedirect_articles(settings: Settings) -> list[Article]:
    """ScienceDirect / Elsevier beslenme makalelerini çeker ve eksik özetleri DOI ile zenginleştirir."""
    if settings.elsevier_api_key:
        direct = _fetch_via_elsevier_api(settings)
        if direct:
            _enrich_missing_abstracts_from_epmc(direct)
            return direct
    articles = _fetch_via_crossref_sciencedirect_journals(settings)
    _enrich_missing_abstracts_from_epmc(articles)
    return articles
