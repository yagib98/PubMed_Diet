"""SQLite yerel veritabanı: makaleler, Türkçe AI özetler, favoriler ve klinik notlar."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from src.config import DATA_DIR
from src.models import Article, CuratedArticle

DEFAULT_DB_PATH = DATA_DIR / "diet_digest.db"


class ArticleStore:
    """Makale, özet, favori ve tarama geçmişini saklayan SQLite katmanı."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS articles (
                    id TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    title TEXT NOT NULL,
                    abstract TEXT NOT NULL DEFAULT '',
                    journal TEXT NOT NULL DEFAULT '',
                    published_date TEXT NOT NULL DEFAULT '',
                    url TEXT NOT NULL DEFAULT '',
                    doi TEXT NOT NULL DEFAULT '',
                    pmid TEXT NOT NULL DEFAULT '',
                    authors_json TEXT NOT NULL DEFAULT '[]',
                    publication_types_json TEXT NOT NULL DEFAULT '[]',
                    topic_tags_json TEXT NOT NULL DEFAULT '[]',
                    evidence_score REAL NOT NULL DEFAULT 0.0,
                    title_tr TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT '',
                    evidence_level TEXT NOT NULL DEFAULT '',
                    key_finding TEXT NOT NULL DEFAULT '',
                    clinical_takeaway TEXT NOT NULL DEFAULT '',
                    importance_score INTEGER NOT NULL DEFAULT 0,
                    is_ai_summarized INTEGER NOT NULL DEFAULT 0,
                    is_bookmarked INTEGER NOT NULL DEFAULT 0,
                    user_note TEXT NOT NULL DEFAULT '',
                    population TEXT NOT NULL DEFAULT '',
                    intervention TEXT NOT NULL DEFAULT '',
                    limitations TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    prompt_version TEXT NOT NULL DEFAULT 'v1.0',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS scan_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scanned_at TEXT NOT NULL,
                    days_back INTEGER NOT NULL,
                    total_fetched INTEGER NOT NULL,
                    new_added INTEGER NOT NULL,
                    ai_summarized INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_articles_date
                    ON articles(published_date DESC, evidence_score DESC);
                CREATE INDEX IF NOT EXISTS idx_articles_bookmarked
                    ON articles(is_bookmarked);
                """
            )
            # Mevcut veritabanları için güvenli şema göçü (migration)
            existing_cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(articles)").fetchall()
            }
            migrations = [
                ("population", "TEXT NOT NULL DEFAULT ''"),
                ("intervention", "TEXT NOT NULL DEFAULT ''"),
                ("limitations", "TEXT NOT NULL DEFAULT ''"),
                ("tags_json", "TEXT NOT NULL DEFAULT '[]'"),
                ("prompt_version", "TEXT NOT NULL DEFAULT 'v1.0'"),
                ("client_relevance_score", "INTEGER NOT NULL DEFAULT 7"),
                ("flashcard_q", "TEXT NOT NULL DEFAULT ''"),
                ("flashcard_a", "TEXT NOT NULL DEFAULT ''"),
            ]
            for col_name, col_def in migrations:
                if col_name not in existing_cols:
                    conn.execute(f"ALTER TABLE articles ADD COLUMN {col_name} {col_def}")

    @staticmethod
    def _infer_category(article: Article) -> str:
        if article.topic_tags:
            tag = article.topic_tags[0]
            if "Kilo" in tag or "Metabolik" in tag:
                return "Metabolik Sağlık & Obezite"
            if "Bağırsak" in tag or "Mikrobiyota" in tag:
                return "Bağırsak & Mikrobiyota"
            if "Kadın" in tag or "Hormonal" in tag:
                return "Kadın Sağlığı & Hormon"
            if "Sporcu" in tag or "Takviye" in tag:
                return "Sporcu Beslenmesi & Takviye"
            if "Klinik Beslenme" in tag:
                return "Klinik Beslenme"

        combined = f"{article.title} {article.abstract}".lower()
        if any(k in combined for k in ("pcos", "pregnancy", "gestational", "menopause", "women", "hashimoto")):
            return "Kadın Sağlığı & Hormon"
        if any(k in combined for k in ("microbiota", "microbiome", "probiotic", "prebiotic", "fodmap", "ibs", "gut")):
            return "Bağırsak & Mikrobiyota"
        if any(k in combined for k in ("sport", "athlete", "creatine", "ergogenic", "muscle", "protein intake")):
            return "Sporcu Beslenmesi & Takviye"
        if any(k in combined for k in ("obesity", "weight loss", "diabetes", "insulin", "glp-1", "metabolic")):
            return "Metabolik Sağlık & Obezite"
        return "Klinik Beslenme"

    @staticmethod
    def _infer_evidence_level(article: Article) -> str:
        pts = " ".join(article.publication_types).lower()
        title = article.title.lower()
        if "guideline" in pts or "guideline" in title:
            return "Klinik Kılavuz"
        if "cochrane" in article.journal.lower():
            return "Cochrane Derlemesi"
        if "meta-analysis" in pts or "meta-analysis" in title:
            return "Meta-Analiz"
        if "systematic review" in pts or "systematic review" in title:
            return "Sistematik Derleme"
        if "randomized" in pts or "randomized" in title or "randomised" in title:
            return "Randomize Kontrollü Çalışma (RCT)"
        return "Hakemli Klinik Çalışma"

    def upsert_articles(self, articles: list[Article]) -> int:
        """Yeni makaleleri kaydeder, mevcut olanların eksik metadata'sını günceller."""
        now = datetime.now(timezone.utc).isoformat()
        new_count = 0
        with self._connect() as conn:
            for art in articles:
                cid = art.canonical_id
                existing = conn.execute(
                    "SELECT id, abstract, is_ai_summarized FROM articles WHERE id = ?",
                    (cid,),
                ).fetchone()

                category = self._infer_category(art)
                evidence_level = self._infer_evidence_level(art)

                if existing is None:
                    new_count += 1
                    conn.execute(
                        """
                        INSERT INTO articles (
                            id, source, title, abstract, journal, published_date, url,
                            doi, pmid, authors_json, publication_types_json, topic_tags_json,
                            evidence_score, title_tr, category, evidence_level,
                            key_finding, clinical_takeaway, importance_score,
                            is_ai_summarized, is_bookmarked, user_note, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '', ?, ?)
                        """,
                        (
                            cid,
                            art.source,
                            art.title,
                            art.abstract,
                            art.journal,
                            art.published_date,
                            art.url,
                            art.doi,
                            art.pmid,
                            json.dumps(art.authors, ensure_ascii=False),
                            json.dumps(art.publication_types, ensure_ascii=False),
                            json.dumps(art.topic_tags, ensure_ascii=False),
                            art.evidence_score,
                            "",
                            category,
                            evidence_level,
                            "",
                            "",
                            min(10, max(5, int(round(art.evidence_score)))),
                            now,
                            now,
                        ),
                    )
                else:
                    # Daha uzun özet veya yüksek puan varsa güncelle (AI özetini ezme)
                    if len(art.abstract) > len(existing["abstract"] or ""):
                        conn.execute(
                            """
                            UPDATE articles
                            SET abstract = ?, evidence_score = ?, updated_at = ?
                            WHERE id = ?
                            """,
                            (art.abstract, art.evidence_score, now, cid),
                        )
        return new_count

    def save_curated_summaries(self, curated: list[CuratedArticle], mark_ai: bool = True) -> int:
        """Gemini tarafından üretilen Türkçe özetleri veritabanına yazar."""
        now = datetime.now(timezone.utc).isoformat()
        count = 0
        with self._connect() as conn:
            for item in curated:
                if mark_ai and not item.is_ai:
                    continue
                cid = item.article.canonical_id
                cur = conn.execute(
                    """
                    UPDATE articles
                    SET title_tr = ?,
                        category = ?,
                        evidence_level = ?,
                        key_finding = ?,
                        clinical_takeaway = ?,
                        importance_score = ?,
                        is_ai_summarized = ?,
                        population = ?,
                        intervention = ?,
                        limitations = ?,
                        tags_json = ?,
                        prompt_version = ?,
                        client_relevance_score = ?,
                        flashcard_q = ?,
                        flashcard_a = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        item.title_tr,
                        item.category,
                        item.evidence_level,
                        item.key_finding,
                        item.clinical_takeaway,
                        item.importance_score,
                        1 if mark_ai else 0,
                        item.population,
                        item.intervention,
                        item.limitations,
                        json.dumps(item.tags, ensure_ascii=False),
                        item.prompt_version,
                        item.client_relevance_score,
                        item.flashcard_q,
                        item.flashcard_a,
                        now,
                        cid,
                    ),
                )
                if cur.rowcount:
                    count += 1
        return count

    def log_scan(self, days_back: int, total_fetched: int, new_added: int, ai_summarized: int) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO scan_logs (scanned_at, days_back, total_fetched, new_added, ai_summarized)
                VALUES (?, ?, ?, ?, ?)
                """,
                (now, days_back, total_fetched, new_added, ai_summarized),
            )

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "source": row["source"],
            "title": row["title"],
            "abstract": row["abstract"],
            "journal": row["journal"],
            "published_date": row["published_date"],
            "url": row["url"],
            "doi": row["doi"],
            "pmid": row["pmid"],
            "authors": json.loads(row["authors_json"] or "[]"),
            "publication_types": json.loads(row["publication_types_json"] or "[]"),
            "topic_tags": json.loads(row["topic_tags_json"] or "[]"),
            "evidence_score": row["evidence_score"],
            "title_tr": row["title_tr"],
            "category": row["category"],
            "evidence_level": row["evidence_level"],
            "key_finding": row["key_finding"],
            "clinical_takeaway": row["clinical_takeaway"],
            "importance_score": row["importance_score"],
            "is_ai_summarized": bool(row["is_ai_summarized"]),
            "is_bookmarked": bool(row["is_bookmarked"]),
            "user_note": row["user_note"],
            "population": row["population"] if "population" in row.keys() else "",
            "intervention": row["intervention"] if "intervention" in row.keys() else "",
            "limitations": row["limitations"] if "limitations" in row.keys() else "",
            "tags": json.loads(row["tags_json"] or "[]") if "tags_json" in row.keys() else [],
            "prompt_version": row["prompt_version"] if "prompt_version" in row.keys() else "v1.0",
            "client_relevance_score": row["client_relevance_score"] if "client_relevance_score" in row.keys() else 7,
            "flashcard_q": row["flashcard_q"] if "flashcard_q" in row.keys() else "",
            "flashcard_a": row["flashcard_a"] if "flashcard_a" in row.keys() else "",
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def list_articles(
        self,
        category: str = "",
        evidence_level: str = "",
        source: str = "",
        query: str = "",
        bookmarked_only: bool = False,
        ai_only: bool = False,
        sort_by: str = "newest",
        limit: int = 80,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []

        if category and category != "Tümü":
            clauses.append("category = ?")
            params.append(category)
        if evidence_level and evidence_level != "Tümü":
            clauses.append("evidence_level LIKE ?")
            params.append(f"%{evidence_level}%")
        if source and source != "Tümü":
            clauses.append("source = ?")
            params.append(source)
        if bookmarked_only:
            clauses.append("is_bookmarked = 1")
        if ai_only:
            clauses.append("is_ai_summarized = 1")
        if query.strip():
            q = f"%{query.strip()}%"
            clauses.append(
                "(title LIKE ? OR title_tr LIKE ? OR abstract LIKE ? OR journal LIKE ? "
                "OR key_finding LIKE ? OR clinical_takeaway LIKE ? OR user_note LIKE ?)"
            )
            params.extend([q] * 7)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        if sort_by == "evidence":
            order_sql = "ORDER BY is_ai_summarized DESC, importance_score DESC, evidence_score DESC, published_date DESC"
        else:
            # Varsayılan: En güncel yayın tarihi önce (aynı tarihte klinik önem ve kanıt puanı yüksek olan üstte)
            order_sql = "ORDER BY published_date DESC, is_ai_summarized DESC, importance_score DESC, evidence_score DESC"

        sql = f"""
            SELECT * FROM articles
            {where_sql}
            {order_sql}
            LIMIT ?
        """
        params.append(limit)

        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [self._row_to_dict(r) for r in rows]

    def get_article(self, article_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM articles WHERE id = ?", (article_id,)).fetchone()
        return self._row_to_dict(row) if row else None

    def list_untranslated(self, limit: int = 20) -> list[dict[str, Any]]:
        """Henüz Türkçe yapay zeka özeti çıkarılmamış en yüksek kanıtlı makaleleri döndürür."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM articles
                WHERE is_ai_summarized = 0 AND length(trim(abstract)) >= 80
                ORDER BY evidence_score DESC, published_date DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [self._row_to_dict(r) for r in rows]

    def get_summarized_lookup_keys(self) -> dict[str, str]:
        """Halihazırda AI özeti üretilmiş tüm makalelerin DOI/PMID/ID anahtarlarını döndürür (çift API çağrısı engeli)."""
        keys: dict[str, str] = {}
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, doi, pmid FROM articles WHERE is_ai_summarized = 1"
            ).fetchall()
        for r in rows:
            if r["id"]:
                keys[r["id"]] = "ai"
            if r["doi"]:
                keys[f"doi:{r['doi'].lower().strip()}"] = "ai"
            if r["pmid"]:
                keys[f"pmid:{r['pmid'].strip()}"] = "ai"
        return keys

    def set_bookmark(self, article_id: str, bookmarked: bool) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE articles SET is_bookmarked = ?, updated_at = ? WHERE id = ?",
                (1 if bookmarked else 0, now, article_id),
            )
        return self.get_article(article_id)

    def set_note(self, article_id: str, note: str) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE articles SET user_note = ?, updated_at = ? WHERE id = ?",
                (note.strip(), now, article_id),
            )
        return self.get_article(article_id)

    def get_stats(self) -> dict[str, Any]:
        with self._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM articles").fetchone()[0]
            ai_count = conn.execute(
                "SELECT COUNT(*) FROM articles WHERE is_ai_summarized = 1"
            ).fetchone()[0]
            bookmarked = conn.execute(
                "SELECT COUNT(*) FROM articles WHERE is_bookmarked = 1"
            ).fetchone()[0]
            by_source = {
                r["source"]: r["cnt"]
                for r in conn.execute(
                    "SELECT source, COUNT(*) AS cnt FROM articles GROUP BY source"
                ).fetchall()
            }
            by_category = {
                r["category"]: r["cnt"]
                for r in conn.execute(
                    "SELECT category, COUNT(*) AS cnt FROM articles GROUP BY category"
                ).fetchall()
            }
            last_scan_row = conn.execute(
                "SELECT * FROM scan_logs ORDER BY id DESC LIMIT 1"
            ).fetchone()

        return {
            "total_articles": total,
            "ai_summarized_count": ai_count,
            "bookmarked_count": bookmarked,
            "by_source": by_source,
            "by_category": by_category,
            "last_scan": dict(last_scan_row) if last_scan_row else None,
        }
