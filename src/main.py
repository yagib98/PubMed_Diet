"""Ana çalışma akışı (CLI giriş noktası)."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from src.config import Settings
from src.curator import curate_and_summarize
from src.dedup import deduplicate_articles, load_seen_ids, save_seen_ids
from src.fetchers import (
    fetch_europe_pmc_articles,
    fetch_pubmed_articles,
    fetch_sciencedirect_articles,
)
from src.formatter import format_whatsapp_messages
from src.notifiers import send_whatsapp_digest

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pubmed_diet")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Diyetisyen Aydan Bilgin - Günlük Bilimsel Beslenme Literatür Takip Sistemi"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="WhatsApp mesajı göndermez ve seen_articles.json dosyasını değiştirmez; önizleme yazdırır.",
    )
    parser.add_argument(
        "--days-back",
        type=int,
        default=None,
        help="Geriye dönük taranacak gün sayısı (varsayılan .env / 3 gün).",
    )
    parser.add_argument(
        "--max-articles",
        type=int,
        default=None,
        help="Günlük seçilecek maksimum çalışma sayısı (varsayılan .env / 5).",
    )
    parser.add_argument(
        "--output-file",
        type=Path,
        default=None,
        help="Oluşturulan WhatsApp mesajını ayrıca bu dosyaya kaydeder.",
    )
    return parser.parse_args(argv)


def run_pipeline(args: argparse.Namespace) -> int:
    base_settings = Settings.from_env()
    settings = Settings(
        **{
            **base_settings.__dict__,
            "days_back": args.days_back if args.days_back is not None else base_settings.days_back,
            "max_articles": args.max_articles
            if args.max_articles is not None
            else base_settings.max_articles,
        }
    )

    logger.info(
        "Günlük literatür taraması başlıyor (Son %d gün, maks %d çalışma, sağlayıcı: %s)...",
        settings.days_back,
        settings.max_articles,
        "dry_run" if args.dry_run else settings.whatsapp_provider,
    )

    # 1. Resmi bilimsel kaynaklardan verileri çek
    raw_articles = []
    raw_articles.extend(fetch_pubmed_articles(settings))
    raw_articles.extend(fetch_sciencedirect_articles(settings))
    raw_articles.extend(fetch_europe_pmc_articles(settings))
    logger.info("Tüm kaynaklardan toplam %d ham makale çekildi.", len(raw_articles))

    # 2. Tekilleştir ve daha önce gönderilenleri ele
    seen_ids = load_seen_ids()
    candidates = deduplicate_articles(raw_articles, seen_ids)

    # 3. Kanıt puanı + Gemini AI ile en önemli çalışmaları seç ve Türkçe özetle
    curated = curate_and_summarize(candidates, settings)

    # 4. WhatsApp bültenini oluştur
    messages = format_whatsapp_messages(
        curated_articles=curated,
        recipient_name=settings.recipient_name,
        total_scanned=len(candidates),
    )

    if args.output_file:
        args.output_file.write_text("\n\n---\n\n".join(messages), encoding="utf-8")
        logger.info("Bülten dosyaya kaydedildi: %s", args.output_file)

    # 5. WhatsApp üzerinden gönder (veya dry-run önizlemesi göster)
    send_whatsapp_digest(
        messages,
        settings,
        dry_run=args.dry_run,
        curated_articles=curated,
    )

    # 6. Gerçek gönderim yapıldıysa gönderilen makaleleri kaydet (tekrar önleme)
    if not args.dry_run and settings.whatsapp_provider != "dry_run" and curated:
        save_seen_ids(seen_ids, [c.article for c in curated])
        logger.info("Gönderilen %d makale seen_articles.json dosyasına işlendi.", len(curated))

    logger.info("İşlem başarıyla tamamlandı.")
    return 0


def main() -> None:
    # Windows konsollarında Türkçe karakter ve emoji desteği için UTF-8
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args = parse_args()
    raise SystemExit(run_pipeline(args))


if __name__ == "__main__":
    main()
