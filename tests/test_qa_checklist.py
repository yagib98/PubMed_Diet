"""Kapsamlı 4 katmanlı QA test paketi:
1. Çapraz kaynak tekilleştirme (DOI/PMID/PMCID/önek), eksik abstract engeli, idempotency, saat dilimi
2. Kanıt düzeyi & yanlış pozitif eleme (protokol, hayvan/in-vitro, kongre/mektup/preprint, retracted), MeSH gecikmesi
3. Gemini JSON kararlılığı, 429 exponential backoff, maliyet koruması (çift çağrı engeli)
4. Mobil PWA güvenlik (API anahtarı sızıntısı yok), sorumluluk reddi, deep link & offline dosyaları
"""

from __future__ import annotations

import re
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from src.config import PROJECT_ROOT, PUBMED_EVIDENCE_FILTER, PUBMED_EXCLUSION_FILTER, Settings
from src.curator import (
    _extract_json_array,
    _generate_json_with_fallback,
    batch_translate_and_summarize,
    curate_and_summarize,
    evaluate_clinical_eligibility,
    has_sufficient_abstract,
)
from src.dedup import deduplicate_articles
from src.models import Article, normalize_doi, normalize_pmcid
from src.storage import ArticleStore


# ==============================================================================
# 1. ÇOKLU KAYNAK TARAMA, TEKİLLEŞTİRME, EKSİK ABSTRACT & IDEMPOTENCY
# ==============================================================================


def test_cross_source_deduplication_doi_prefix_case_pmid_pmcid():
    """DOI (https://doi.org/, büyük/küçük harf), PMID ve PMCID üzerinden çapraz tekilleştirme."""
    pubmed_art = Article(
        source="PubMed",
        title="Mediterranean Diet in Metabolic Syndrome: A Meta-Analysis",
        abstract="Across 18 RCTs (n=3,120 adults), Mediterranean diet significantly lowered waist circumference (p<0.001).",
        journal="The American Journal of Clinical Nutrition",
        published_date="2026-11-28",
        url="https://pubmed.ncbi.nlm.nih.gov/41000001/",
        doi="https://doi.org/10.1016/J.AJCNUT.2026.05.012.",
        pmid="41000001",
        pmcid="PMC1199001",
    )
    sciencedirect_art = Article(
        source="ScienceDirect",
        title="Mediterranean Diet in Metabolic Syndrome: A Meta-Analysis",
        abstract="",  # Crossref'ten boş özet gelebilir
        journal="The American Journal of Clinical Nutrition",
        published_date="2026-11-28",
        url="https://doi.org/10.1016/j.ajcnut.2026.05.012",
        doi="10.1016/j.ajcnut.2026.05.012",
    )
    epmc_art = Article(
        source="Europe PMC",
        title="Mediterranean Diet in Metabolic Syndrome: A Meta-Analysis",
        abstract="Short abstract",
        journal="AJCN",
        published_date="2026-11-28",
        url="https://europepmc.org/article/MED/41000001",
        doi="doi:10.1016/j.ajcnut.2026.05.012",
        pmcid="1199001",
    )

    assert normalize_doi(pubmed_art.doi) == "10.1016/j.ajcnut.2026.05.012"
    assert normalize_pmcid("1199001") == "PMC1199001"

    unique = deduplicate_articles([sciencedirect_art, epmc_art, pubmed_art], seen_ids={})
    assert len(unique) == 1
    # En zengin abstract ve kimlik alanları birleşmiş olmalı
    assert "n=3,120" in unique[0].abstract
    assert unique[0].pmid == "41000001"
    assert unique[0].pmcid == "PMC1199001"

    # Daha önce farklı DOI formatıyla görülmüşse tekrar eklenmemeli (Idempotency)
    seen = {"https://doi.org/10.1016/J.AJCNUT.2026.05.012": "2026-11-30"}
    assert deduplicate_articles([pubmed_art, sciencedirect_art, epmc_art], seen_ids=seen) == []


