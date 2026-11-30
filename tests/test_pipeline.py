"""Birim testleri: XML ayrıştırma, tekilleştirme, kanıt puanlama ve WhatsApp formatlama."""

from __future__ import annotations

from datetime import datetime, timezone

from src.curator import (
    compute_evidence_score,
    is_human_clinical_study,
    normalize_category,
    normalize_evidence_level,
    prefilter_and_rank,
)
from src.dedup import deduplicate_articles, load_seen_ids, save_seen_ids
from src.fetchers.pubmed import parse_pubmed_xml
from src.formatter import WHATSAPP_SAFE_CHAR_LIMIT, format_whatsapp_messages
from src.models import Article, CuratedArticle
from src.notifiers.whatsapp import build_meta_template_payload, sanitize_meta_template_param

SAMPLE_PUBMED_XML = """<?xml version="1.0" ?>
<PubmedArticleSet>
  <PubmedArticle>
    <MedlineCitation>
      <PMID>39999999</PMID>
      <Article>
        <Journal>
          <Title>The American Journal of Clinical Nutrition</Title>
          <JournalIssue>
            <PubDate><Year>2026</Year><Month>Nov</Month><Day>28</Day></PubDate>
          </JournalIssue>
        </Journal>
        <ArticleTitle>Mediterranean diet and insulin resistance in adults: a meta-analysis of randomized controlled trials.</ArticleTitle>
        <Abstract>
          <AbstractText Label="BACKGROUND">Dietary patterns play a central role in glycemic control.</AbstractText>
          <AbstractText Label="RESULTS">Across 24 RCTs (n=4,820), Mediterranean diet reduced HOMA-IR by 18% (p&lt;0.001).</AbstractText>
        </Abstract>
        <AuthorList>
          <Author><LastName>Yilmaz</LastName><Initials>A</Initials></Author>
        </AuthorList>
        <PublicationTypeList>
          <PublicationType>Meta-Analysis</PublicationType>
          <PublicationType>Systematic Review</PublicationType>
        </PublicationTypeList>
      </Article>
    </MedlineCitation>
    <PubmedData>
      <ArticleIdList>
        <ArticleId IdType="doi">10.1016/j.ajcnut.2026.01.001</ArticleId>
      </ArticleIdList>
    </PubmedData>
  </PubmedArticle>
</PubmedArticleSet>
"""


def test_parse_pubmed_xml():
    articles = parse_pubmed_xml(SAMPLE_PUBMED_XML, {"39999999": ["Kilo Yönetimi & Metabolik Sağlık"]})
    assert len(articles) == 1
    art = articles[0]
    assert art.pmid == "39999999"
    assert art.doi == "10.1016/j.ajcnut.2026.01.001"
    assert art.published_date == "2026-11-28"
    assert "HOMA-IR" in art.abstract
    assert "Meta-Analysis" in art.publication_types
    assert art.url == "https://pubmed.ncbi.nlm.nih.gov/39999999/"


def test_human_filter_and_evidence_score():
    human_meta = Article(
        source="PubMed",
        title="Effects of Mediterranean Diet on Glycemic Control: A Meta-Analysis",
        abstract="A" * 400,
        journal="Clinical Nutrition",
        published_date="2026-11-29",
        url="https://pubmed.ncbi.nlm.nih.gov/1/",
        publication_types=["Meta-Analysis"],
    )
    mouse_study = Article(
        source="PubMed",
        title="Effects of high-fat diet in mice on hepatic lipid metabolism",
        abstract="We tested C57BL/6J mice in a murine model.",
        journal="Some Journal",
        published_date="2026-11-29",
        url="https://pubmed.ncbi.nlm.nih.gov/2/",
        publication_types=["Randomized Controlled Trial"],
    )

    assert is_human_clinical_study(human_meta) is True
    assert is_human_clinical_study(mouse_study) is False
    assert compute_evidence_score(human_meta) >= 8.5

    ranked = prefilter_and_rank([mouse_study, human_meta], top_k=5)
    assert len(ranked) == 1
    assert ranked[0].title == human_meta.title


