"""Son 1 yılın klinik özeti: Top 10 seçki + 8 Canlı Klinik Konu Dosyası (yearly_synthesis.json)."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

from src.config import Settings
from src.curator import _generate_json_with_fallback

logger = logging.getLogger(__name__)

CLINICAL_TOPICS: tuple[dict[str, Any], ...] = (
    {
        "slug": "kilo-yonetimi",
        "title": "Kilo Yönetimi, İştah ve Sürdürülebilir Diyet",
        "short_title": "Kilo ve İştah",
        "keywords": ("kilo", "obezite", "weight", "obesity", "iştah", "uyum", "adherence", "aralıklı oruç", "fasting", "kalori"),
        "categories": ("Metabolik Sağlık & Obezite", "Klinik Beslenme"),
    },
    {
        "slug": "insulin-diyabet",
        "title": "İnsülin Direnci, Prediyabet ve Tip 2 Diyabet",
        "short_title": "İnsülin ve Diyabet",
        "keywords": ("diyabet", "diabetes", "insülin", "insulin", "hba1c", "glisemik", "glycemic", "glukoz", "prediyabet", "bel çevresi"),
        "categories": ("Metabolik Sağlık & Obezite",),
    },
    {
        "slug": "kadin-sagligi",
        "title": "PKOS, Gebelik, Emzirme ve Menopoz",
        "short_title": "PKOS ve Kadın",
        "keywords": ("pkos", "pcos", "polikistik", "gebe", "pregnan", "gestasyonel", "emzirme", "menopoz", "menopause", "kadın", "women"),
        "categories": ("Kadın Sağlığı & Hormon",),
    },
    {
        "slug": "glp1-kas-koruma",
        "title": "GLP-1 Agonistleri ve Kas Kütlesi Koruma",
        "short_title": "GLP-1 ve Kas",
        "keywords": ("glp-1", "semaglutid", "liraglutid", "tirzepatid", "kas kütlesi", "yağsız", "sarkopeni", "sarcopenia", "protein"),
        "categories": ("Metabolik Sağlık & Obezite", "Sporcu Beslenmesi & Takviye", "Klinik Beslenme"),
    },
    {
        "slug": "bagirsak-mikrobiyota",
        "title": "Bağırsak Sağlığı, IBS ve Probiyotikler",
        "short_title": "Bağırsak ve IBS",
        "keywords": ("bağırsak", "mikrobiyota", "microbiota", "probiyotik", "probiotic", "prebiyotik", "fodmap", "ibs", "lif", "fiber", "polifenol"),
        "categories": ("Bağırsak & Mikrobiyota",),
    },
    {
        "slug": "akdeniz-enflamasyon-tiroid",
        "title": "Akdeniz Diyeti, Enflamasyon ve Tiroid",
        "short_title": "Akdeniz ve Tiroid",
        "keywords": ("akdeniz", "mediterranean", "enflamasyon", "inflammation", "crp", "tiroid", "thyroid", "hashimoto", "dash", "kardiyometabolik"),
        "categories": ("Klinik Beslenme", "Kadın Sağlığı & Hormon"),
    },
    {
        "slug": "cocuk-ergen",
        "title": "Çocuk ve Ergen Beslenmesi",
        "short_title": "Çocuk ve Ergen",
        "keywords": ("çocuk", "ergen", "adolesan", "pediatri", "children", "adolescent", "youth", "okul", "bebek", "infant"),
        "categories": ("Klinik Beslenme", "Kadın Sağlığı & Hormon", "Metabolik Sağlık & Obezite"),
    },
    {
        "slug": "kanitli-takviyeler",
        "title": "Kanıta Dayalı Takviyeler (İnozitol, D Vit, Omega-3, Magnezyum, Kreatin)",
        "short_title": "Kanıtlı Takviyeler",
        "keywords": ("inozitol", "inositol", "d vitamini", "vitamin d", "omega-3", "magnezyum", "magnesium", "kreatin", "creatine", "demir", "iron", "takviye", "supplement"),
        "categories": ("Sporcu Beslenmesi & Takviye", "Klinik Beslenme", "Kadın Sağlığı & Hormon"),
    },
)


def _match_topic_articles(topic_def: dict[str, Any], articles: list[dict[str, Any]], max_items: int = 12) -> list[dict[str, Any]]:
    kws = topic_def["keywords"]
    scored: list[tuple[int, dict[str, Any]]] = []
    for art in articles:
        hay = " ".join(
            [
                art.get("title_tr") or "",
                art.get("title") or "",
                art.get("population") or "",
                art.get("intervention") or "",
                art.get("key_finding") or "",
                " ".join(art.get("tags") or []),
            ]
        ).lower()
        hits = sum(1 for kw in kws if kw in hay)
        if hits > 0:
            score = hits * 10 + int(art.get("client_relevance_score") or 7) + int(art.get("importance_score") or 7)
            scored.append((score, art))
    scored.sort(key=lambda x: (x[0], x[1].get("published_date") or ""), reverse=True)
    return [a for _, a in scored[:max_items]]


def select_top_10_studies(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Son 1 yılda poliklinik pratiğini değiştiren en değerli 10 çalışmayı dengeli seçer."""
    eligible = [
        a
        for a in articles
        if int(a.get("client_relevance_score") or 7) >= 8 and a.get("title_tr") and a.get("key_finding")
    ]
    if len(eligible) < 10:
        eligible = [a for a in articles if a.get("title_tr") and a.get("key_finding")]

    def _rank_key(a: dict[str, Any]) -> tuple:
        ev = (a.get("evidence_level") or "").lower()
        ev_bonus = 3 if ("kılavuz" in ev or "şemsiye" in ev) else (2 if ("meta" in ev or "cochrane" in ev) else (1 if "sistematik" in ev else 0))
        return (
            int(a.get("client_relevance_score") or 7),
            ev_bonus,
            int(a.get("importance_score") or 7),
            float(a.get("evidence_score") or 0.0),
            a.get("published_date") or "",
        )

    ranked = sorted(eligible, key=_rank_key, reverse=True)
    # Farklı uzmanlık alanlarından çeşitlilik koruyarak ilk 10'u seç (bir kategoriden en fazla 3)
    selected: list[dict[str, Any]] = []
    cat_counts: dict[str, int] = {}
    for art in ranked:
        cat = art.get("category") or "Klinik Beslenme"
        if cat_counts.get(cat, 0) >= 3 and len(ranked) > 15:
            continue
        selected.append(art)
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if len(selected) >= 10:
            break
    return selected


