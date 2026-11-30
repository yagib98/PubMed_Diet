"""Web uygulaması REST API ve SQLite depolama testleri."""

from __future__ import annotations

from fastapi.testclient import TestClient

from src.models import Article
from src.storage import ArticleStore
from src.web.app import create_app


def _make_client(tmp_path):
    store = ArticleStore(db_path=tmp_path / "test_digest.db")
    app = create_app(store=store)
    return TestClient(app), store


def test_index_and_health(tmp_path):
    client, _ = _make_client(tmp_path)
    assert client.get("/api/health").json() == {"status": "ok"}
    html = client.get("/")
    assert html.status_code == 200
    assert "Dyt. Aydan Bilgin" in html.text
    assert client.get("/manifest.json").status_code == 200
    assert client.get("/sw.js").status_code == 200


def test_articles_bookmark_note_and_digest_preview(tmp_path):
    client, store = _make_client(tmp_path)
    store.upsert_articles(
        [
            Article(
                source="PubMed",
                title="Mediterranean Diet and PCOS Insulin Sensitivity: A Meta-Analysis",
                abstract="Across 12 RCTs, Mediterranean diet significantly reduced HOMA-IR in PCOS.",
                journal="Clinical Nutrition",
                published_date="2026-11-29",
                url="https://pubmed.ncbi.nlm.nih.gov/999001/",
                pmid="999001",
                publication_types=["Meta-Analysis"],
                topic_tags=["Kadın Sağlığı & Hormonal Beslenme"],
                evidence_score=9.5,
            )
        ]
    )

    res = client.get("/api/articles?category=Kad%C4%B1n%20Sa%C4%9Fl%C4%B1%C4%9F%C4%B1%20%26%20Hormon")
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == 1
    art_id = data["articles"][0]["id"]

    # Bookmark ekle
    bm = client.post(f"/api/articles/{art_id}/bookmark", json={"bookmarked": True})
    assert bm.status_code == 200
    assert bm.json()["article"]["is_bookmarked"] is True

    # Not ekle
    note = client.post(
        f"/api/articles/{art_id}/note",
        json={"note": "PCOS danışanlarında 12 haftalık protokol için referans."},
    )
    assert note.status_code == 200
    assert "12 haftalık" in note.json()["article"]["user_note"]

    # Favori filtresi ve istatistik
    favs = client.get("/api/articles?bookmarked_only=true").json()
    assert favs["count"] == 1
    stats = client.get("/api/stats").json()
    assert stats["total_articles"] == 1
    assert stats["bookmarked_count"] == 1

    # WhatsApp bülten önizleme
    digest = client.get("/api/digest-preview?limit=3").json()
    assert digest["article_count"] == 1
    assert "Dyt. Aydan Bilgin" in digest["messages"][0]
