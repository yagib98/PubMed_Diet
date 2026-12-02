"""Kanıt düzeyi uygunluk filtresi, puanlama ve Google Gemini API ile klinik kürasyon + Türkçe özetleme."""

from __future__ import annotations

import json
import logging
import re
import time

from src.config import (
    EXCLUDED_PUBLICATION_TYPES,
    EXCLUDED_TITLE_KEYWORDS,
    HIGH_IMPACT_JOURNALS,
    HUMAN_ONLY_EXCLUSION_KEYWORDS,
    Settings,
)
from src.models import Article, CuratedArticle

logger = logging.getLogger(__name__)

MIN_ABSTRACT_CHARS = 80
PROMPT_VERSION = "v2.1"

CANONICAL_CATEGORIES: tuple[str, ...] = (
    "Klinik Beslenme",
    "Metabolik Sağlık & Obezite",
    "Bağırsak & Mikrobiyota",
    "Kadın Sağlığı & Hormon",
    "Sporcu Beslenmesi & Takviye",
)

# Birincil model yoğunluk (503) veya 404 verirse sırayla denenecek aktif Gemini modelleri
GEMINI_FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
)


def normalize_category(raw: str) -> str:
    """Yapay zeka çıktısını her zaman 5 standart uzmanlık kategorisinden birine eşler."""
    text = (raw or "").strip()
    if text in CANONICAL_CATEGORIES:
        return text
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


def has_sufficient_abstract(article: Article, min_chars: int = MIN_ABSTRACT_CHARS) -> bool:
    """Yapay zekanın başlıktan uydurma yapmaması için yeterli özet metni kontrolü."""
    return len((article.abstract or "").strip()) >= min_chars


def evaluate_clinical_eligibility(
    article: Article,
    require_abstract: bool = True,
) -> tuple[bool, str]:
    """Makalenin klinik beslenme kanıt kriterlerine uygunluğunu sıkı biçimde doğrular.

    Reddedilen tuzak kayıtlar:
    - Geri çekilmiş (Retracted) / Erratum / Corrigendum
    - Sonucu olmayan çalışma protokolleri (Study Protocol / Trial Protocol)
    - Kongre özeti, editöre mektup, yorum, ön baskı (Preprint)
    - Hayvan deneyi (mice/rat/murine/rodent) veya in-vitro / preklinik çalışmalar
    - Özet metni eksik/boş kayıtlar (require_abstract=True ise)
    """
    title_lower = (article.title or "").lower()
    abstract_lower = (article.abstract or "").lower()
    combined = f"{title_lower} {abstract_lower}"
    pub_types_lower = [pt.lower().strip() for pt in (article.publication_types or [])]
    journal_lower = (article.journal or "").lower()
    url_lower = (article.url or "").lower()

    # 1. Geri çekilmiş, düzeltme, mektup, protokol veya ön baskı yayın türleri
    for pt in pub_types_lower:
        if any(excl in pt for excl in EXCLUDED_PUBLICATION_TYPES):
            return False, f"dislanan_yayin_turu:{pt}"

    # 2. Başlıkta protokol, geri çekme, editöre mektup, kongre özeti veya ön baskı sinyali
    for kw in EXCLUDED_TITLE_KEYWORDS:
        if kw in title_lower:
            return False, f"dislanan_baslik:{kw}"

    # 3. Preprint sunucu kontrolü (medRxiv / bioRxiv / Research Square)
    if any(p in journal_lower or p in url_lower for p in ("medrxiv", "biorxiv", "research square", "ssrn")):
        return False, "preprint"

    # 4. Hayvan / in-vitro / preklinik çalışma kontrolü
    for kw in HUMAN_ONLY_EXCLUSION_KEYWORDS:
        if kw in combined:
            return False, f"insan_disi_calisma:{kw}"

    # 5. Özet metni yeterlilik kontrolü (Gemini'ye boş/eksik abstract gitmesini önler)
    if require_abstract and not has_sufficient_abstract(article):
        return False, "eksik_ozet"

    return True, "uygun"


def is_human_clinical_study(article: Article, require_abstract: bool = True) -> bool:
    """Klinik uygunluk filtresinin boolean kısayolu."""
    ok, _ = evaluate_clinical_eligibility(article, require_abstract=require_abstract)
    return ok


