"""WhatsApp için okunaklı, 4096 karakter sınırına uyumlu günlük bülten formatlayıcı."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from src.models import CuratedArticle

TURKISH_MONTHS = {
    1: "Ocak",
    2: "Şubat",
    3: "Mart",
    4: "Nisan",
    5: "Mayıs",
    6: "Haziran",
    7: "Temmuz",
    8: "Ağustos",
    9: "Eylül",
    10: "Ekim",
    11: "Kasım",
    12: "Aralık",
}

WHATSAPP_SAFE_CHAR_LIMIT = 3800


def _turkey_date_str(now: datetime | None = None) -> str:
    """Türkiye saatine (UTC+3) göre okunaklı tarih döndürür."""
    tr_tz = timezone(timedelta(hours=3))
    dt = now.astimezone(tr_tz) if now else datetime.now(tr_tz)
    return f"{dt.day} {TURKISH_MONTHS[dt.month]} {dt.year}"


def _format_article_block(index: int, item: CuratedArticle) -> str:
    art = item.article
    lines = [
        f"*{index}. {item.title_tr}*",
        f"🏷️ _{item.category}_ | 🧬 _{item.evidence_level}_",
        f"📰 {art.journal} ({art.source}) • {art.published_date}",
        f"📌 *Özet:* {item.key_finding}",
        f"🩺 *Klinik Not:* {item.clinical_takeaway}",
    ]
    if art.url:
        lines.append(f"🔗 {art.url}")
    return "\n".join(lines)


def format_whatsapp_messages(
    curated_articles: list[CuratedArticle],
    recipient_name: str = "Dyt. Aydan Bilgin",
    total_scanned: int = 0,
    now: datetime | None = None,
) -> list[str]:
    """Seçilen makaleleri WhatsApp'a gönderilmeye hazır 1 veya daha fazla mesaja böler."""
    date_str = _turkey_date_str(now)

    if not curated_articles:
        return [
            (
                f"🩺 *Günlük Kanıta Dayalı Beslenme Bülteni*\n"
                f"👩‍⚕️ {recipient_name} • 📅 {date_str}\n\n"
                "Bugün PubMed, ScienceDirect ve Europe PMC taramasında yeni ve yüksek "
                "kanıt düzeyli (Meta-Analiz / Sistematik Derleme / RCT / Kılavuz) ek bir "
                "çalışma tespit edilmedi.\n\n"
                "_Yarın sabah tekrar otomatik taranacaktır._"
            )
        ]

    header = (
        f"🩺 *Günlük Kanıta Dayalı Beslenme Bülteni*\n"
        f"👩‍⚕️ {recipient_name} • 📅 {date_str}\n"
        f"🔬 *Kaynaklar:* PubMed • ScienceDirect • Europe PMC\n"
        f"📊 Bugün {total_scanned} yeni aday arasından *{len(curated_articles)} seçkin çalışma* derlendi:\n"
        f"{'─' * 24}\n"
    )

    footer = (
        f"\n{'─' * 24}\n"
        "_Tüm çalışmalar hakemli yüksek kanıt düzeyli insan araştırmalarından derlenmiştir. "
        "Bilgilendirme amaçlıdır; bireysel tıbbi tanı veya tedavi yerine geçmez._"
    )

    blocks = [_format_article_block(i, item) for i, item in enumerate(curated_articles, start=1)]

    messages: list[str] = []
    current = header
    for block in blocks:
        candidate = f"{current}\n{block}\n" if current != header else f"{current}\n{block}\n"
        if len(candidate) + len(footer) <= WHATSAPP_SAFE_CHAR_LIMIT:
            current = candidate
        else:
            messages.append(current.strip())
            current = f"🩺 *Günlük Bülten (Devam)* • {date_str}\n{'─' * 24}\n\n{block}\n"

    messages.append(f"{current.rstrip()}{footer}")
    return messages
