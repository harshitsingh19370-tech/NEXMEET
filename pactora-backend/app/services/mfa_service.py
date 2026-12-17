"""
RFC 6238 TOTP MFA & One-Time Recovery Code Service for Super Admin accounts.
Uses Python standard library (hmac, hashlib, base64, secrets) — zero external dependencies.
"""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from typing import List, Tuple
from urllib.parse import quote


def generate_totp_secret(length_bytes: int = 20) -> str:
    raw = secrets.token_bytes(length_bytes)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def build_otpauth_uri(account_label: str, secret: str, issuer: str = "NEXMEET") -> str:
    label = quote(f"{issuer}:{account_label}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def _totp_at(secret: str, counter: int, digits: int = 6) -> str:
    padded = secret.strip().upper() + "=" * ((8 - len(secret.strip()) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10 ** digits)).zfill(digits)


def verify_totp_code(secret: str, code: str, window: int = 1) -> bool:
    if not secret or not code:
        return False
    cleaned = code.strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6:
        return False
    now_counter = int(time.time() // 30)
    for offset in range(-window, window + 1):
        expected = _totp_at(secret, now_counter + offset)
        if hmac.compare_digest(expected, cleaned):
            return True
    return False


def hash_recovery_code(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode("utf-8")).hexdigest()


def generate_recovery_codes(count: int = 6) -> Tuple[List[str], List[str]]:
    plaintext = [f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}" for _ in range(count)]
    hashes = [hash_recovery_code(c) for c in plaintext]
    return plaintext, hashes


def consume_recovery_code(stored_hashes: List[str], candidate: str) -> Tuple[bool, List[str]]:
    if not candidate or not stored_hashes:
        return False, stored_hashes
    cand_hash = hash_recovery_code(candidate)
    for idx, h in enumerate(stored_hashes):
        if hmac.compare_digest(h, cand_hash):
            remaining = stored_hashes[:idx] + stored_hashes[idx + 1 :]
            return True, remaining
    return False, stored_hashes