def test_empty_or_short_abstract_never_reaches_gemini():
    """Özeti eksik/çok kısa makaleler Gemini'ye gönderilmeden elenmelidir."""
    stub = Article(
        source="ScienceDirect",
        title="Randomized Controlled Trial of Fiber Supplementation in IBS",
        abstract="Short stub.",
        journal="Clinical Nutrition",
        published_date="2026-11-30",
        url="https://doi.org/10.1016/j.clnu.2026.999",
        doi="10.1016/j.clnu.2026.999",
        publication_types=["Randomized Controlled Trial"],
    )
    assert has_sufficient_abstract(stub) is False
    ok, reason = evaluate_clinical_eligibility(stub, require_abstract=True)
    assert ok is False
    assert reason == "eksik_ozet"

    settings = Settings.from_env()
    with patch("src.curator._generate_json_with_fallback") as mock_gemini:
        res = batch_translate_and_summarize([stub], settings)
        assert res == []
        mock_gemini.assert_not_called()


def test_idempotency_no_duplicate_gemini_call_for_summarized_article(tmp_path):
    """Aynı gün ikinci taramada veritabanında özeti zaten bulunan makale tekrar Gemini'ye gitmez."""
    db = ArticleStore(db_path=tmp_path / "idempotent.db")
    art = Article(
        source="PubMed",
        title="Probiotics in Type 2 Diabetes: Meta-Analysis",
        abstract="Across 22 randomized controlled trials (n=1,980 adults with T2D), probiotic intake reduced HbA1c by 0.64% (p<0.001).",
        journal="Clinical Nutrition",
        published_date="2026-11-30",
        url="https://pubmed.ncbi.nlm.nih.gov/43094186/",
        doi="10.1111/jhn.13001",
        pmid="43094186",
        publication_types=["Meta-Analysis"],
    )
    db.upsert_articles([art])
    # Özetlenmiş olarak işaretle
    from src.models import CuratedArticle

    db.save_curated_summaries(
        [
            CuratedArticle(
                article=art,
                title_tr="Tip 2 Diyabette Probiyotikler",
                category="Metabolik Sağlık & Obezite",
                evidence_level="Meta-Analiz",
                key_finding="HbA1c %0.64 azaldı.",
                clinical_takeaway="Destek olarak eklenebilir.",
                importance_score=9,
                is_ai=True,
            )
        ],
        mark_ai=True,
    )

    already_ai = db.get_summarized_lookup_keys()
    # Aynı makale farklı kaynaktan (DOI büyük harf ile) tekrar gelse bile elenmeli
    dup_from_sd = Article(
        source="ScienceDirect",
        title="Probiotics in Type 2 Diabetes: Meta-Analysis",
        abstract=art.abstract,
        journal="Clinical Nutrition",
        published_date="2026-11-30",
        url="https://doi.org/10.1111/JHN.13001",
        doi="https://doi.org/10.1111/JHN.13001",
    )
    unsummarized = deduplicate_articles([art, dup_from_sd], seen_ids=already_ai)
    assert unsummarized == []


# ==============================================================================
# 2. KANIT DÜZEYİ, YANLIŞ POZİTİF ELEME, MESH GECİKMESİ & RETRACTED KONTROLÜ
# ==============================================================================