def compute_evidence_score(article: Article) -> float:
    """Yayın türü, dergi etki düzeyi ve özet doluluğuna göre ön kanıt puanı hesaplar."""
    score = 0.0
    pub_types_lower = " ".join(article.publication_types).lower()
    title_lower = article.title.lower()
    journal_lower = article.journal.lower().strip()

    if "practice guideline" in pub_types_lower or "guideline" in pub_types_lower or "guideline" in title_lower:
        score += 5.0
    if "cochrane" in journal_lower:
        score += 5.0
    if "umbrella review" in title_lower:
        score += 4.8
    elif "meta-analysis" in pub_types_lower or "meta-analysis" in title_lower:
        score += 4.5
    elif "systematic review" in pub_types_lower or "systematic review" in title_lower:
        score += 4.0
    elif "randomized controlled trial" in pub_types_lower or "randomized" in title_lower or "randomised" in title_lower:
        score += 3.5

    if journal_lower in HIGH_IMPACT_JOURNALS:
        score += 3.0

    if len(article.abstract) >= 300:
        score += 1.5
    elif len(article.abstract) >= MIN_ABSTRACT_CHARS:
        score += 0.5

    score += min(len(article.topic_tags) * 0.3, 1.0)
    return round(score, 2)


def prefilter_and_rank(articles: list[Article], top_k: int = 20) -> list[Article]:
    """Klinik uygunluk filtresinden geçirir, kanıt puanı hesaplar ve en güçlü adayları seçer."""
    filtered: list[Article] = []
    for art in articles:
        if not is_human_clinical_study(art, require_abstract=True):
            continue
        art.evidence_score = compute_evidence_score(art)
        filtered.append(art)

    filtered.sort(key=lambda a: (a.evidence_score, a.published_date), reverse=True)
    return filtered[:top_k]


def _build_clinical_safety_settings():
    """Beslenme/tıp terminolojisinin (anoreksiya, obezite, kanser, mortalite) yanlışlıkla engellenmesini önler."""
    from google.genai import types

    return [
        types.SafetySetting(
            category=types.HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
            threshold=types.HarmBlockThreshold.BLOCK_ONLY_HIGH,
        ),
        types.SafetySetting(
            category=types.HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold=types.HarmBlockThreshold.BLOCK_ONLY_HIGH,
        ),
        types.SafetySetting(
            category=types.HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold=types.HarmBlockThreshold.BLOCK_ONLY_HIGH,
        ),
        types.SafetySetting(
            category=types.HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
            threshold=types.HarmBlockThreshold.BLOCK_ONLY_HIGH,
        ),
    ]


def _generate_json_with_fallback(
    api_key: str,
    primary_model: str,
    prompt: str,
    max_retries_per_model: int = 3,
    base_backoff_seconds: float = 1.5,
) -> str:
    """Gemini çağrısı: 429/503/504 için exponential backoff + yedek model + güvenlik filtresi koruması."""
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=45_000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )
    safety_settings = _build_clinical_safety_settings()
    models_to_try: list[str] = []
    for m in (primary_model, *GEMINI_FALLBACK_MODELS):
        if m and m not in models_to_try:
            models_to_try.append(m)

    last_exc: Exception | None = None
    for model_name in models_to_try:
        for attempt in range(max_retries_per_model):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.15,
                        response_mime_type="application/json",
                        safety_settings=safety_settings,
                    ),
                )
                candidates = getattr(response, "candidates", None) or []
                if candidates:
                    finish_reason = str(getattr(candidates[0], "finish_reason", "")).upper()
                    if "SAFETY" in finish_reason and not (response.text or "").strip():
                        raise RuntimeError(f"Gemini güvenlik filtresi tetiklendi ({finish_reason})")
                if response.text and response.text.strip():
                    if model_name != primary_model:
                        logger.info("Gemini yedek modeli ile yanıt alındı: %s", model_name)
                    return response.text
                raise RuntimeError("Gemini boş yanıt döndürdü.")
            except Exception as exc:
                last_exc = exc
                err_str = str(exc)
                # 404 (model kullanımdan kalkmış): beklemeden sonraki modele geç
                if "404" in err_str or "NOT_FOUND" in err_str:
                    logger.warning("Gemini model '%s' bulunamadı (404), sonraki modele geçiliyor.", model_name)
                    break
                # 429 / 503 / 504: exponential backoff ile tekrar dene
                is_transient = any(code in err_str for code in ("429", "RESOURCE_EXHAUSTED", "503", "504", "DEADLINE_EXCEEDED"))
                if is_transient and attempt < max_retries_per_model - 1:
                    delay = base_backoff_seconds * (2**attempt)
                    logger.warning(
                        "Gemini '%s' geçici hata (%s); %.1f sn sonra tekrar deneniyor (%d/%d)...",
                        model_name,
                        err_str[:90],
                        delay,
                        attempt + 1,
                        max_retries_per_model,
                    )
                    time.sleep(delay)
                    continue
                logger.warning("Gemini model '%s' başarısız (%s), sonraki model deneniyor...", model_name, err_str[:120])
                break
    raise RuntimeError(f"Hiçbir Gemini modeli yanıt veremedi: {last_exc}")


