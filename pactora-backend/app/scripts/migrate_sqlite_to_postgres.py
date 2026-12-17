"""
Safe SQLite -> PostgreSQL Data Migration & Row-Count Verification Script.

Usage:
  python -m app.scripts.migrate_sqlite_to_postgres \
    --source-url sqlite+aiosqlite:///./pactora_local.db \
    --target-url postgresql+asyncpg://user:pass@host:5432/nexmeet
"""
import argparse
import asyncio
import sys

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.models import *  # noqa: F401,F403


async def migrate(source_url: str, target_url: str) -> dict[str, tuple[int, int]]:
    src_engine = create_async_engine(source_url)
    tgt_engine = create_async_engine(target_url, pool_pre_ping=True)

    async with tgt_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    src_session_maker = async_sessionmaker(src_engine, expire_on_commit=False)
    tgt_session_maker = async_sessionmaker(tgt_engine, expire_on_commit=False)

    # Sort tables by foreign key dependencies
    table_to_mapper = {m.local_table.name: m for m in Base.registry.mappers}
    ordered_tables = [t.name for t in Base.metadata.sorted_tables if t.name in table_to_mapper]

    report: dict[str, tuple[int, int]] = {}
    async with src_session_maker() as src_db, tgt_session_maker() as tgt_db:
        tgt_db.info["_skip_mongo_sync"] = True
        for tname in ordered_tables:
            mapper = table_to_mapper[tname]
            cls = mapper.class_
            rows = (await src_db.execute(select(cls))).scalars().all()
            for row in rows:
                data = {col.key: getattr(row, col.key) for col in mapper.columns}
                await tgt_db.merge(cls(**data))
            await tgt_db.commit()

            tgt_count = len((await tgt_db.execute(select(cls))).scalars().all())
            report[tname] = (len(rows), tgt_count)

    await src_engine.dispose()
    await tgt_engine.dispose()
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Migrate NEXMEET data from SQLite to PostgreSQL")
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--target-url", required=True)
    args = parser.parse_args()

    report = asyncio.run(migrate(args.source_url, args.target_url))
    mismatches = []
    for table, (src_cnt, tgt_cnt) in report.items():
        print(f"{table}: source={src_cnt} target={tgt_cnt}")
        if src_cnt != tgt_cnt:
            mismatches.append(table)
    if mismatches:
        print(f"Row-count mismatch in tables: {mismatches}", file=sys.stderr)
        return 1
    print("Migration and row-count verification completed cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
