"""Doğal Türkçe kadın sesi (tr-TR-EmelNeural / edge-tts) sesli özet ve tıbbi telaffuz motoru."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import re
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

DEFAULT_FEMALE_VOICE = "tr-TR-EmelNeural"

# Tıbbi kısaltmaların ve istatistiksel ifadelerin Türkçe doğal konuşma okunuşları
MEDICAL_PRONUNCIATION_RULES: tuple[tuple[str, str], ...] = (
    (r"\bPKOS\b", "polikistik over sendromu"),
    (r"\bPCOS\b", "polikistik over sendromu"),
    (r"\bGLP-1\b", "G L P bir"),
    (r"\bHbA1c\b", "hemoglobin A bir C"),
    (r"\bHOMA-IR\b", "homa insülin direnci indeksi"),
    (r"\bRKÇ\b", "randomize kontrollü çalışma"),
    (r"\bRCT\b", "randomize kontrollü çalışma"),
    (r"\bIBS\b", "irritabl bağırsak sendromu"),
    (r"\bIBD\b", "inflamatuvar bağırsak hastalığı"),
    (r"\bVKİ\b", "vücut kitle indeksi"),
    (r"\bBMI\b", "vücut kitle indeksi"),
    (r"\bAKŞ\b", "açlık kan şekeri"),
    (r"\bCRP\b", "C reaktif protein"),
    (r"\bIL-6\b", "interlökin altı"),
    (r"\bIL-10\b", "interlökin on"),
    (r"\bLDL\b", "L D L kolesterol"),
    (r"\bHDL\b", "H D L kolesterol"),
    (r"\bGFR\b", "glomerüler filtrasyon hızı"),
    (r"\bFODMAP\b", "fodmap"),
    (r"\bDASH\b", "deş"),
    (r"\bEPA/DHA\b", "E P A ve D H A"),
    (r"\bEPA\b", "E P A"),
    (r"\bDHA\b", "D H A"),
    (r"\bCOI\b", "çıkar çatışması"),
    (r"\bGA\b", "güven aralığı"),
    (r"\bCI\b", "güven aralığı"),
    (r"\bHR\b", "tehlike oranı"),
    (r"\bOR\b", "olasılık oranı"),
    (r"mg/gün", "miligram bölü gün"),
    (r"g/gün", "gram bölü gün"),
    (r"mcg/gün", "mikrogram bölü gün"),
    (r"µg/gün", "mikrogram bölü gün"),
    (r"mg/dL", "miligram bölü desilitre"),
    (r"mmol/L", "milimol bölü litre"),
    (r"kcal/gün", "kilokalori bölü gün"),
    (r"\bkcal\b", "kilokalori"),
    (r"\bmg\b", "miligram"),
    (r"\bmcg\b", "mikrogram"),
    (r"\bIU\b", "ünite"),
    (r"≥", "en az "),
    (r"≤", "en fazla "),
    (r"±", "artı eksi "),
)


def normalize_for_turkish_tts(text: str) -> str:
    """Metindeki tıbbi kısaltma, istatistiksel ifade ve sembolleri akıcı Türkçe okunuşa çevirir."""
    out = (text or "").strip()
    if not out:
        return ""

    # İstatistiksel p değerlerini doğal konuşma diline çevir
    out = re.sub(r"\(\s*p\s*<\s*0[.,]0[0-5]\d*\s*\)", "(istatistiksel olarak anlamlı)", out, flags=re.IGNORECASE)
    out = re.sub(r"\bp\s*<\s*0[.,]0[0-5]\d*", "istatistiksel olarak anlamlı", out, flags=re.IGNORECASE)
    out = re.sub(r"\bp\s*>\s*0[.,]05\b", "istatistiksel olarak anlamlı olmayan", out, flags=re.IGNORECASE)
    out = re.sub(r"\bp\s*=\s*0[.,]00[0-9]+\b", "istatistiksel olarak ileri düzeyde anlamlı", out, flags=re.IGNORECASE)
    out = re.sub(r"\bp\s*=\s*0[.,]\d+\b", "", out, flags=re.IGNORECASE)
    out = re.sub(r"\(\s*n\s*=\s*([\d.,]+)\s*\)", r"(toplam \1 katılımcı)", out, flags=re.IGNORECASE)
    out = re.sub(r"\bn\s*=\s*([\d.,]+)", r"toplam \1 katılımcı", out, flags=re.IGNORECASE)

    # Yüzde ifadeleri (%18 -> yüzde 18, -%0.64 -> eksi yüzde 0,64)
    out = re.sub(r"-%\s*(\d+(?:[.,]\d+)?)", r"eksi yüzde \1", out)
    out = re.sub(r"%\s*(\d+(?:[.,]\d+)?)", r"yüzde \1", out)
    out = re.sub(r"(\d+(?:[.,]\d+)?)\s*%", r"yüzde \1", out)

    for pattern, replacement in MEDICAL_PRONUNCIATION_RULES:
        out = re.sub(pattern, replacement, out)

    # Konuşmayı bozan parantez / sembol temizliği
    out = out.replace("·", ", ").replace("•", ", ").replace("—", ", ").replace(";", ",")
    out = re.sub(r"\(\s*,?\s*\)", "", out)
    out = re.sub(r"\s{2,}", " ", out)
    out = re.sub(r"\s+([.,!?])", r"\1", out)
    return out.strip()


def audio_slug_for_id(item_id: str) -> str:
    """Her çalışma kimliği için kısa ve dosya sistemi dostu tekil dosya adı üretir."""
    digest = hashlib.sha1((item_id or "").encode("utf-8")).hexdigest()[:12]
    return f"study_{digest}.mp3"


def build_article_podcast_script(art: dict[str, Any]) -> str:
    """Tek bir çalışma için doğal, sıcak ve akıcı Türkçe kadın spiker metni oluşturur."""
    title = art.get("title_tr") or art.get("title") or ""
    ev = art.get("evidence_level") or "hakemli klinik çalışma"
    journal = art.get("journal") or ""
    pop = art.get("population") or ""
    interv = art.get("intervention") or ""
    finding = art.get("key_finding") or ""
    takeaway = art.get("clinical_takeaway") or ""
    limit = art.get("limitations") or ""

    parts = [f"{title}."]
    if journal:
        parts.append(f"Bu {ev.lower()}, {journal} dergisinde yayımlandı.")
    if pop:
        parts.append(f"Çalışma kapsamı: {pop}.")
    if interv:
        parts.append(f"Uygulanan protokol: {interv}.")
    if finding:
        parts.append(f"Temel bulguya göre, {finding}")
    if takeaway:
        parts.append(f"Poliklinik pratiği için özet not: {takeaway}")
    if limit:
        parts.append(f"Dikkat edilmesi gereken kısıtlılık: {limit}.")

    return normalize_for_turkish_tts(" ".join(parts))


def build_weekly_briefing_script(top_articles: list[dict[str, Any]], recipient_name: str = "Diyetisyen Aydan Bilgin") -> str:
    """En değerli 5 çalışmadan oluşan 3 dakikalık doğal haftalık sesli bülten senaryosu."""
    ordinals = ("İlk çalışmamız", "İkinci çalışmamız", "Üçüncü çalışmamız", "Dördüncü çalışmamız", "Beşinci ve son çalışmamız")
    parts = [
        f"Merhaba {recipient_name}. Bu haftanın poliklinik beslenme özetinde, danışan pratiğinizde öne çıkan {len(top_articles)} yüksek kanıtlı çalışmayı kısaca dinliyorsunuz."
    ]
    for idx, art in enumerate(top_articles[:5]):
        lead = ordinals[idx] if idx < len(ordinals) else f"{idx + 1}. çalışmamız"
        cat = art.get("category") or "klinik beslenme"
        title = art.get("title_tr") or art.get("title") or ""
        finding = art.get("key_finding") or ""
        takeaway = art.get("clinical_takeaway") or ""
        parts.append(
            f"{lead}, {cat} alanından: {title}. {finding} Klinik pratikte öne çıkan mesaj ise şöyle: {takeaway}"
        )
    parts.append("Haftalık sesli özetimiz sona erdi. Tüm detaylar ve kaynak bağlantıları uygulama kartlarında sizi bekliyor. İyi çalışmalar dilerim.")
    return normalize_for_turkish_tts(" ".join(parts))


def build_topic_synthesis_script(topic: dict[str, Any]) -> str:
    """8 canlı klinik konu dosyasından biri için doğal Türkçe sesli sentez metni."""
    parts = [
        f"{topic.get('title', '')} konusunda son bir yılın klinik beslenme sentezi.",
        topic.get("executive_summary", ""),
    ]
    if topic.get("practical_protocol"):
        parts.append(f"Pratik doz ve porsiyon yaklaşımı: {topic['practical_protocol']}")
    if topic.get("patient_explanation"):
        parts.append(f"Danışana özet anlatım önerisi: {topic['patient_explanation']}")
    if topic.get("watchouts"):
        parts.append(f"Dikkat edilmesi gereken noktalar: {topic['watchouts']}")
    return normalize_for_turkish_tts(" ".join(parts))


async def _synthesize_async(text: str, output_path: Path, voice: str, rate: str) -> None:
    import edge_tts

    output_path.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    await communicate.save(str(output_path))


def synthesize_mp3(
    text: str,
    output_path: Path,
    voice: str = DEFAULT_FEMALE_VOICE,
    rate: str = "+0%",
) -> bool:
    """Verilen metni edge-tts (tr-TR-EmelNeural kadın sesi) ile MP3 olarak kaydeder."""
    cleaned = (text or "").strip()
    if not cleaned:
        return False
    try:
        asyncio.run(_synthesize_async(cleaned, output_path, voice=voice, rate=rate))
        return output_path.exists() and output_path.stat().st_size > 1000
    except Exception as exc:
        logger.warning("MP3 üretim hatası (%s): %s", output_path.name, exc)
        return False
