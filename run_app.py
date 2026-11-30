"""Dyt. Aydan Bilgin Web Uygulaması Başlatıcı."""

from __future__ import annotations

import os

import uvicorn


def main() -> None:
    host = os.getenv("APP_HOST", "127.0.0.1")
    port = int(os.getenv("APP_PORT", "8000"))
    print(f"\n🩺 Dyt. Aydan Bilgin Literatür Takip Uygulaması başlatılıyor: http://{host}:{port}\n")
    uvicorn.run("src.web.app:app", host=host, port=port, reload=False)


if __name__ == "__main__":
    main()
