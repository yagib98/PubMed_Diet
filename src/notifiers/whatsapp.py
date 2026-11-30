"""WhatsApp bildirim gönderici (Meta Cloud API, Twilio, Evolution API, Dry-Run)."""

from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timedelta, timezone

import requests

from src.config import Settings
from src.models import CuratedArticle

logger = logging.getLogger(__name__)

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


def _normalize_phone(phone: str) -> str:
    """Telefon numarasından +, boşluk ve tireleri temizler (ör. 905321234567)."""
    cleaned = phone.replace("whatsapp:", "").strip()
    return "".join(ch for ch in cleaned if ch.isdigit())


def sanitize_meta_template_param(text: str, max_len: int = 350) -> str:
    """Meta şablon parametre kurallarına uyar: yeni satır/tab/fazla boşluk yasaktır."""
    cleaned = re.sub(r"[\r\n\t]+", " ", text or "")
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    if not cleaned:
        return "-"
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 3].rstrip() + "..."


def _today_tr_label() -> str:
    tr_tz = timezone(timedelta(hours=3))
    now = datetime.now(tr_tz)
    return f"{now.day} {TURKISH_MONTHS[now.month]} {now.year}"


def build_meta_template_payload(
    to_number: str,
    template_name: str,
    template_lang: str,
    item: CuratedArticle,
    date_label: str | None = None,
) -> dict:
    """Meta WhatsApp Cloud API için 7 parametreli Utility şablon yükü oluşturur."""
    art = item.article
    params = [
        sanitize_meta_template_param(date_label or _today_tr_label(), max_len=40),
        sanitize_meta_template_param(item.title_tr, max_len=140),
        sanitize_meta_template_param(item.category, max_len=60),
        sanitize_meta_template_param(f"{item.evidence_level} • {art.journal}", max_len=90),
        sanitize_meta_template_param(item.key_finding, max_len=320),
        sanitize_meta_template_param(item.clinical_takeaway, max_len=210),
        sanitize_meta_template_param(art.url or "PubMed", max_len=120),
    ]
    return {
        "messaging_product": "whatsapp",
        "to": to_number,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": template_lang or "tr"},
            "components": [
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": p} for p in params],
                }
            ],
        },
    }


def _send_via_meta(
    messages: list[str],
    settings: Settings,
    curated_articles: list[CuratedArticle] | None = None,
) -> None:
    """Resmi Meta WhatsApp Business Cloud API ile gönderim yapar."""
    if not settings.whatsapp_meta_token or not settings.whatsapp_meta_phone_number_id:
        raise ValueError(
            "Meta WhatsApp için WHATSAPP_META_TOKEN ve WHATSAPP_META_PHONE_NUMBER_ID gereklidir."
        )
    to_number = _normalize_phone(settings.whatsapp_to)
    if not to_number:
        raise ValueError("Alıcı telefon numarası (WHATSAPP_TO) tanımlı değil.")

    url = f"https://graph.facebook.com/v21.0/{settings.whatsapp_meta_phone_number_id}/messages"
    headers = {
        "Authorization": f"Bearer {settings.whatsapp_meta_token}",
        "Content-Type": "application/json",
    }

    if settings.whatsapp_meta_template_name:
        if not curated_articles:
            logger.info("Meta şablon modunda gönderilecek yeni çalışma yok; mesaj atlandı.")
            return
        date_label = _today_tr_label()
        for idx, item in enumerate(curated_articles, start=1):
            payload = build_meta_template_payload(
                to_number=to_number,
                template_name=settings.whatsapp_meta_template_name,
                template_lang=settings.whatsapp_meta_template_lang,
                item=item,
                date_label=date_label,
            )
            resp = requests.post(url, headers=headers, json=payload, timeout=25)
            if not resp.ok:
                raise RuntimeError(
                    f"Meta WhatsApp Template API hatası ({resp.status_code}): {resp.text}"
                )
            logger.info(
                "Meta WhatsApp şablon kartı %d/%d başarıyla gönderildi.",
                idx,
                len(curated_articles),
            )
            if idx < len(curated_articles):
                time.sleep(1.0)
        return

    for idx, body in enumerate(messages, start=1):
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "text",
            "text": {"preview_url": False, "body": body},
        }
        resp = requests.post(url, headers=headers, json=payload, timeout=25)
        if not resp.ok:
            raise RuntimeError(f"Meta WhatsApp API hatası ({resp.status_code}): {resp.text}")
        logger.info("Meta WhatsApp mesaj %d/%d başarıyla gönderildi.", idx, len(messages))
        if idx < len(messages):
            time.sleep(1.0)