def test_deduplication_and_seen_persistence(tmp_path):
    a1 = Article(
        source="PubMed",
        title="Probiotics in IBS: Systematic Review",
        abstract="Short",
        journal="Gut",
        published_date="2026-11-29",
        url="https://pubmed.ncbi.nlm.nih.gov/10/",
        doi="10.1136/gut-2026-001",
        pmid="10",
    )
    a2 = Article(
        source="ScienceDirect",
        title="Probiotics in IBS: Systematic Review",
        abstract="Much longer and richer abstract text for clinical summary.",
        journal="Gut",
        published_date="2026-11-29",
        url="https://doi.org/10.1136/gut-2026-001",
        doi="10.1136/gut-2026-001",
    )

    unique = deduplicate_articles([a1, a2], seen_ids={})
    assert len(unique) == 1
    assert "Much longer" in unique[0].abstract

    seen_file = tmp_path / "seen.json"
    save_seen_ids({}, unique, path=seen_file)
    loaded = load_seen_ids(path=seen_file)
    assert deduplicate_articles([a1, a2], seen_ids=loaded) == []


def test_whatsapp_message_formatting_and_splitting():
    curated = []
    for i in range(6):
        art = Article(
            source="PubMed",
            title=f"Study {i}",
            abstract="Abstract",
            journal="Clinical Nutrition",
            published_date="2026-11-30",
            url=f"https://pubmed.ncbi.nlm.nih.gov/{1000 + i}/",
        )
        curated.append(
            CuratedArticle(
                article=art,
                title_tr=f"Örnek Klinik Çalışma Başlığı {i} - Uzun Bilimsel Değerlendirme",
                category="Metabolik Sağlık & Obezite",
                evidence_level="Meta-Analiz",
                key_finding="B" * 450,
                clinical_takeaway="C" * 250,
                importance_score=9,
            )
        )

    messages = format_whatsapp_messages(
        curated,
        recipient_name="Dyt. Aydan Bilgin",
        total_scanned=24,
        now=datetime(2026, 11, 30, 5, 30, tzinfo=timezone.utc),
    )
    assert len(messages) >= 2
    assert all(len(m) <= WHATSAPP_SAFE_CHAR_LIMIT + 300 for m in messages)
    assert "Dyt. Aydan Bilgin" in messages[0]
    assert "30 Kasım 2026" in messages[0]


def test_meta_template_payload_sanitization():
    assert sanitize_meta_template_param("Satır 1\n\nSatır 2\t    Boşluk") == "Satır 1 Satır 2 Boşluk"

    art = Article(
        source="PubMed",
        title="Mediterranean Diet RCT",
        abstract="Abstract",
        journal="Clinical Nutrition",
        published_date="2026-11-30",
        url="https://pubmed.ncbi.nlm.nih.gov/12345/",
    )
    item = CuratedArticle(
        article=art,
        title_tr="Akdeniz Diyeti\nKlinik Çalışması",
        category="Klinik Beslenme",
        evidence_level="RCT",
        key_finding="HOMA-IR\t%15 azaldı.\nAnlamlı sonuç.",
        clinical_takeaway="Danışanlarda uygulanabilir.",
        importance_score=9,
    )
    payload = build_meta_template_payload(
        to_number="905321234567",
        template_name="gunluk_beslenme_bulteni",
        template_lang="tr",
        item=item,
        date_label="30 Kasım 2026",
    )
    params = payload["template"]["components"][0]["parameters"]
    assert len(params) == 7
    for p in params:
        assert "\n" not in p["text"]
        assert "\t" not in p["text"]
        assert "    " not in p["text"]


def test_category_and_evidence_normalization():
    assert normalize_category("Klinik Beslenme | Metabolik Sağlık & Obezite") == "Metabolik Sağlık & Obezite"
    assert normalize_category("Kadın Sağlığı & Hormon") == "Kadın Sağlığı & Hormon"
    assert normalize_category("Bağırsak Mikrobiyotası") == "Bağırsak & Mikrobiyota"
    assert normalize_category("Bilinmeyen Kategori") == "Klinik Beslenme"

    assert normalize_evidence_level("Şemsiye Derleme (Umbrella Review)") == "Şemsiye Derleme"
    assert normalize_evidence_level("Klinik Kılavuz / Sistematik Derleme") == "Klinik Kılavuz"
    assert normalize_evidence_level("Meta-Analiz / Sistematik Derleme") == "Meta-Analiz"
    assert normalize_evidence_level("Randomize Kontrollü Çalışma (RCT)") == "Randomize Kontrollü Çalışma"
