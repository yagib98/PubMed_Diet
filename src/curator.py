"""Kanıt düzeyi puanlama ve Google Gemini API ile klinik kürasyon + Türkçe özetleme."""

from __future__ import annotations

import json
import logging
import re

from src.config import HIGH_IMPACT_JOURNALS, HUMAN_ONLY_EXCLUSION_KEYWORDS, Settings
from src.models import Article, CuratedArticle

logger = logging.getLogger(__name__)

CANONICAL_CATEGORIES: tuple[str, ...] = (
    "Klinik Beslenme",
    "Metabolik Sağlık & Obezite",
    "Bağırsak & Mikrobiyota",
    "Kadın Sağlığı & Hormon",
    "Sporcu Beslenmesi & Takviye",
)


def normalize_category(raw: str) -> str:
    """Yapay zeka çıktısını her zaman 5 standart uzmanlık kategorisinden birine eşler."""
    text = (raw or "").strip()
    if text in CANONICAL_CATEGORIES:
        return text
    # Birden fazla kategori '|' veya '/' ile birleşmişse daha spesifik olanı seç
    lower = text.lower()
    if any(k in lower for k in ("kadın", "hormon", "pcos", "pkos", "gebe", "menopoz")):
        return "Kadın Sağlığı & Hormon"
    if any(k in lower for k in ("bağırsak", "mikrobiyota", "probiyotik", "fodmap")):
        return "Bağırsak & Mikrobiyota"
    if any(k in lower for k in ("sporcu", "takviye", "kreatin", "performans")):
        return "Sporcu Beslenmesi & Takviye"
    if any(k in lower for k in ("metabolik", "obezite", "kilo", "diyabet", "insülin")):
        return "Metabolik Sağlık & Obezite"
    return "Klinik Beslenme"


def normalize_evidence_level(raw: str) -> str:
    """Kanıt düzeyi etiketlerini %100 Türkçe ve standart hale getirir."""
    text = (raw or "").strip()
    lower = text.lower()
    if "kılavuz" in lower or "guideline" in lower:
        return "Klinik Kılavuz"
    if "cochrane" in lower:
        return "Cochrane Derlemesi"
    if "şemsiye" in lower or "umbrella" in lower:
        return "Şemsiye Derleme"
    if "meta-analiz" in lower or "meta-analysis" in lower:
        return "Meta-Analiz"
    if "sistematik" in lower or "systematic" in lower:
        return "Sistematik Derleme"
    if "randomize" in lower or "rct" in lower or "rkç" in lower:
        return "Randomize Kontrollü Çalışma"
    return "Hakemli Klinik Çalışma"

# Birincil model yoğunluk (503) veya 404 verirse sırayla denenecek aktif Gemini modelleri
GEMINI_FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
)


def _generate_json_with_fallback(api_key: str, primary_model: str, prompt: str) -> str:
    """Birincil Gemini modeli 404/503/429 verirse yedek aktif modellere otomatik geçer."""
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=40_000,
            retry_options=types.HttpRetryOptions(attempts=2),
        ),
    )
    models_to_try: list[str] = []
    for m in (primary_model, *GEMINI_FALLBACK_MODELS):
        if m and m not in models_to_try:
            models_to_try.append(m)

    last_exc: Exception | None = None
    for model_name in models_to_try:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    response_mime_type="application/json",
                ),
            )
            if response.text and response.text.strip():
                if model_name != primary_model:
                    logger.info("Gemini yedek modeli ile başarıyla yanıt alındı: %s", model_name)
                return response.text
        except Exception as exc:
            last_exc = exc
            logger.warning("Gemini model '%s' başarısız (%s), sonraki model deneniyor...", model_name, exc)
    raise RuntimeError(f"Hiçbir Gemini modeli yanıt veremedi: {last_exc}")


def is_human_clinical_study(article: Article) -> bool:
    """Hayvan / in-vitro odaklı makaleleri eler."""
    text = f"{article.title} {article.abstract}".lower()
    return not any(kw in text for kw in HUMAN_ONLY_EXCLUSION_KEYWORDS)