def _fallback_topic_synthesis(topic_def: dict[str, Any], matched: list[dict[str, Any]]) -> dict[str, Any]:
    if not matched:
        return {
            "slug": topic_def["slug"],
            "title": topic_def["title"],
            "short_title": topic_def["short_title"],
            "study_count": 0,
            "executive_summary": "Bu başlıkta son 1 yıllık taramada yeni yüksek kanıtlı çalışma beklenmektedir.",
            "what_changed": "Yeni hakemli kılavuz ve meta-analizler günlük olarak izlenmektedir.",
            "practical_protocol": "Bireysel danışan değerlendirmesi esas alınmalıdır.",
            "patient_explanation": "Güncel kanıtlar bireysel ihtiyaçlarınıza göre beslenme planınıza uyarlanır.",
            "watchouts": "",
            "article_ids": [],
        }
    top_findings = " ".join((a.get("key_finding") or "") for a in matched[:2]).strip()
    top_takeaway = matched[0].get("clinical_takeaway") or ""
    watch = next((a.get("limitations") for a in matched if a.get("limitations")), "")
    return {
        "slug": topic_def["slug"],
        "title": topic_def["title"],
        "short_title": topic_def["short_title"],
        "study_count": len(matched),
        "executive_summary": top_findings[:340],
        "what_changed": f"Son 1 yılda {len(matched)} yüksek kanıtlı çalışma incelendi; {matched[0].get('title_tr', '')} öne çıkıyor.",
        "practical_protocol": top_takeaway[:260],
        "patient_explanation": top_takeaway[:220],
        "watchouts": watch[:200],
        "article_ids": [a["id"] for a in matched[:8]],
    }