@pytest.mark.parametrize(
    "trap_name,article_kwargs",
    [
        (
            "study_protocol",
            dict(
                title="Mediterranean diet for PCOS: study protocol for a randomized controlled trial",
                abstract="Background: This trial protocol describes the rationale and design of an upcoming 12-week RCT in 120 women.",
                publication_types=["Clinical Trial Protocol"],
            ),
        ),
        (
            "animal_randomized_systematic_review",
            dict(
                title="Omega-3 fatty acids on hepatic steatosis: a randomized systematic review in Wistar rat models",
                abstract="Objective: We systematically reviewed 16 randomized animal studies in C57BL/6J mice and Sprague-Dawley rodents.",
                publication_types=["Systematic Review"],
            ),
        ),
        (
            "in_vitro_study",
            dict(
                title="Polyphenol modulation of gut barrier: a randomized in vitro cell culture study",
                abstract="Caco-2 cell line monolayers were treated with polyphenol extracts ex vivo to measure tight junction proteins.",
                publication_types=["Journal Article"],
            ),
        ),
        (
            "conference_abstract",
            dict(
                title="Conference abstract: Vitamin D and obesity outcomes in adults",
                abstract="Presented at the annual nutrition congress with preliminary subgroup data from 80 participants.",
                publication_types=["Meeting Abstract"],
            ),
        ),
        (
            "letter_to_editor",
            dict(
                title="Letter to the editor: Comment on ketogenic diet meta-analysis",
                abstract="We write in response to the recent systematic review to raise methodological questions regarding fiber intake.",
                publication_types=["Letter", "Comment"],
            ),
        ),
        (
            "preprint",
            dict(
                title="Intermittent fasting and glycemic control: a systematic review",
                abstract="This medRxiv preprint reports non-peer-reviewed preliminary pooling of 10 fasting trials in adults.",
                journal="medRxiv",
                url="https://www.medrxiv.org/content/10.1101/2026.11.01",
                publication_types=["Preprint"],
            ),
        ),
        (
            "retracted_publication",
            dict(
                title="Retracted: High-dose resveratrol reverses insulin resistance in adults",
                abstract="This article has been retracted at the request of the editor due to data integrity concerns.",
                publication_types=["Retracted Publication"],
            ),
        ),
        (
            "erratum",
            dict(
                title="Corrigendum to 'Dietary fiber and gut microbiota meta-analysis'",
                abstract="The authors regret that Table 2 contained a typographical error in the confidence interval column.",
                publication_types=["Published Erratum"],
            ),
        ),
    ],
)
def test_false_positive_traps_are_rejected(trap_name, article_kwargs):
    """Protokol, hayvan/in-vitro, kongre özeti, mektup, preprint ve retracted kayıtlar reddedilir."""
    defaults = dict(
        source="PubMed",
        journal="Clinical Nutrition",
        published_date="2026-11-29",
        url="https://pubmed.ncbi.nlm.nih.gov/999999/",
    )
    defaults.update(article_kwargs)
    art = Article(**defaults)
    ok, reason = evaluate_clinical_eligibility(art, require_abstract=True)
    assert ok is False, f"Tuzak kayıt ({trap_name}) reddedilmeliydi, ama uygun bulundu!"
    assert reason != "uygun"


def test_mesh_lag_title_fallback_present_in_pubmed_filter():
    """Yeni yayınlarda MeSH/[pt] etiketi gecikse bile başlık/özet bazlı yedek filtre çalışmalıdır."""
    assert '"meta-analysis"[ti]' in PUBMED_EVIDENCE_FILTER
    assert '"systematic review"[ti]' in PUBMED_EVIDENCE_FILTER
    assert '"randomized controlled trial"[tiab]' in PUBMED_EVIDENCE_FILTER
    assert '"Retracted Publication"[pt]' in PUBMED_EXCLUSION_FILTER
    assert '"Clinical Trial Protocol"[pt]' in PUBMED_EXCLUSION_FILTER


# ==============================================================================
# 3. GEMINI JSON KARARLILIĞI & 429 EXPONENTIAL BACKOFF
# ==============================================================================


def test_json_extraction_handles_fences_prose_and_single_object():
    """Beklenmedik markdown bloğu veya metin etrafındaki JSON çıktıları kırılmadan ayrıştırılır."""
    messy = 'İşte sonuç:\n```json\n[{"id": 0, "title_tr": "Deneme", "key_finding": "Bulgu"}]\n```\nTeşekkürler.'
    parsed = _extract_json_array(messy)
    assert len(parsed) == 1
    assert parsed[0]["title_tr"] == "Deneme"

    single_obj = '{"title_tr": "Tekil", "key_finding": "Bulgu"}'
    assert len(_extract_json_array(single_obj)) == 1