def compute_evidence_score(article: Article) -> float:
    """Yayın türü, dergi etki düzeyi ve özet doluluğuna göre ön kanıt puanı hesaplar."""
    score = 0.0
    pub_types_lower = " ".join(article.publication_types).lower()
    title_lower = article.title.lower()
    journal_lower = article.journal.lower().strip()

    # 1. Kanıt Piramidi Puanı
    if "practice guideline" in pub_types_lower or "guideline" in pub_types_lower or "guideline" in title_lower:
        score += 5.0
    if "cochrane" in journal_lower:
        score += 5.0
    if "meta-analysis" in pub_types_lower or "meta-analysis" in title_lower:
        score += 4.5
    elif "systematic review" in pub_types_lower or "systematic review" in title_lower:
        score += 4.0
    elif "randomized controlled trial" in pub_types_lower or "randomized" in title_lower or "randomised" in title_lower:
        score += 3.5

    # 2. Yüksek Etki Faktörlü / Q1 Dergi Puanı
    if journal_lower in HIGH_IMPACT_JOURNALS:
        score += 3.0

    # 3. Özet (Abstract) mevcutsa LLM daha kaliteli klinik analiz yapabilir
    if len(article.abstract) >= 300:
        score += 1.5
    elif len(article.abstract) >= 100:
        score += 0.5

    # 4. Birden fazla uzmanlık alanı etiketi (geniş klinik etki)
    score += min(len(article.topic_tags) * 0.3, 1.0)

    return round(score, 2)


def prefilter_and_rank(articles: list[Article], top_k: int = 35) -> list[Article]:
    """İnsan çalışmalarını filtreler, kanıt puanı hesaplar ve en güçlü adayları seçer."""
    filtered: list[Article] = []
    for art in articles:
        if not is_human_clinical_study(art):
            continue
        art.evidence_score = compute_evidence_score(art)
        filtered.append(art)

    filtered.sort(key=lambda a: (a.evidence_score, a.published_date), reverse=True)
    return filtered[:top_k]


def _extract_json_array(raw_text: str) -> list[dict]:
    """Gemini çıktısından JSON dizisini güvenli şekilde ayıklar."""
    text = raw_text.strip()
    # Markdown code fence temizliği
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()

    data = json.loads(text)
    if isinstance(data, dict) and "selected_articles" in data:
        return data["selected_articles"]
    if isinstance(data, list):
        return data
    raise ValueError("Beklenen JSON listesi bulunamadı.")


def _fallback_curate(candidates: list[Article], max_articles: int) -> list[CuratedArticle]:
    """Gemini API anahtarı yoksa veya hata verirse deterministik yedek özet üretir."""
    curated: list[CuratedArticle] = []
    for art in candidates[:max_articles]:
        pub_types = ", ".join(art.publication_types) if art.publication_types else "Hakemli Klinik Çalışma"
        snippet = (art.abstract[:260] + "...") if len(art.abstract) > 260 else (
            art.abstract or "Özet bilgisi kaynak bağlantısında yer almaktadır."
        )
        curated.append(
            CuratedArticle(
                article=art,
                title_tr=art.title,
                category=art.topic_tags[0] if art.topic_tags else "Klinik Beslenme",
                evidence_level=pub_types,
                key_finding=snippet,
                clinical_takeaway="Detaylı metodoloji ve klinik uygulama için orijinal makaleyi inceleyiniz.",
                importance_score=min(10, max(6, int(round(art.evidence_score)))),
                is_ai=False,
            )
        )
    return curated


