"""Yapılandırma, odak konuları ve yüksek etki faktörlü dergi tanımları."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
SEEN_ARTICLES_PATH = DATA_DIR / "seen_articles.json"


# Yüksek kanıt düzeyine sahip ve klinik beslenme alanında öncü dergiler
HIGH_IMPACT_JOURNALS: set[str] = {
    "the american journal of clinical nutrition",
    "american journal of clinical nutrition",
    "am j clin nutr",
    "clinical nutrition",
    "clin nutr",
    "clinical nutrition espen",
    "advances in nutrition",
    "adv nutr",
    "nutrition reviews",
    "nutr rev",
    "journal of the academy of nutrition and dietetics",
    "j acad nutr diet",
    "cochrane database of systematic reviews",
    "cochrane database syst rev",
    "the lancet",
    "lancet",
    "the lancet diabetes & endocrinology",
    "lancet diabetes endocrinol",
    "the new england journal of medicine",
    "n engl j med",
    "jama",
    "jama internal medicine",
    "jama network open",
    "bmj",
    "nature medicine",
    "nat med",
    "diabetes care",
    "diabetologia",
    "gut",
    "gastroenterology",
    "hepatology",
    "obesity reviews",
    "obes rev",
    "international journal of obesity",
    "sports medicine",
    "sports med",
    "british journal of sports medicine",
    "br j sports med",
    "european journal of clinical nutrition",
    "eur j clin nutr",
    "european journal of nutrition",
    "eur j nutr",
    "the journal of nutrition",
    "j nutr",
    "british journal of nutrition",
    "br j nutr",
    "nutrition",
    "critical reviews in food science and nutrition",
    "annual review of nutrition",
    "current developments in nutrition",
    "journal of human nutrition and dietetics",
    "nutrients",
}

# ScienceDirect / Elsevier bünyesindeki önde gelen beslenme & klinik dergilerin ISSN'leri
# (ELSEVIER_API_KEY olmasa bile Crossref API üzerinden doğrudan takip edilir)
SCIENCEDIRECT_NUTRITION_ISSNS: dict[str, str] = {
    "0261-5614": "Clinical Nutrition",
    "2405-4577": "Clinical Nutrition ESPEN",
    "0002-9165": "The American Journal of Clinical Nutrition",
    "2212-2672": "Journal of the Academy of Nutrition and Dietetics",
    "2161-8313": "Advances in Nutrition",
    "0899-9007": "Nutrition",
    "0271-5317": "Nutrition Research",
    "0939-4753": "Nutrition, Metabolism and Cardiovascular Diseases",
    "0022-3166": "The Journal of Nutrition",
    "0195-6663": "Appetite",
}

# Diyetisyen Aydan Bilgin'in tüm uzmanlık alanlarını kapsayan PubMed sorgu grupları
PUBMED_TOPIC_QUERIES: dict[str, str] = {
    "Klinik Beslenme & Diyet": (
        '("medical nutrition therapy"[tiab] OR "dietary intervention"[tiab] '
        'OR "mediterranean diet"[tiab] OR "DASH diet"[tiab] '
        'OR "dietary pattern"[tiab] OR "clinical nutrition"[tiab] '
        'OR "ultra-processed food"[tiab] OR "malnutrition"[tiab] '
        'OR "nutrition guideline"[tiab])'
    ),
    "Kilo Yönetimi & Metabolik Sağlık": (
        '("weight loss"[tiab] OR "obesity"[tiab] OR "insulin resistance"[tiab] '
        'OR "type 2 diabetes"[tiab] OR "metabolic syndrome"[tiab] '
        'OR "intermittent fasting"[tiab] OR "time-restricted eating"[tiab] '
        'OR "GLP-1"[tiab] OR "cardiometabolic"[tiab]) '
        'AND ("diet"[tiab] OR "nutrition"[tiab] OR "dietary"[tiab])'
    ),
    "Bağırsak Sağlığı & Mikrobiyota": (
        '("gut microbiota"[tiab] OR "gut microbiome"[tiab] OR "probiotics"[tiab] '
        'OR "prebiotics"[tiab] OR "synbiotics"[tiab] OR "low FODMAP"[tiab] '
        'OR "irritable bowel syndrome"[tiab] OR "dietary fiber"[tiab] '
        'OR "inflammatory bowel disease"[tiab]) '
        'AND ("diet"[tiab] OR "nutrition"[tiab] OR "supplementation"[tiab])'
    ),
    "Kadın Sağlığı & Hormonal Beslenme": (
        '("polycystic ovary syndrome"[tiab] OR "PCOS"[tiab] '
        'OR "gestational diabetes"[tiab] OR "pregnancy"[tiab] '
        'OR "menopause"[tiab] OR "hypothyroidism"[tiab] '
        'OR "Hashimoto"[tiab] OR "endometriosis"[tiab]) '
        'AND ("diet"[tiab] OR "nutrition"[tiab] OR "dietary"[tiab] '
        'OR "micronutrient"[tiab] OR "supplement"[tiab])'
    ),
    "Sporcu Beslenmesi & Takviyeler": (
        '("sports nutrition"[tiab] OR "athletic performance"[tiab] '
        'OR "creatine supplementation"[tiab] OR "protein intake"[tiab] '
        'OR "ergogenic"[tiab] OR "vitamin D supplementation"[tiab] '
        'OR "omega-3"[tiab] OR "magnesium supplementation"[tiab] '
        'OR "iron deficiency"[tiab]) '
        'AND ("clinical"[tiab] OR "trial"[tiab] OR "meta-analysis"[tiab] '
        'OR "systematic review"[tiab] OR "athletes"[tiab])'
    ),
}

# Yalnızca yüksek kanıt düzeyindeki yayın türleri (MeSH gecikmesine karşı başlık/özet yedeği dahil)
PUBMED_EVIDENCE_FILTER = (
    '("Meta-Analysis"[pt] OR "Systematic Review"[pt] '
    'OR "Randomized Controlled Trial"[pt] OR "Practice Guideline"[pt] '
    'OR "Guideline"[pt] OR "Cochrane Database Syst Rev"[ta] '
    'OR "meta-analysis"[ti] OR "systematic review"[ti] '
    'OR "randomized controlled trial"[tiab] OR "randomised controlled trial"[tiab] '
    'OR "clinical practice guideline"[ti])'
)

# PubMed sorgusunda doğrudan dışlanacak düşük kanıt / geri çekilmiş / protokol türleri
PUBMED_EXCLUSION_FILTER = (
    'NOT ("animals"[mh] NOT "humans"[mh]) '
    'NOT ("Retracted Publication"[pt] OR "Retraction of Publication"[pt] '
    'OR "Published Erratum"[pt] OR "Letter"[pt] OR "Editorial"[pt] '
    'OR "Comment"[pt] OR "Clinical Trial Protocol"[pt] OR "Preprint"[pt])'
)

# Hayvan / in-vitro / preklinik çalışmalarını hariç tutan insan odaklı filtre
HUMAN_ONLY_EXCLUSION_KEYWORDS: tuple[str, ...] = (
    "in mice",
    "in rats",
    "murine",
    "rat model",
    "mouse model",
    "rodent",
    "sprague-dawley",
    "wistar rat",
    "c57bl",
    "balb/c",
    "animal model",
    "animal study",
    "preclinical model",
    "zebrafish",
    "in vitro",
    "ex vivo",
    "cell line",
    "cell culture",
    "broiler chickens",
    "piglets",
    "porcine model",
    "dairy cows",
    "cattle",
    "livestock",
    "aquaculture",
    "drosophila",
    "caenorhabditis",
)

# Sonuçsuz protokol, geri çekilmiş yayın, editöre mektup, kongre özeti ve ön baskı dışlamaları
EXCLUDED_PUBLICATION_TYPES: tuple[str, ...] = (
    "retracted publication",
    "retraction of publication",
    "published erratum",
    "erratum",
    "corrigendum",
    "expression of concern",
    "clinical trial protocol",
    "letter",
    "editorial",
    "comment",
    "commentary",
    "news",
    "preprint",
    "meeting abstract",
    "conference abstract",
    "congress",
)

EXCLUDED_TITLE_KEYWORDS: tuple[str, ...] = (
    "study protocol",
    "trial protocol",
    "protocol for a",
    "protocol of a",
    "protocol for systematic review",
    "rationale and design",
    "retracted:",
    "retraction:",
    "retraction notice",
    "erratum",
    "corrigendum",
    "expression of concern",
    "withdrawn",
    "letter to the editor",
    "reply to",
    "author reply",
    "comment on:",
    "commentary on",
    "conference abstract",
    "meeting abstract",
    "medrxiv",
    "biorxiv",
)


@dataclass(frozen=True)
class Settings:
    """Çalışma zamanı ayarları."""

    gemini_api_key: str
    gemini_model: str
    whatsapp_provider: str
    whatsapp_to: str
    whatsapp_meta_token: str
    whatsapp_meta_phone_number_id: str
    whatsapp_meta_template_name: str
    whatsapp_meta_template_lang: str
    twilio_account_sid: str
    twilio_auth_token: str
    twilio_whatsapp_from: str
    evolution_api_url: str
    evolution_api_key: str
    evolution_instance: str
    ncbi_api_key: str
    ncbi_email: str
    elsevier_api_key: str
    recipient_name: str
    days_back: int
    max_articles: int

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash").strip(),
            whatsapp_provider=os.getenv("WHATSAPP_PROVIDER", "dry_run").strip().lower(),
            whatsapp_to=os.getenv("WHATSAPP_TO", "").strip(),
            whatsapp_meta_token=os.getenv("WHATSAPP_META_TOKEN", "").strip(),
            whatsapp_meta_phone_number_id=os.getenv(
                "WHATSAPP_META_PHONE_NUMBER_ID", ""
            ).strip(),
            whatsapp_meta_template_name=os.getenv(
                "WHATSAPP_META_TEMPLATE_NAME", ""
            ).strip(),
            whatsapp_meta_template_lang=os.getenv(
                "WHATSAPP_META_TEMPLATE_LANG", "tr"
            ).strip(),
            twilio_account_sid=os.getenv("TWILIO_ACCOUNT_SID", "").strip(),
            twilio_auth_token=os.getenv("TWILIO_AUTH_TOKEN", "").strip(),
            twilio_whatsapp_from=os.getenv(
                "TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886"
            ).strip(),
            evolution_api_url=os.getenv("EVOLUTION_API_URL", "").strip().rstrip("/"),
            evolution_api_key=os.getenv("EVOLUTION_API_KEY", "").strip(),
            evolution_instance=os.getenv("EVOLUTION_INSTANCE", "").strip(),
            ncbi_api_key=os.getenv("NCBI_API_KEY", "").strip(),
            ncbi_email=os.getenv(
                "NCBI_EMAIL", "aydan.bilgin.digest@example.com"
            ).strip(),
            elsevier_api_key=os.getenv("ELSEVIER_API_KEY", "").strip(),
            recipient_name=os.getenv("RECIPIENT_NAME", "Dyt. Aydan Bilgin").strip(),
            days_back=int(os.getenv("DAYS_BACK", "3")),
            max_articles=int(os.getenv("MAX_ARTICLES", "5")),
        )