def test_gemini_429_rate_limit_triggers_exponential_backoff():
    """429 kota hatasında exponential backoff ile bekleyip tekrar denediğini doğrular."""
    mock_client = MagicMock()
    good_resp = MagicMock()
    good_resp.text = '[{"id": 0, "title_tr": "Başarılı"}]'
    good_resp.candidates = []

    mock_client.models.generate_content.side_effect = [
        RuntimeError("429 RESOURCE_EXHAUSTED"),
        RuntimeError("429 RESOURCE_EXHAUSTED"),
        good_resp,
    ]

    sleep_calls: list[float] = []
    with (
        patch("google.genai.Client", return_value=mock_client),
        patch("src.curator.time.sleep", side_effect=lambda s: sleep_calls.append(s)),
    ):
        out = _generate_json_with_fallback(
            api_key="dummy",
            primary_model="gemini-3.5-flash-lite",
            prompt="test",
            max_retries_per_model=3,
            base_backoff_seconds=1.0,
        )
    assert "Başarılı" in out
    assert sleep_calls == [1.0, 2.0]  # Exponential backoff: 1s -> 2s


# ==============================================================================
# 4. MOBİL PWA GÜVENLİK, SORUMLULUK REDDİ & DEEP LINK DOĞRULAMASI
# ==============================================================================


def test_mobile_pwa_has_no_embedded_api_keys_and_has_disclaimer_and_deeplink():
    """Mobil pakette API anahtarı sızıntısı olmamalı; sorumluluk reddi ve deep link bulunmalıdır."""
    static_dir = PROJECT_ROOT / "src" / "web" / "static"
    for p in static_dir.rglob("*"):
        if p.is_file() and p.suffix in {".html", ".js", ".css", ".json"}:
            txt = p.read_text(encoding="utf-8", errors="ignore")
            assert not re.search(r"AIza[0-9A-Za-z_-]{20,}", txt), f"API anahtarı sızıntısı: {p}"

    index_html = (static_dir / "index.html").read_text(encoding="utf-8")
    assert "Tıbbi Sorumluluk Reddi" in index_html
    assert "offlineBanner" in index_html

    app_js = (static_dir / "app.js").read_text(encoding="utf-8")
    assert "#calisma=" in app_js
    assert "focusDeepLinkedArticle" in app_js
    assert "formatApaCitation" in app_js
    assert "formatVancouverCitation" in app_js

    # HTML <-> JS statik ID bütünlüğü testi (null-reference çökmesini önler)
    ids_in_html = set(re.findall(r'id="([^"]+)"', index_html))
    ids_in_js = set(re.findall(r'getElementById\("([^"]+)"\)', app_js))
    dynamic_ids = {
        "backToExploreBtn",
        "resetEmptyBtn",
        "resetFlashcardsBtn",
        "revealFcBtn",
        "readerNoteInput",
        "saveReaderNoteBtn",
        "rbListenBtn",
        "rbWhatsappBtn",
        "rbFolderBtn",
        "rbCitationBtn",
    }
    assert (ids_in_js - dynamic_ids) <= ids_in_html, f"Eksik HTML ID: {(ids_in_js - dynamic_ids) - ids_in_html}"

    # Sıfır emoji kuralı (iOS Native Sağlık Minimal tasarım)
    css_txt = (static_dir / "styles.css").read_text(encoding="utf-8")
    emoji_pat = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
    for fname, content in (("index.html", index_html), ("app.js", app_js), ("styles.css", css_txt)):
        assert not emoji_pat.search(content), f"{fname} içinde emoji bulundu!"

    # Kaldırılan 3 dağınık modülün tamamen temizlendiğini doğrula
    for removed_symbol in (
        "handleSummarizeLink",
        "toggleVoiceRecording",
        "openSlidesModal",
        "exportActiveFolderReviewDoc",
        "linkSummarizeForm",
        "voiceRecordBtn",
        "slidesModal",
    ):
        assert removed_symbol not in app_js, f"Kaldırılan modül JS'te kalmış: {removed_symbol}"
        assert removed_symbol not in index_html, f"Kaldırılan modül HTML'de kalmış: {removed_symbol}"

    # FAZ 1 özellikleri: Top 10, 8 Konu Dosyası, Okuyucu Görünümü, Kadın Sesi MP3 & WhatsApp özeti
    for required_symbol in (
        "startAudioPlaylist",
        "updateMediaSession",
        "openReaderView",
        "openTopicModal",
        "highlightClinicalNumbers",
        "buildWhatsappPatientSummary",
        "handleClinicalAsk",
        "buildFlashcardQueue",
    ):
        assert required_symbol in app_js, f"Eksik FAZ 1 özelliği: {required_symbol}"
    for required_id in ("nativeAudio", "audioScrubber", "top10Strip", "topicsGrid", "readerModal", "topicModal"):
        assert f'id="{required_id}"' in index_html, f"Eksik FAZ 1 HTML öğesi: {required_id}"


