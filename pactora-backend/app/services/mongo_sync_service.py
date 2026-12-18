"""
Permanent MongoDB Atlas Persistence & Real-Time Sync Service.
- Idempotent upserts & deletes mirrored after SQLAlchemy commits.
- Exponential backoff retries + dead-letter logging (_mongo_sync_dead_letter).
- Reconciliation routine to detect & repair inconsistencies across all collections.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import os
import time
from typing import Any, Dict, List, Optional, Tuple
import uuid

import certifi
from pymongo import DeleteOne, MongoClient, ReplaceOne
from sqlalchemy import event, inspect, select
from sqlalchemy.orm import Session

from app.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)

_client: Optional[MongoClient] = None
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="mongo-sync")
_listeners_registered = False
DEAD_LETTER_COLLECTION = "_mongo_sync_dead_letter"
_BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOCAL_DLQ_PATH = (
    os.path.join(__import__("tempfile").gettempdir(), "nexmeet_mongo_sync_dlq.jsonl")
    if os.environ.get("VERCEL")
    else os.path.join(_BACKEND_ROOT, "logs", "mongo_sync_dlq.jsonl")
)


def is_mongo_configured() -> bool:
    return bool((settings.MONGODB_URI or "").strip())


def get_mongo_db():
    global _client
    uri = (settings.MONGODB_URI or "").strip()
    if not uri:
        return None
    if _client is None:
        try:
            _client = MongoClient(
                uri,
                tlsCAFile=certifi.where(),
                serverSelectionTimeoutMS=2500,
                connectTimeoutMS=2500,
                socketTimeoutMS=5000,
            )
        except Exception as exc:
            logger.warning(f"[mongo_sync] MongoClient init failed: {exc}")
            return None
    db_name = (settings.MONGODB_DB_NAME or "nexmeet").strip() or "nexmeet"
    return _client[db_name]


def _serialize_value(val: Any) -> Any:
    if isinstance(val, uuid.UUID):
        return str(val)
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, dict):
        return {str(k): _serialize_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_serialize_value(v) for v in val]
    return val


def serialize_sqlalchemy_obj(obj: Any) -> Tuple[str, str, Dict[str, Any]]:
    mapper = inspect(type(obj))
    table_name = mapper.local_table.name
    doc: Dict[str, Any] = {}
    for col in mapper.columns:
        doc[col.key] = _serialize_value(getattr(obj, col.key, None))
    pk_cols = [c.key for c in mapper.primary_key]
    pk_val = "_".join(str(doc.get(k, "")) for k in pk_cols)
    doc["_id"] = pk_val
    doc["_synced_at"] = datetime.utcnow().isoformat()
    return table_name, pk_val, doc


def _record_local_dead_letter(
    op_type: str,
    collection: str,
    pk: str,
    error: str,
) -> None:
    try:
        os.makedirs(os.path.dirname(LOCAL_DLQ_PATH), exist_ok=True)
        entry = {
            "op_type": op_type,
            "collection": collection,
            "doc_id": pk,
            "error": error[:500],
            "failed_at": datetime.utcnow().isoformat(),
            "resolved": False,
        }
        with open(LOCAL_DLQ_PATH, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")
    except Exception as local_exc:
        logger.error(f"[mongo_sync] Local DLQ write failed: {local_exc}")


def get_local_dead_letter_count() -> int:
    if not os.path.exists(LOCAL_DLQ_PATH):
        return 0
    try:
        with open(LOCAL_DLQ_PATH, "r", encoding="utf-8") as fh:
            return sum(1 for line in fh if line.strip())
    except Exception:
        return 0


def _record_dead_letter(
    db: Any,
    op_type: str,
    collection: str,
    pk: str,
    error: str,
) -> None:
    try:
        db[DEAD_LETTER_COLLECTION].insert_one({
            "op_type": op_type,
            "collection": collection,
            "doc_id": pk,
            "error": error[:500],
            "failed_at": datetime.utcnow().isoformat(),
            "resolved": False,
        })
    except Exception as dlq_exc:
        logger.error(f"[mongo_sync] Mongo DLQ write failed; persisting locally: {dlq_exc}")
        _record_local_dead_letter(op_type, collection, pk, error)


def _flush_ops_to_mongo(
    upserts: List[Tuple[str, str, Dict[str, Any]]],
    deletes: List[Tuple[str, str]],
) -> None:
    db = get_mongo_db()
    if db is None:
        return

    # Deduplicate within the batch: latest op wins so stale events never overwrite newer deletes/updates
    latest_upserts: Dict[Tuple[str, str], Dict[str, Any]] = {}
    deleted_keys: set[Tuple[str, str]] = set()
    for col, pk, doc in upserts:
        latest_upserts[(col, pk)] = doc
        deleted_keys.discard((col, pk))
    for col, pk in deletes:
        latest_upserts.pop((col, pk), None)
        deleted_keys.add((col, pk))

    by_col_upsert: Dict[str, List[ReplaceOne]] = {}
    for (col, pk), doc in latest_upserts.items():
        by_col_upsert.setdefault(col, []).append(ReplaceOne({"_id": pk}, doc, upsert=True))

    by_col_del: Dict[str, List[DeleteOne]] = {}
    for col, pk in deleted_keys:
        by_col_del.setdefault(col, []).append(DeleteOne({"_id": pk}))

    for col, ops in by_col_upsert.items():
        if not ops:
            continue
        last_err = ""
        for attempt, delay in enumerate((0.0, 0.5, 1.5, 3.5)):
            if delay > 0:
                time.sleep(delay)
            try:
                db[col].bulk_write(ops, ordered=False)
                last_err = ""
                break
            except Exception as exc:
                last_err = str(exc)
        if last_err:
            logger.error(f"[mongo_sync] Upsert failed after retries on {col}: {last_err}")
            for (c, pk), _ in latest_upserts.items():
                if c == col:
                    _record_dead_letter(db, "upsert", col, pk, last_err)

    for col, ops in by_col_del.items():
        if not ops:
            continue
        last_err = ""
        for attempt, delay in enumerate((0.0, 0.5, 1.5, 3.5)):
            if delay > 0:
                time.sleep(delay)
            try:
                db[col].bulk_write(ops, ordered=False)
                last_err = ""
                break
            except Exception as exc:
                last_err = str(exc)
        if last_err:
            logger.error(f"[mongo_sync] Delete failed after retries on {col}: {last_err}")
            for c, pk in deleted_keys:
                if c == col:
                    _record_dead_letter(db, "delete", col, pk, last_err)


def register_mongo_sync_listeners() -> None:
    global _listeners_registered
    if _listeners_registered:
        return
    _listeners_registered = True

    @event.listens_for(Session, "after_flush")
    def _collect_mongo_ops(session: Session, flush_context) -> None:
        if not is_mongo_configured() or session.info.get("_skip_mongo_sync"):
            return
        upserts = session.info.setdefault("_mongo_upserts", [])
        deletes = session.info.setdefault("_mongo_deletes", [])

        for obj in list(session.new) + list(session.dirty):
            if obj in session.deleted:
                continue
            try:
                upserts.append(serialize_sqlalchemy_obj(obj))
            except Exception:
                pass

        for obj in list(session.deleted):
            try:
                col, pk, _ = serialize_sqlalchemy_obj(obj)
                deletes.append((col, pk))
            except Exception:
                pass

    @event.listens_for(Session, "after_commit")
    def _dispatch_mongo_ops(session: Session) -> None:
        upserts = session.info.pop("_mongo_upserts", [])
        deletes = session.info.pop("_mongo_deletes", [])
        if (upserts or deletes) and is_mongo_configured():
            _executor.submit(_flush_ops_to_mongo, upserts, deletes)

    @event.listens_for(Session, "after_rollback")
    def _clear_mongo_ops(session: Session) -> None:
        session.info.pop("_mongo_upserts", None)
        session.info.pop("_mongo_deletes", None)


async def sync_all_tables_to_mongo() -> Dict[str, int]:
    """Full idempotent sync of all SQLAlchemy tables into MongoDB Atlas."""
    if not is_mongo_configured():
        return {}
    from app.database import AsyncSessionLocal, Base

    db_mongo = get_mongo_db()
    if db_mongo is None:
        return {}

    counts: Dict[str, int] = {}
    async with AsyncSessionLocal() as session:
        for mapper in Base.registry.mappers:
            model_cls = mapper.class_
            table_name = mapper.local_table.name
            rows = (await session.execute(select(model_cls))).scalars().all()
            ops = []
            for row in rows:
                _, pk, doc = serialize_sqlalchemy_obj(row)
                ops.append(ReplaceOne({"_id": pk}, doc, upsert=True))
            if ops:
                db_mongo[table_name].bulk_write(ops, ordered=False)
            counts[table_name] = len(ops)
    return counts


async def reconcile_with_mongo() -> Dict[str, Any]:
    """
    Reconcile SQLAlchemy (source of truth) with MongoDB Atlas:
    - Upsert missing/stale docs in MongoDB
    - Remove orphaned docs in MongoDB that were deleted from SQLAlchemy
    """
    if not is_mongo_configured():
        return {"configured": False}
    from app.database import AsyncSessionLocal, Base

    db_mongo = get_mongo_db()
    if db_mongo is None:
        return {"configured": False}

    report: Dict[str, Dict[str, int]] = {}
    async with AsyncSessionLocal() as session:
        for mapper in Base.registry.mappers:
            model_cls = mapper.class_
            table_name = mapper.local_table.name
            rows = (await session.execute(select(model_cls))).scalars().all()
            sql_pks = set()
            upserts = []
            for row in rows:
                _, pk, doc = serialize_sqlalchemy_obj(row)
                sql_pks.add(pk)
                upserts.append(ReplaceOne({"_id": pk}, doc, upsert=True))

            if upserts:
                db_mongo[table_name].bulk_write(upserts, ordered=False)

            mongo_ids = {d["_id"] for d in db_mongo[table_name].find({}, {"_id": 1})}
            orphans = list(mongo_ids - sql_pks)
            if orphans:
                db_mongo[table_name].delete_many({"_id": {"$in": orphans}})

            report[table_name] = {
                "sql_count": len(sql_pks),
                "orphans_removed": len(orphans),
            }

    dlq_count = db_mongo[DEAD_LETTER_COLLECTION].count_documents({"resolved": False})
    local_dlq_cleared = get_local_dead_letter_count()
    if local_dlq_cleared > 0 and os.path.exists(LOCAL_DLQ_PATH):
        try:
            os.remove(LOCAL_DLQ_PATH)
        except Exception:
            pass
    return {
        "configured": True,
        "tables": report,
        "unresolved_dead_letters": dlq_count,
        "local_dlq_reconciled": local_dlq_cleared,
    }


def ping_mongo() -> bool:
    db = get_mongo_db()
    if db is None:
        return False
    try:
        db.client.admin.command("ping")
        return True
    except Exception:
        return False