def _send_via_twilio(messages: list[str], settings: Settings) -> None:
    """Twilio WhatsApp API ile gönderim yapar."""
    if not settings.twilio_account_sid or not settings.twilio_auth_token:
        raise ValueError(
            "Twilio için TWILIO_ACCOUNT_SID ve TWILIO_AUTH_TOKEN gereklidir."
        )
    to_number = _normalize_phone(settings.whatsapp_to)
    if not to_number:
        raise ValueError("Alıcı telefon numarası (WHATSAPP_TO) tanımlı değil.")

    url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_account_sid}/Messages.json"
    from_whatsapp = settings.twilio_whatsapp_from
    if not from_whatsapp.startswith("whatsapp:"):
        from_whatsapp = f"whatsapp:+{_normalize_phone(from_whatsapp)}"

    for idx, body in enumerate(messages, start=1):
        data = {
            "From": from_whatsapp,
            "To": f"whatsapp:+{to_number}",
            "Body": body,
        }
        resp = requests.post(
            url,
            data=data,
            auth=(settings.twilio_account_sid, settings.twilio_auth_token),
            timeout=25,
        )
        if not resp.ok:
            raise RuntimeError(f"Twilio WhatsApp API hatası ({resp.status_code}): {resp.text}")
        logger.info("Twilio WhatsApp mesaj %d/%d başarıyla gönderildi.", idx, len(messages))
        if idx < len(messages):
            time.sleep(1.0)


def _send_via_evolution(messages: list[str], settings: Settings) -> None:
    """Evolution API (kendi WhatsApp bağlantınız) üzerinden gönderim yapar."""
    if not settings.evolution_api_url or not settings.evolution_api_key or not settings.evolution_instance:
        raise ValueError(
            "Evolution API için EVOLUTION_API_URL, EVOLUTION_API_KEY ve EVOLUTION_INSTANCE gereklidir."
        )
    to_number = _normalize_phone(settings.whatsapp_to)
    if not to_number:
        raise ValueError("Alıcı telefon numarası (WHATSAPP_TO) tanımlı değil.")

    url = f"{settings.evolution_api_url}/message/sendText/{settings.evolution_instance}"
    headers = {
        "apikey": settings.evolution_api_key,
        "Content-Type": "application/json",
    }

    for idx, body in enumerate(messages, start=1):
        payload = {
            "number": to_number,
            "text": body,
            "linkPreview": False,
        }
        resp = requests.post(url, headers=headers, json=payload, timeout=25)
        if not resp.ok:
            raise RuntimeError(f"Evolution API hatası ({resp.status_code}): {resp.text}")
        logger.info("Evolution API mesaj %d/%d başarıyla gönderildi.", idx, len(messages))
        if idx < len(messages):
            time.sleep(1.5)


def send_whatsapp_digest(
    messages: list[str],
    settings: Settings,
    dry_run: bool = False,
    curated_articles: list[CuratedArticle] | None = None,
) -> None:
    """Yapılandırılan sağlayıcıya göre WhatsApp bültenini gönderir."""
    provider = "dry_run" if dry_run else settings.whatsapp_provider

    if provider == "dry_run":
        separator = "=" * 60
        for idx, msg in enumerate(messages, start=1):
            print(f"\n{separator}\n[WHATSAPP ÖNİZLEME - MESAJ {idx}/{len(messages)}]\n{separator}\n")
            print(msg)
        print(f"\n{separator}\n")
        return

    if provider == "meta":
        _send_via_meta(messages, settings, curated_articles=curated_articles)
    elif provider == "twilio":
        _send_via_twilio(messages, settings)
    elif provider == "evolution":
        _send_via_evolution(messages, settings)
    else:
        raise ValueError(
            f"Bilinmeyen WHATSAPP_PROVIDER: '{provider}'. "
            "Desteklenenler: meta, twilio, evolution, dry_run."
        )
