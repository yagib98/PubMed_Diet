"""Europe PMC resmi REST API üzerinden yüksek kanıt düzeyli makale çekici.

Europe PMC; PubMed, PMC, Cochrane ve Avrupa klinik kılavuzlarını tek bir
açık REST API'de birleştirir ve API anahtarı gerektirmez.
"""

from __future__ import annotations

import html
import logging
import re
from datetime import datetime, timedelta, timezone

import requests

from src.config import Settings
from src.models import Article

logger = logging.getLogger(__name__)

EUROPE_PMC_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
HTML_TAG_RE = re.compile(r"<[^>]+>")


def _clean_html(text: str) -> str:
    unescaped = html.unescape(text or "")
    return " ".join(HTML_TAG_RE.sub(" ", unescaped).split())


def fetch_europe_pmc_articles(settings: Settings, page_size: int = 30) -> list[Article]:
    """Europe PMC'den son günlerin hakemli yüksek kanıtlı beslenme makalelerini çeker."""
    since_date = (
        datetime.now(timezone.utc) - timedelta(days=settings.days_back)
    ).strftime("%Y-%m-%d")

    query = (
        '(TITLE_ABS:"nutrition" OR TITLE_ABS:"dietary" OR TITLE_ABS:"dietitian" '
        'OR TITLE_ABS:"gut microbiota" OR TITLE_ABS:"probiotics" OR TITLE_ABS:"PCOS" '
        'OR TITLE_ABS:"weight loss" OR TITLE_ABS:"insulin resistance" '
        'OR TITLE_ABS:"sports nutrition") '
        'AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" '
        'OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Practice Guideline" '
        'OR TITLE:"meta-analysis" OR TITLE:"systematic review" OR TITLE:"randomized controlled trial") '
        'AND (SRC:MED) AND NOT (PUB_TYPE:"Retracted Publication" OR PUB_TYPE:"Published Erratum" '
        'OR PUB_TYPE:"Letter" OR PUB_TYPE:"Editorial" OR PUB_TYPE:"Comment" OR SRC:PPR) '
        f"AND (FIRST_PDATE:[{since_date} TO 2099-12-31])"
    )

    params = {
        "query": query,
        "format": "json",
        "resultType": "core",
        "pageSize": str(page_size),
        "sort": "P_PDATE_D desc",
    }

    articles: list[Article] = []
    try:
        resp = requests.get(EUROPE_PMC_URL, params=params, timeout=25)
        resp.raise_for_status()
        results = resp.json().get("resultList", {}).get("result", [])
        for item in results:
            title = _clean_html(item.get("title") or "").rstrip(".")
            if not title:
                continue
            abstract = _clean_html(item.get("abstractText") or "")
            pmid = str(item.get("pmid") or "").strip()
            pmcid = str(item.get("pmcid") or "").strip()
            doi = str(item.get("doi") or "").strip()
            journal = (
                item.get("journalInfo", {}).get("journal", {}).get("title")
                or item.get("journalTitle")
                or "Europe PMC"
            ).strip()
            pub_date = (
                item.get("firstPublicationDate")
                or datetime.now(timezone.utc).strftime("%Y-%m-%d")
            )[:10]

            pub_types = [
                pt.strip()
                for pt in (item.get("pubTypeList", {}).get("pubType") or [])
                if pt and pt.strip()
            ]
            authors = [
                (a.get("fullName") or "").strip()
                for a in (item.get("authorList", {}).get("author") or [])[:5]
                if a.get("fullName")
            ]

            url = (
                f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
                if pmid
                else (
                    f"https://doi.org/{doi}"
                    if doi
                    else f"https://europepmc.org/article/MED/{pmid}"
                )
            )
            articles.append(
                Article(
                    source="Europe PMC",
                    title=title,
                    abstract=abstract,
                    journal=journal,
                    published_date=pub_date,
                    url=url,
                    doi=doi,
                    pmid=pmid,
                    pmcid=pmcid,
                    authors=authors,
                    publication_types=pub_types,
                    topic_tags=["Europe PMC Klinik Beslenme"],
                )
            )
    except Exception as exc:
        logger.warning("Europe PMC arama hatası: %s", exc)

    logger.info("Europe PMC çekilen makale: %d", len(articles))
    return articles