def test_pico_v2_relevance_filter_and_copyright_safe_export():
    """Alakasız makale reddi (clinical_nutrition_relevant=False) ve public pakette ham abstract olmaması."""
    from scripts.build_static_site import _sanitize_public_article
    from src.curator import _parse_pico_curated

    art = Article(
        source="ScienceDirect",
        title="Effects of Fiber on Gut Microbiota",
        abstract="Telifli orijinal İngilizce özet metni burada yer alır ve public JSON'a gitmemelidir.",
        journal="Clinical Nutrition",
        published_date="2026-12-01",
        url="https://doi.org/10.1016/j.clnu.2026.01.001",
        doi="10.1016/j.clnu.2026.01.001",
    )

    # Alakasız veya poliklinik-dışı (client_relevance_score <= 3) makale reddedilmeli
    assert _parse_pico_curated(art, {"clinical_nutrition_relevant": False, "key_finding": "x"}) is None
    assert _parse_pico_curated(art, {"clinical_nutrition_relevant": True, "client_relevance_score": 2, "key_finding": "YBÜ tüp beslenme"}) is None

    # PICO v2.1 alanları + bilgi kartı doğru ayrıştırılmalı
    parsed = _parse_pico_curated(
        art,
        {
            "clinical_nutrition_relevant": True,
            "client_relevance_score": 10,
            "title_tr": "Diyet Lifinin Bağırsak Mikrobiyotasına Etkisi",
            "category": "Bağırsak & Mikrobiyota",
            "evidence_level": "Meta-Analiz",
            "population": "Sağlıklı yetişkinler (14 RKÇ, n=1.120)",
            "intervention": "Günlük 15 g prebiyotik lif, 8 hafta",
            "key_finding": "Bifidobacterium artışı anlamlı (p<0.001).",
            "clinical_takeaway": "Günlük lif alımı kademeli artırılabilir.",
            "limitations": "Kısa takip süresi (8 hafta)",
            "tags": ["#Mikrobiyota", "Diyet Lifi"],
            "flashcard_q": "Prebiyotik lif alımı hangi bakteri türünü artırır?",
            "flashcard_a": "Bifidobacterium düzeylerini anlamlı artırır (p<0.001).",
            "importance_score": 9,
        },
    )
    assert parsed is not None
    assert parsed.prompt_version == "v2.1"
    assert parsed.client_relevance_score == 10
    assert parsed.flashcard_q.startswith("Prebiyotik")
    assert parsed.population.startswith("Sağlıklı")
    assert parsed.limitations == "Kısa takip süresi (8 hafta)"
    assert parsed.tags == ["Mikrobiyota", "Diyet Lifi"]

    # Telif koruması: public JSON sözlüğünde 'abstract' anahtarı bulunmamalı!
    public_dict = _sanitize_public_article({"id": art.canonical_id, "abstract": art.abstract, "title": art.title})
    assert "abstract" not in public_dict


# ==============================================================================
# 5. FAZ 1: TÜRKÇE KADIN SESİ TELAFFUZ MOTORU & YILLIK SENTEZ (TOP 10 + 8 KONU)
# ==============================================================================