def _extract_json_array(raw_text: str) -> list[dict]:
    """Gemini çıktısından JSON dizisini beklenmedik karakterlere dayanıklı biçimde ayıklar."""
    text = (raw_text or "").strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()

    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        # Metin etrafında fazladan açıklama varsa ilk '[' ile son ']' arasını kurtar
        start = text.find("[")
        end = text.rfind("]")
        if start != -1 and end > start:
            data = json.loads(text[start : end + 1])
        else:
            raise

    if isinstance(data, dict):
        if "selected_articles" in data and isinstance(data["selected_articles"], list):
            return data["selected_articles"]
        return [data]
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    raise ValueError("Beklenen JSON listesi bulunamadı.")


def _safe_int_score(raw_val: object, default: int = 7) -> int:
    try:
        val = int(round(float(str(raw_val))))
        return min(10, max(1, val))
    except Exception:
        return default


def _fallback_curate(candidates: list[Article], max_articles: int) -> list[CuratedArticle]:
    """Gemini API anahtarı yoksa veya hata verirse deterministik yedek özet üretir."""
    curated: list[CuratedArticle] = []
    for art in candidates[:max_articles]:
        pub_types = ", ".join(art.publication_types) if art.publication_types else "Hakemli Klinik Çalışma"
        snippet = (art.abstract[:260] + "...") if len(art.abstract) > 260 else art.abstract
        curated.append(
            CuratedArticle(
                article=art,
                title_tr=art.title,
                category=normalize_category(art.topic_tags[0] if art.topic_tags else ""),
                evidence_level=normalize_evidence_level(pub_types),
                key_finding=snippet,
                clinical_takeaway="Detaylı metodoloji ve klinik uygulama için orijinal makaleyi inceleyiniz.",
                importance_score=min(10, max(6, int(round(art.evidence_score)))),
                is_ai=False,
            )
        )
    return curated


def _clean_tags(raw_tags: object) -> list[str]:
    if not isinstance(raw_tags, list):
        return []
    cleaned: list[str] = []
    for t in raw_tags[:4]:
        val = str(t or "").strip().lstrip("#")
        if val and val not in cleaned:
            cleaned.append(val[:28])
    return cleaned


def _parse_pico_curated(article: Article, item: dict, default_score: int = 7) -> CuratedArticle | None:
    """Gemini PICO v2.1 JSON çıktısını güvenli şekilde CuratedArticle nesnesine çevirir."""
    if item.get("clinical_nutrition_relevant") is False:
        return None
    key_finding = str(item.get("key_finding") or "").strip()
    if not key_finding:
        return None
    client_rel = _safe_int_score(item.get("client_relevance_score"), default_score)
    # Yoğun bakım / parenteral / beslenme dışı cerrahi gibi poliklinik diyetisyenine ilgisiz kayıtları ele (skor <= 3)
    if client_rel <= 3:
        return None
    return CuratedArticle(
        article=article,
        title_tr=str(item.get("title_tr") or article.title).strip(),
        category=normalize_category(str(item.get("category") or "")),
        evidence_level=normalize_evidence_level(str(item.get("evidence_level") or "")),
        key_finding=key_finding,
        clinical_takeaway=str(item.get("clinical_takeaway") or "").strip()
        or "Klinik uygulama için orijinal hakemli yayını inceleyiniz.",
        importance_score=_safe_int_score(item.get("importance_score"), default_score),
        is_ai=True,
        population=str(item.get("population") or "").strip()[:160],
        intervention=str(item.get("intervention") or "").strip()[:180],
        limitations=str(item.get("limitations") or "").strip()[:180],
        tags=_clean_tags(item.get("tags")),
        client_relevance_score=client_rel,
        flashcard_q=str(item.get("flashcard_q") or "").strip()[:220],
        flashcard_a=str(item.get("flashcard_a") or "").strip()[:280],
        prompt_version=PROMPT_VERSION,
    )