def curate_and_summarize(
    candidates: list[Article],
    settings: Settings,
) -> list[CuratedArticle]:
    """Google Gemini API ile en önemli klinik çalışmaları seçer ve Türkçe özetler."""
    if not candidates:
        return []

    ranked = prefilter_and_rank(candidates, top_k=20)
    if not ranked:
        return []

    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        logger.warning("GEMINI_API_KEY tanımlı değil; yedek (AI'sız) özetleme kullanılıyor.")
        return _fallback_curate(ranked, settings.max_articles)

    # Aday listesini kompakt şekilde Gemini'ye hazırla
    payload_items = []
    for idx, art in enumerate(ranked):
        payload_items.append(
            {
                "id": idx,
                "source": art.source,
                "journal": art.journal,
                "published_date": art.published_date,
                "publication_types": art.publication_types,
                "topic_tags": art.topic_tags,
                "evidence_score": art.evidence_score,
                "title": art.title,
                "abstract": art.abstract[:950],
            }
        )

    prompt = f"""Sen, klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp (Evidence-Based Medicine) standartlarına sıkı sıkıya bağlı bir kıdemli tıbbi editörsün.
Görevin: {settings.recipient_name} için aşağıda PubMed, ScienceDirect ve Europe PMC'den çekilmiş güncel hakemli aday makaleler arasından EN ÖNEMLİ ve KLİNİK PRATİĞE EN UYGUN en fazla {settings.max_articles} çalışmayı seçmek ve bunları Türkçe olarak özetlemek.

Seçim Kriterlerin:
1. Yalnızca kanıt düzeyi yüksek (Meta-analiz, Sistematik Derleme, Cochrane, Klinik Kılavuz, büyük/kaliteli Randomize Kontrollü Çalışma) insan çalışmalarını seç.
2. Mümkün olduğunca farklı uzmanlık alanlarından (Klinik Beslenme, Kilo/Metabolik Sağlık, Bağırsak/Mikrobiyota, Kadın Sağlığı/Hormonal, Sporcu Beslenmesi/Takviyeler) dengeli seçki oluştur.
3. Hayvan çalışması, çok küçük/zayıf pilot çalışma veya klinik diyetisyen pratiğiyle ilgisiz temel bilim çalışmalarını ELE.
4. Her özet net, abartısız, bilimsel terminolojiye sadık ve danışan pratiğine yönelik olsun. Sayısal/istatistiksel sonuçlar (ör. % düşüş, p değeri, katılımcı sayısı n=...) özet metninde varsa mutlaka belirt.
5. Uydurma bilgi EKLEME; yalnızca verilen başlık ve özetteki gerçek bulguları kullan.

Yalnızca aşağıdaki şemaya uyan geçerli bir JSON dizisi döndür (başka hiçbir açıklama yazma):
[
  {{
    "id": 0,
    "title_tr": "Çalışmanın anlaşılır, profesyonel Türkçe başlığı",
    "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
    "evidence_level": "Meta-Analiz / Sistematik Derleme / RCT / Klinik Kılavuz vb.",
    "key_finding": "2-3 cümlelik net, kanıta dayalı ana bulgu özeti (varsa n sayısı ve önemli oranlarla).",
    "clinical_takeaway": "1-2 cümlelik 'Klinik Pratik Notu': Diyetisyen bu bulguyu danışan görüşmelerinde nasıl değerlendirebilir?",
    "importance_score": 9
  }}
]

Aday Makaleler:
{json.dumps(payload_items, ensure_ascii=False)}
"""

    try:
        raw_text = _generate_json_with_fallback(
            api_key=settings.gemini_api_key,
            primary_model=settings.gemini_model,
            prompt=prompt,
        )
        selected_items = _extract_json_array(raw_text)

        curated: list[CuratedArticle] = []
        used_ids: set[int] = set()
        for item in selected_items:
            idx = int(item["id"])
            if idx < 0 or idx >= len(ranked) or idx in used_ids:
                continue
            used_ids.add(idx)
            curated.append(
                CuratedArticle(
                    article=ranked[idx],
                    title_tr=str(item.get("title_tr") or ranked[idx].title).strip(),
                    category=normalize_category(str(item.get("category") or "")),
                    evidence_level=normalize_evidence_level(
                        str(item.get("evidence_level") or "")
                    ),
                    key_finding=str(item.get("key_finding") or "").strip(),
                    clinical_takeaway=str(item.get("clinical_takeaway") or "").strip(),
                    importance_score=int(item.get("importance_score") or 8),
                )
            )
            if len(curated) >= settings.max_articles:
                break

        if curated:
            curated.sort(key=lambda c: c.importance_score, reverse=True)
            logger.info("Gemini tarafından %d seçkin makale özetlendi.", len(curated))
            return curated

        logger.warning("Gemini boş sonuç döndürdü; yedek özetlemeye geçiliyor.")
        return _fallback_curate(ranked, settings.max_articles)
    except Exception as exc:
        logger.error("Gemini API hatası (%s); yedek özetlemeye geçiliyor.", exc)
        return _fallback_curate(ranked, settings.max_articles)