def test_turkish_medical_tts_normalization_and_weekly_script():
    """Tıbbi kısaltmalar, yüzdeler ve istatistikler doğal Türkçe konuşma diline çevrilir."""
    from src.audio import (
        DEFAULT_FEMALE_VOICE,
        audio_slug_for_id,
        build_weekly_briefing_script,
        normalize_for_turkish_tts,
    )

    assert DEFAULT_FEMALE_VOICE == "tr-TR-EmelNeural"
    raw = "PKOS hastalarında (n=180) GLP-1 ve 2000 mg/gün miyo-inozitol HbA1c'yi -%0.6 düşürdü (p<0.01); RKÇ ve IBS bulguları."
    spoken = normalize_for_turkish_tts(raw)
    assert "polikistik over sendromu" in spoken
    assert "G L P bir" in spoken
    assert "hemoglobin A bir C" in spoken
    assert "miligram bölü gün" in spoken
    assert "eksi yüzde 0.6" in spoken
    assert "istatistiksel olarak anlamlı" in spoken
    assert "toplam 180 katılımcı" in spoken
    assert "randomize kontrollü çalışma" in spoken
    assert "irritabl bağırsak sendromu" in spoken
    assert audio_slug_for_id("doi:10.1000/xyz").endswith(".mp3")

    script = build_weekly_briefing_script(
        [
            {
                "category": "Kadın Sağlığı & Hormon",
                "title_tr": "PKOS'ta İnozitol RKÇ Sonuçları",
                "key_finding": "HbA1c %0.5 düştü (p<0.05).",
                "clinical_takeaway": "Poliklinikte 2000 mg/gün değerlendirilebilir.",
            }
        ],
        recipient_name="Dyt. Aydan Bilgin",
    )
    assert "Dyt. Aydan Bilgin" in script
    assert "polikistik over sendromu" in script
    assert "yüzde 0.5" in script


def test_yearly_synthesis_top10_and_8_topics_fallback():
    """Top 10 seçimi poliklinik odaklı ve kategoriler arası dengeli olmalı; 8 konu dosyası üretilmeli."""
    from src.synthesis import CLINICAL_TOPICS, generate_yearly_synthesis, select_top_10_studies

    assert len(CLINICAL_TOPICS) == 8
    sample_articles = [
        {
            "id": f"id-{i}",
            "title_tr": f"Poliklinik Çalışması {i} PKOS GLP-1 Diyabet IBS Akdeniz Çocuk D Vitamini Kilo",
            "category": [
                "Metabolik Sağlık & Obezite",
                "Kadın Sağlığı & Hormon",
                "Bağırsak & Mikrobiyota",
                "Klinik Beslenme",
                "Sporcu Beslenmesi & Takviye",
            ][i % 5],
            "evidence_level": "Meta-Analiz" if i % 2 == 0 else "Klinik Kılavuz",
            "journal": "Clinical Nutrition",
            "published_date": f"2026-11-{(i % 28) + 1:02d}",
            "key_finding": f"Çalışma {i} bulgusu: HbA1c %0.6 azaldı (p<0.01).",
            "clinical_takeaway": f"Çalışma {i} klinik notu: Danışana uygulanabilir.",
            "limitations": "Kısa takip süresi.",
            "client_relevance_score": 9,
            "importance_score": 9,
            "evidence_score": 10.0,
        }
        for i in range(16)
    ]
    top10 = select_top_10_studies(sample_articles)
    assert len(top10) == 10
    # Tek kategoriden en fazla 3 çalışma seçilmeli
    cats: dict[str, int] = {}
    for item in top10:
        cats[item["category"]] = cats.get(item["category"], 0) + 1
    assert max(cats.values()) <= 3

    offline_settings = Settings(**{**Settings.from_env().__dict__, "gemini_api_key": ""})
    synth = generate_yearly_synthesis(sample_articles, offline_settings)
    assert len(synth["top_10"]) == 10
    assert len(synth["topics"]) == 8
    assert all(t["executive_summary"] for t in synth["topics"])
    assert all(c["decision_line"] and c["patient_script"] for c in synth["top_10"])