CLINICAL_ACCURACY_RULES = """Klinik Doğruluk, Poliklinik Önceliği ve PICO Kuralları (KESİN UYULACAK):
1. Hedef kullanıcı: Bireysel ve poliklinik beslenme danışmanlığı veren klinik diyetisyen (Dyt. Aydan Bilgin).
2. client_relevance_score (1-10):
   - 9-10: Kilo/obezite, insülin direnci/tip 2 diyabet, GLP-1 & beslenme, PKOS, tiroid/Hashimoto, gebelik/menopoz, IBS/FODMAP/probiyotik/mikrobiyota, Akdeniz/DASH/anti-enflamatuar beslenme, sporcu beslenmesi, D vit/Omega-3/magnezyum/kreatin/demir gibi danışan görüşmesinde doğrudan işe yarayan konular.
   - 5-8: Genel klinik beslenme, kardiyometabolik sağlık, yaşlanma, uyku/stres & beslenme, onkoloji destek beslenmesi.
   - 1-3: Yoğun bakım tüp/parenteral beslenme, cerrahi dikiş/ameliyat tekniği, yenidoğan YBÜ mamaları, beslenme dışı ilaç/laboratuvar çalışmaları (bunları 3 ve altı puanla).
3. Örneklem (n), süre, dozaj ve p-değeri / %95 GA özette geçiyorsa AYNEN aktar; hedef popülasyonu ASLA aşırı genelleme; p > 0.05 sonuçları ASLA olumlu etki gibi abartma.
4. Kısıtlılık veya fonlama (COI) özette varsa "limitations" alanına tek satır yaz; yoksa boş bırak (""), uydurma.
5. flashcard_q ve flashcard_a: Danışan pratiğinde akılda kalması gereken 1 kısa klinik soru + 1 net kanıta dayalı cevap üret.
6. Tüm alanlar %100 akıcı Türkçe olsun."""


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

    payload_items = [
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
        for idx, art in enumerate(ranked)
    ]

    prompt = f"""Sen, klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp standartlarına sıkı sıkıya bağlı bir kıdemli tıbbi editörsün.
Görevin: {settings.recipient_name} için aşağıdaki hakemli aday makaleler arasından EN ÖNEMLİ ve KLİNİK PRATİĞE EN UYGUN en fazla {settings.max_articles} insan çalışmasını seçmek ve Türkçe özetlemek.

{CLINICAL_ACCURACY_RULES}

Ek Seçim Kriterleri:
- Farklı uzmanlık alanlarından (Klinik Beslenme, Metabolik Sağlık & Obezite, Bağırsak & Mikrobiyota, Kadın Sağlığı & Hormon, Sporcu Beslenmesi & Takviye) dengeli seçki oluştur.
- Hayvan çalışması, protokol veya zayıf ön çalışma görürsen ELE.

Yalnızca aşağıdaki şemaya uyan geçerli bir JSON dizisi döndür:
[
  {{
    "id": 0,
    "clinical_nutrition_relevant": true,
    "title_tr": "Profesyonel Türkçe başlık",
    "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
    "evidence_level": "Klinik Kılavuz | Cochrane Derlemesi | Şemsiye Derleme | Meta-Analiz | Sistematik Derleme | Randomize Kontrollü Çalışma",
    "population": "Örneklem ve tam hedef grup (ör. Tip 2 diyabetli yetişkinler, 22 RKÇ, n=1.980)",
    "intervention": "Müdahale, dozaj ve süre (ör. Günlük probiyotik takviyesi, ≥8 hafta)",
    "key_finding": "Temel klinik bulgu ve p-değeri / %95 GA (1-2 net cümle)",
    "clinical_takeaway": "Klinik Pratik Notu: Diyetisyen bu bulguyu danışan pratiğinde nasıl değerlendirebilir? (1-2 cümle)",
    "limitations": "Özette geçiyorsa tek satır kısıtlılık veya fonlama/COI bilgisi; geçmiyorsa boş bırak (\"\")",
    "tags": ["Diyabet", "Probiyotik"],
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
            try:
                idx = int(item.get("id", -1))
            except (TypeError, ValueError):
                continue
            if idx < 0 or idx >= len(ranked) or idx in used_ids:
                continue
            parsed = _parse_pico_curated(ranked[idx], item, default_score=8)
            if parsed is None:
                continue
            used_ids.add(idx)
            curated.append(parsed)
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
    if not has_sufficient_abstract(article):
        raise ValueError(
            "Bu makalenin özet (abstract) metni kaynakta henüz eksik olduğu için güvenli klinik özet üretilemiyor."
        )

    prompt = f"""Sen klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp standartlarına bağlı bir tıbbi editörsün.
{settings.recipient_name} için aşağıdaki hakemli makaleyi Türkçe olarak özetle.

