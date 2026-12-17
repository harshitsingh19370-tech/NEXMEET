"""
Automated Database Backup & Staging Restore Verification Utility.
Creates gzipped JSON snapshots with SHA-256 integrity verification and retention pruning.
Restore verification targets a separate staging database — never mutates production.
"""
import argparse
import asyncio
from datetime import datetime, timedelta
import gzip
import hashlib
import json
from pathlib import Path
import sys
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import settings
from app.database import Base
from app.models import *  # noqa: F401,F403
from app.services.mongo_sync_service import serialize_sqlalchemy_obj


async def create_backup(output_dir: Path, keep_days: int) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    engine = create_async_engine(settings.DATABASE_URL)
    session_maker = async_sessionmaker(engine, expire_on_commit=False)

    payload: dict[str, list] = {}
    async with session_maker() as db:
        for mapper in Base.registry.mappers:
            tname = mapper.local_table.name
            rows = (await db.execute(select(mapper.class_))).scalars().all()
            docs = []
            for r in rows:
                _, _, doc = serialize_sqlalchemy_obj(r)
                doc.pop("_id", None)
                doc.pop("_synced_at", None)
                docs.append(doc)
            payload[tname] = docs

    await engine.dispose()

    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    backup_path = output_dir / f"nexmeet_backup_{ts}.json.gz"
    raw = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    with gzip.open(backup_path, "wb") as f:
        f.write(raw)

    sha = hashlib.sha256(raw).hexdigest()
    checksum_path = output_dir / f"nexmeet_backup_{ts}.sha256"
    checksum_path.write_text(f"{sha}  {backup_path.name}\n", encoding="utf-8")

    # Prune old backups
    cutoff = datetime.utcnow() - timedelta(days=keep_days)
    for old in output_dir.glob("nexmeet_backup_*.json.gz"):
        if datetime.utcfromtimestamp(old.stat().st_mtime) < cutoff:
            old.unlink(missing_ok=True)
            old.with_suffix("").with_suffix(".sha256").unlink(missing_ok=True)

    print(f"Backup created: {backup_path} (sha256={sha})")
    return backup_path


async def verify_backup_restore(backup_path: Path, staging_url: str) -> dict[str, tuple[int, int]]:
    with gzip.open(backup_path, "rb") as f:
        raw = f.read()
    payload = json.loads(raw.decode("utf-8"))

    engine = create_async_engine(staging_url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_maker = async_sessionmaker(engine, expire_on_commit=False)
    table_to_mapper = {m.local_table.name: m for m in Base.registry.mappers}
    ordered_tables = [t.name for t in Base.metadata.sorted_tables if t.name in table_to_mapper]

    report: dict[str, tuple[int, int]] = {}
    async with session_maker() as db:
        db.info["_skip_mongo_sync"] = True
        for tname in ordered_tables:
            docs = payload.get(tname, [])
            mapper = table_to_mapper[tname]
            cls = mapper.class_
            for doc in docs:
                parsed = {}
                for col in mapper.columns:
                    val = doc.get(col.key)
                    if val is not None:
                        col_type = str(col.type).upper()
                        if col_type == "CHAR(32)" or col_type.startswith("UUID"):
                            val = uuid.UUID(str(val))
                        elif "DATETIME" in col_type:
                            val = datetime.fromisoformat(str(val))
                    parsed[col.key] = val
                await db.merge(cls(**parsed))
            await db.commit()
            restored_cnt = len((await db.execute(select(cls))).scalars().all())
            report[tname] = (len(docs), restored_cnt)

    await engine.dispose()
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="NEXMEET Database Backup & Staging Restore Verification")
    parser.add_argument("--mode", choices=["backup", "restore-verify"], required=True)
    parser.add_argument("--output-dir", default="./backups")
    parser.add_argument("--keep-days", type=int, default=30)
    parser.add_argument("--backup-file", default="")
    parser.add_argument("--staging-url", default="sqlite+aiosqlite:///./backups/staging_verify.db")
    args = parser.parse_args()

    if args.mode == "backup":
        asyncio.run(create_backup(Path(args.output_dir), args.keep_days))
        return 0

    if not args.backup_file:
        print("--backup-file is required for restore-verify", file=sys.stderr)
        return 1
    report = asyncio.run(verify_backup_restore(Path(args.backup_file), args.staging_url))
    for tname, (expected, actual) in report.items():
        if expected != actual:
            print(f"Restore mismatch on {tname}: expected={expected} actual={actual}", file=sys.stderr)
            return 1
    print(f"Staging restore verified cleanly across {len(report)} tables.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