def summarize_single_article(article: Article, settings: Settings) -> CuratedArticle:
    """Tek bir makale için Gemini API ile detaylı Türkçe klinik özet üretir."""
    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise ValueError(
            "GEMINI_API_KEY tanımlı değil. Lütfen Ayarlar panelinden veya .env dosyasından "
            "Google Gemini API anahtarınızı girin."
        )

    prompt = f"""Sen klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp standartlarına bağlı bir tıbbi editörsün.
{settings.recipient_name} için aşağıdaki hakemli makaleyi Türkçe olarak klinik pratiğe uygun biçimde özetle.
Yalnızca verilen başlık ve özetteki gerçek bulguları kullan; uydurma veri ekleme. Sayısal/istatistiksel sonuçlar (n, %, p değeri vb.) varsa mutlaka dahil et.

Yalnızca aşağıdaki JSON nesnesini döndür:
{{
  "title_tr": "Profesyonel ve anlaşılır Türkçe başlık",
  "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
  "evidence_level": "Meta-Analiz / Sistematik Derleme / RCT / Klinik Kılavuz / Cochrane Derlemesi",
  "key_finding": "3-4 cümlelik net, kanıta dayalı ana bulgu özeti.",
  "clinical_takeaway": "2 cümlelik 'Klinik Pratik Notu': Diyetisyen danışan görüşmelerinde nasıl uygulayabilir?",
  "importance_score": 9
}}

Makale Bilgisi:
- Dergi: {article.journal} ({article.source})
- Tarih: {article.published_date}
- Yayın Türü: {', '.join(article.publication_types)}
- Başlık: {article.title}
- Özet (Abstract): {article.abstract[:2800]}
"""

    raw = _generate_json_with_fallback(
        api_key=settings.gemini_api_key,
        primary_model=settings.gemini_model,
        prompt=prompt,
    ).strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", raw)
    if fence_match:
        raw = fence_match.group(1).strip()
    data = json.loads(raw)
    if isinstance(data, list) and data:
        data = data[0]

    return CuratedArticle(
        article=article,
        title_tr=str(data.get("title_tr") or article.title).strip(),
        category=normalize_category(str(data.get("category") or "")),
        evidence_level=normalize_evidence_level(str(data.get("evidence_level") or "")),
        key_finding=str(data.get("key_finding") or "").strip(),
        clinical_takeaway=str(data.get("clinical_takeaway") or "").strip(),
        importance_score=int(data.get("importance_score") or 8),
        is_ai=True,
    )


def batch_translate_and_summarize(
    articles: list[Article],
    settings: Settings,
    batch_size: int = 10,
) -> list[CuratedArticle]:
    """Birden fazla makaleyi paketler halinde hızlıca Türkçe klinik özete çevirir."""
    if not articles:
        return []
    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise ValueError(
            "GEMINI_API_KEY tanımlı değil. Lütfen Ayarlar'dan ücretsiz Gemini anahtarınızı girin."
        )

    results: list[CuratedArticle] = []
    for start in range(0, len(articles), batch_size):
        chunk = articles[start : start + batch_size]
        payload_items = [
            {
                "id": idx,
                "journal": art.journal,
                "publication_types": art.publication_types,
                "title": art.title,
                "abstract": art.abstract[:750],
            }
            for idx, art in enumerate(chunk)
        ]

        prompt = f"""Sen klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp standartlarına bağlı bir Türkçe tıbbi editörsün.
Aşağıdaki {len(chunk)} adet İngilizce hakemli makalenin TAMAMINI Türkçe olarak {settings.recipient_name} için özetle.
Kurallar:
- Her bir id (0..{len(chunk) - 1}) için mutlaka çıktı üret, hiçbirini atlama.
- Tüm alanlar %100 akıcı ve profesyonel Türkçe olsun (İngilizce cümle veya terim kalıntısı bırakma).
- Uydurma bilgi ekleme; yalnızca verilen başlık ve özetteki gerçek bulguları kullan. Özet metni kısaysa veya yoksa başlıktan elde edilen kapsamı dürüstçe belirt.

Yalnızca şu JSON dizisini döndür:
[
  {{
    "id": 0,
    "title_tr": "Profesyonel Türkçe başlık",
    "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
    "evidence_level": "Klinik Kılavuz | Cochrane Derlemesi | Meta-Analiz | Sistematik Derleme | Randomize Kontrollü Çalışma | Hakemli Klinik Çalışma",
    "key_finding": "2 cümlelik net, kanıta dayalı Türkçe ana bulgu özeti.",
    "clinical_takeaway": "1-2 cümlelik Türkçe klinik pratik notu.",
    "importance_score": 8
  }}
]

Makaleler:
{json.dumps(payload_items, ensure_ascii=False)}
"""
        try:
            raw_text = _generate_json_with_fallback(
                api_key=settings.gemini_api_key,
                primary_model=settings.gemini_model,
                prompt=prompt,
            )
            items = _extract_json_array(raw_text)
            for item in items:
                idx = int(item["id"])
                if 0 <= idx < len(chunk):
                    results.append(
                        CuratedArticle(
                            article=chunk[idx],
                            title_tr=str(item.get("title_tr") or chunk[idx].title).strip(),
                            category=normalize_category(str(item.get("category") or "")),
                            evidence_level=normalize_evidence_level(
                                str(item.get("evidence_level") or "")
                            ),
                            key_finding=str(item.get("key_finding") or "").strip(),
                            clinical_takeaway=str(item.get("clinical_takeaway") or "").strip(),
                            importance_score=int(item.get("importance_score") or 7),
                            is_ai=True,
                        )
                    )
        except Exception as exc:
            logger.warning("Toplu Türkçe çeviri paketi başarısız oldu (%d-%d): %s", start, start + len(chunk), exc)
    return results