def generate_yearly_synthesis(
    articles: list[dict[str, Any]],
    settings: Settings,
) -> dict[str, Any]:
    """Top 10 klinik karar şeridi + 8 canlı poliklinik konu dosyasını sentezler."""
    top10 = select_top_10_studies(articles)
    topic_buckets: list[tuple[dict[str, Any], list[dict[str, Any]]]] = [
        (tdef, _match_topic_articles(tdef, articles, max_items=10)) for tdef in CLINICAL_TOPICS
    ]

    topics_out: list[dict[str, Any]] = []
    top10_cards: list[dict[str, Any]] = []

    gemini_ready = bool(
        settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here"
    )

    # 1. Top 10 için 1 cümlelik net klinik karar + "Danışana Nasıl Anlatılır?" sentezi
    top10_ai_map: dict[str, dict[str, str]] = {}
    if gemini_ready and top10:
        payload = [
            {
                "id": a["id"],
                "title_tr": a.get("title_tr"),
                "population": a.get("population"),
                "intervention": a.get("intervention"),
                "key_finding": a.get("key_finding"),
                "clinical_takeaway": a.get("clinical_takeaway"),
            }
            for a in top10
        ]
        prompt = f"""Sen klinik diyetisyen editörüsün. Aşağıdaki son 1 yılın en değerli 10 çalışmasının HER BİRİ için iki çok net, kısa Türkçe cümle yaz:
1. "decision_line": Diyetisyenin 3 saniyede okuyacağı 1 cümlelik net klinik karar (doz, süre ve sonuç varsa mutlaka ekle).
2. "patient_script": Diyetisyenin danışana sade, anlaşılır ve abartısız dille 1-2 cümlede nasıl anlatabileceği (WhatsApp'tan doğrudan gönderilebilir dil).

Yalnızca şu JSON dizisini döndür:
[{{"id": "...", "decision_line": "...", "patient_script": "..."}}]

Çalışmalar:
{json.dumps(payload, ensure_ascii=False)}
"""
        try:
            raw = _generate_json_with_fallback(
                settings.gemini_api_key, "gemini-3.5-flash-lite", prompt
            )
            cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            for item in json.loads(cleaned):
                if isinstance(item, dict) and item.get("id"):
                    top10_ai_map[str(item["id"])] = {
                        "decision_line": str(item.get("decision_line") or "").strip(),
                        "patient_script": str(item.get("patient_script") or "").strip(),
                    }
        except Exception as exc:
            logger.warning("Top 10 AI sentez hatası (yedek metin kullanılıyor): %s", exc)

    for art in top10:
        ai_extra = top10_ai_map.get(art["id"], {})
        top10_cards.append(
            {
                "id": art["id"],
                "title_tr": art.get("title_tr") or art.get("title"),
                "category": art.get("category"),
                "evidence_level": art.get("evidence_level"),
                "journal": art.get("journal"),
                "published_date": art.get("published_date"),
                "decision_line": ai_extra.get("decision_line") or art.get("key_finding", "")[:210],
                "patient_script": ai_extra.get("patient_script") or art.get("clinical_takeaway", "")[:220],
            }
        )

    # 2. 8 Canlı Klinik Konu Dosyasının 1 yıllık sentezi
    if gemini_ready:
        topics_payload = [
            {
                "slug": tdef["slug"],
                "title": tdef["title"],
                "studies": [
                    {
                        "title_tr": a.get("title_tr"),
                        "evidence": a.get("evidence_level"),
                        "population": a.get("population"),
                        "intervention": a.get("intervention"),
                        "finding": a.get("key_finding"),
                        "takeaway": a.get("clinical_takeaway"),
                        "limitations": a.get("limitations"),
                    }
                    for a in matched[:6]
                ],
            }
            for tdef, matched in topic_buckets
            if matched
        ]
        prompt = f"""Sen kıdemli klinik beslenme editörüsün. Dyt. Aydan Bilgin için aşağıdaki {len(topics_payload)} poliklinik konu başlığının HER BİRİNDE, verilen son 1 yılın gerçek çalışmalarını sentezle.
Kurallar:
- Yalnızca verilen çalışmalardaki kanıtları kullan; doz, süre, n ve anlamlılık bilgisi varsa doğru aktar.
- Uydurma veri ekleme; %100 akıcı, sade ve profesyonel Türkçe yaz.

Yalnızca şu JSON dizisini döndür:
[
  {{
    "slug": "kilo-yonetimi",
    "executive_summary": "Son 1 yılda bu alandaki ana resmi özetleyen 2-3 cümle.",
    "what_changed": "Klinik yaklaşımda son 1 yılda öne çıkan/netleşen değişim (1-2 cümle).",
    "practical_protocol": "Poliklinikte uygulanabilir somut doz, porsiyon veya süre yaklaşımı (2 cümle).",
    "patient_explanation": "Danışana sade dille aktarılabilecek 2 cümlelik açıklama.",
    "watchouts": "Kısıtlılıklar, dikkat edilecek hasta grupları veya kanıt boşlukları (1-2 cümle)."
  }}
]

Konular ve Çalışmalar:
{json.dumps(topics_payload, ensure_ascii=False)}
"""
        ai_by_slug: dict[str, dict[str, Any]] = {}
        try:
            raw = _generate_json_with_fallback(
                settings.gemini_api_key, "gemini-3.5-flash-lite", prompt
            )
            cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            for item in json.loads(cleaned):
                if isinstance(item, dict) and item.get("slug"):
                    ai_by_slug[str(item["slug"])] = item
        except Exception as exc:
            logger.warning("8 konu sentezi AI hatası (yedek kullanılıyor): %s", exc)

        for tdef, matched in topic_buckets:
            fb = _fallback_topic_synthesis(tdef, matched)
            ai_item = ai_by_slug.get(tdef["slug"])
            if ai_item and matched:
                fb.update(
                    {
                        "executive_summary": str(ai_item.get("executive_summary") or fb["executive_summary"]).strip(),
                        "what_changed": str(ai_item.get("what_changed") or fb["what_changed"]).strip(),
                        "practical_protocol": str(ai_item.get("practical_protocol") or fb["practical_protocol"]).strip(),
                        "patient_explanation": str(ai_item.get("patient_explanation") or fb["patient_explanation"]).strip(),
                        "watchouts": str(ai_item.get("watchouts") or fb["watchouts"]).strip(),
                    }
                )
            topics_out.append(fb)
    else:
        for tdef, matched in topic_buckets:
            topics_out.append(_fallback_topic_synthesis(tdef, matched))

    return {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total_studies_analyzed": len(articles),
        "top_10": top10_cards,
        "topics": topics_out,
    }