{CLINICAL_ACCURACY_RULES}

Yalnızca aşağıdaki JSON nesnesini döndür:
{{
  "clinical_nutrition_relevant": true,
  "title_tr": "Profesyonel Türkçe başlık",
  "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
  "evidence_level": "Klinik Kılavuz | Cochrane Derlemesi | Şemsiye Derleme | Meta-Analiz | Sistematik Derleme | Randomize Kontrollü Çalışma",
  "population": "Örneklem ve tam hedef popülasyon",
  "intervention": "Müdahale, dozaj ve takip süresi",
  "key_finding": "Temel klinik bulgu ve p-değeri / %95 GA (2-3 net cümle)",
  "clinical_takeaway": "Klinik Pratik Notu (1-2 net cümle)",
  "limitations": "Özette belirtilen kısıtlılık veya fonlama/COI (yoksa boş string)",
  "tags": ["Etiket1", "Etiket2"],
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
    )
    items = _extract_json_array(raw)
    if not items:
        raise ValueError("Gemini geçerli özet JSON çıktısı üretemedi.")
    parsed = _parse_pico_curated(article, items[0], default_score=8)
    if parsed is None:
        # Tekil kullanıcı isteğinde relevance false gelse bile zorla üret
        items[0]["clinical_nutrition_relevant"] = True
        parsed = _parse_pico_curated(article, items[0], default_score=7)
    if parsed is None:
        raise ValueError("Gemini geçerli özet metni döndürmedi.")
    return parsed


def batch_translate_and_summarize(
    articles: list[Article],
    settings: Settings,
    batch_size: int = 6,
) -> list[CuratedArticle]:
    """Özet metni yeterli olan makaleleri paketler halinde hızlıca Türkçe klinik özete çevirir."""
    eligible = [art for art in articles if is_human_clinical_study(art, require_abstract=True)]
    if not eligible:
        return []
    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise ValueError(
            "GEMINI_API_KEY tanımlı değil. Lütfen Ayarlar'dan ücretsiz Gemini anahtarınızı girin."
        )

    results: list[CuratedArticle] = []
    for start in range(0, len(eligible), batch_size):
        chunk = eligible[start : start + batch_size]
        payload_items = [
            {
                "id": idx,
                "journal": art.journal,
                "publication_types": art.publication_types,
                "title": art.title,
                "abstract": art.abstract[:850],
            }
            for idx, art in enumerate(chunk)
        ]

        prompt = f"""Sen klinik beslenme ve diyetetik alanında uzman, kanıta dayalı tıp standartlarına bağlı bir Türkçe tıbbi editörsün.
Aşağıdaki {len(chunk)} adet İngilizce hakemli makalenin TAMAMINI Türkçe olarak {settings.recipient_name} için özetle.

{CLINICAL_ACCURACY_RULES}
- Her bir id (0..{len(chunk) - 1}) için mutlaka çıktı üret, hiçbirini atlama.

Yalnızca şu JSON dizisini döndür:
[
  {{
    "id": 0,
    "clinical_nutrition_relevant": true,
    "title_tr": "Profesyonel Türkçe başlık",
    "category": "Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye",
    "evidence_level": "Klinik Kılavuz | Cochrane Derlemesi | Şemsiye Derleme | Meta-Analiz | Sistematik Derleme | Randomize Kontrollü Çalışma | Hakemli Klinik Çalışma",
    "population": "Örneklem ve tam hedef grup (kısa, net)",
    "intervention": "Müdahale, dozaj ve süre (kısa, net)",
    "key_finding": "Temel klinik bulgu ve p-değeri / istatistiksel sonuç (1-2 net cümle)",
    "clinical_takeaway": "Klinik pratik notu (1-2 net cümle)",
    "limitations": "Özette geçiyorsa kısıtlılık/fonlama (yoksa boş string)",
    "tags": ["Etiket1", "Etiket2"],
    "client_relevance_score": 9,
    "flashcard_q": "Danışan pratiğine yönelik 1 kısa klinik soru",
    "flashcard_a": "Kanıta dayalı 1-2 cümlelik net cevap",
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
                try:
                    idx = int(item.get("id", -1))
                except (TypeError, ValueError):
                    continue
                if 0 <= idx < len(chunk):
                    parsed = _parse_pico_curated(chunk[idx], item, default_score=7)
                    if parsed is not None:
                        results.append(parsed)
        except Exception as exc:
            logger.warning("Toplu Türkçe çeviri paketi başarısız oldu (%d-%d): %s", start, start + len(chunk), exc)
    return results
