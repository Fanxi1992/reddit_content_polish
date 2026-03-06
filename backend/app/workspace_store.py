import sqlite3
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class DuplicateRecordError(Exception):
    pass


class MissingResourceError(Exception):
    pass


class NonEmptyCategoryError(Exception):
    pass


@dataclass(frozen=True)
class WorkspaceCategory:
    id: str
    name: str
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class WorkspacePrompt:
    id: str
    category_id: str
    title: str
    description: str
    content: str
    created_at: str
    updated_at: str


class WorkspaceStore:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _initialize(self) -> None:
        with self.connection() as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS prompt_categories (
                    id TEXT PRIMARY KEY,
                    employee_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(employee_id, name)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS prompts (
                    id TEXT PRIMARY KEY,
                    employee_id TEXT NOT NULL,
                    category_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(category_id) REFERENCES prompt_categories(id) ON DELETE RESTRICT
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_categories_employee ON prompt_categories(employee_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_prompts_employee ON prompts(employee_id)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_prompts_category ON prompts(category_id)"
            )

    def get_workspace(self, employee_id: str) -> tuple[list[WorkspaceCategory], list[WorkspacePrompt]]:
        with self.connection() as conn:
            category_rows = conn.execute(
                """
                SELECT id, name, created_at, updated_at
                FROM prompt_categories
                WHERE employee_id = ?
                ORDER BY name COLLATE NOCASE ASC
                """,
                (employee_id,),
            ).fetchall()

            prompt_rows = conn.execute(
                """
                SELECT id, category_id, title, description, content, created_at, updated_at
                FROM prompts
                WHERE employee_id = ?
                ORDER BY updated_at DESC
                """,
                (employee_id,),
            ).fetchall()

        categories = [
            WorkspaceCategory(
                id=row["id"],
                name=row["name"],
                created_at=row["created_at"],
                updated_at=row["updated_at"],
            )
            for row in category_rows
        ]
        prompts = [
            WorkspacePrompt(
                id=row["id"],
                category_id=row["category_id"],
                title=row["title"],
                description=row["description"],
                content=row["content"],
                created_at=row["created_at"],
                updated_at=row["updated_at"],
            )
            for row in prompt_rows
        ]
        return categories, prompts

    def create_category(self, employee_id: str, name: str) -> WorkspaceCategory:
        timestamp = utc_now()
        category_id = str(uuid.uuid4())
        try:
            with self.connection() as conn:
                conn.execute(
                    """
                    INSERT INTO prompt_categories (id, employee_id, name, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (category_id, employee_id, name, timestamp, timestamp),
                )
        except sqlite3.IntegrityError as error:
            raise DuplicateRecordError from error

        return WorkspaceCategory(
            id=category_id,
            name=name,
            created_at=timestamp,
            updated_at=timestamp,
        )

    def update_category(self, employee_id: str, category_id: str, name: str) -> WorkspaceCategory:
        timestamp = utc_now()
        try:
            with self.connection() as conn:
                cursor = conn.execute(
                    """
                    UPDATE prompt_categories
                    SET name = ?, updated_at = ?
                    WHERE id = ? AND employee_id = ?
                    """,
                    (name, timestamp, category_id, employee_id),
                )
                if cursor.rowcount == 0:
                    raise MissingResourceError

                row = conn.execute(
                    """
                    SELECT id, name, created_at, updated_at
                    FROM prompt_categories
                    WHERE id = ? AND employee_id = ?
                    """,
                    (category_id, employee_id),
                ).fetchone()
        except sqlite3.IntegrityError as error:
            raise DuplicateRecordError from error

        if row is None:
            raise MissingResourceError

        return WorkspaceCategory(
            id=row["id"],
            name=row["name"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def delete_category(self, employee_id: str, category_id: str) -> None:
        with self.connection() as conn:
            category = conn.execute(
                """
                SELECT id
                FROM prompt_categories
                WHERE id = ? AND employee_id = ?
                """,
                (category_id, employee_id),
            ).fetchone()
            if category is None:
                raise MissingResourceError

            prompts_count = conn.execute(
                """
                SELECT COUNT(1) AS count
                FROM prompts
                WHERE category_id = ? AND employee_id = ?
                """,
                (category_id, employee_id),
            ).fetchone()
            if prompts_count is not None and prompts_count["count"] > 0:
                raise NonEmptyCategoryError

            conn.execute(
                """
                DELETE FROM prompt_categories
                WHERE id = ? AND employee_id = ?
                """,
                (category_id, employee_id),
            )

    def create_prompt(
        self,
        employee_id: str,
        category_id: str,
        title: str,
        description: str,
        content: str,
    ) -> WorkspacePrompt:
        timestamp = utc_now()
        prompt_id = str(uuid.uuid4())

        with self.connection() as conn:
            category = conn.execute(
                """
                SELECT id
                FROM prompt_categories
                WHERE id = ? AND employee_id = ?
                """,
                (category_id, employee_id),
            ).fetchone()
            if category is None:
                raise MissingResourceError

            conn.execute(
                """
                INSERT INTO prompts (
                    id,
                    employee_id,
                    category_id,
                    title,
                    description,
                    content,
                    created_at,
                    updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    prompt_id,
                    employee_id,
                    category_id,
                    title,
                    description,
                    content,
                    timestamp,
                    timestamp,
                ),
            )

        return WorkspacePrompt(
            id=prompt_id,
            category_id=category_id,
            title=title,
            description=description,
            content=content,
            created_at=timestamp,
            updated_at=timestamp,
        )

    def update_prompt(
        self,
        employee_id: str,
        prompt_id: str,
        category_id: str,
        title: str,
        description: str,
        content: str,
    ) -> WorkspacePrompt:
        timestamp = utc_now()

        with self.connection() as conn:
            category = conn.execute(
                """
                SELECT id
                FROM prompt_categories
                WHERE id = ? AND employee_id = ?
                """,
                (category_id, employee_id),
            ).fetchone()
            if category is None:
                raise MissingResourceError

            cursor = conn.execute(
                """
                UPDATE prompts
                SET category_id = ?, title = ?, description = ?, content = ?, updated_at = ?
                WHERE id = ? AND employee_id = ?
                """,
                (
                    category_id,
                    title,
                    description,
                    content,
                    timestamp,
                    prompt_id,
                    employee_id,
                ),
            )
            if cursor.rowcount == 0:
                raise MissingResourceError

            row = conn.execute(
                """
                SELECT id, category_id, title, description, content, created_at, updated_at
                FROM prompts
                WHERE id = ? AND employee_id = ?
                """,
                (prompt_id, employee_id),
            ).fetchone()

        if row is None:
            raise MissingResourceError

        return WorkspacePrompt(
            id=row["id"],
            category_id=row["category_id"],
            title=row["title"],
            description=row["description"],
            content=row["content"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def delete_prompt(self, employee_id: str, prompt_id: str) -> None:
        with self.connection() as conn:
            cursor = conn.execute(
                """
                DELETE FROM prompts
                WHERE id = ? AND employee_id = ?
                """,
                (prompt_id, employee_id),
            )
            if cursor.rowcount == 0:
                raise MissingResourceError
