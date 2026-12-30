"""Encrypts private values, and makes IDs that can be matched but not read.

The website must read what this file writes, so both are tested against
tests/shared_examples.json.
"""

import base64
import hashlib
import hmac
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

import settings

VERSION = "v1."


def _key(name):
    key = base64.b64decode(settings.get(name), validate=True)
    if len(key) != 32:
        raise RuntimeError(f"{name} must be 32 bytes.")
    return key


def encrypt(text, context, nonce=None):
    """Scramble text.

    context says where the value belongs, such as "transactions.amount:<id>".
    Decrypting requires the same context, so nobody can swap one row's amount
    into another without it being detected.
    """
    # A nonce is a random number used once, so that encrypting "500" twice
    # gives two different results. Only tests should supply one.
    nonce = nonce or os.urandom(12)
    sealed = AESGCM(_key("DATA_KEY")).encrypt(nonce, str(text).encode(), context.encode())
    return VERSION + base64.b64encode(nonce + sealed).decode()


def decrypt(token, context):
    if not token.startswith(VERSION):
        raise ValueError("This value was not encrypted by this app.")
    raw = base64.b64decode(token[len(VERSION):])
    try:
        return AESGCM(_key("DATA_KEY")).decrypt(raw[:12], raw[12:], context.encode()).decode()
    except InvalidTag:
        raise ValueError("Could not decrypt: wrong key, or the value was changed.") from None


def private_id(*parts):
    """Same parts and key give the same ID, but the parts can't be read back."""
    message = "\x1f".join(str(part) for part in parts).encode()
    return hmac.new(_key("INDEX_KEY"), message, hashlib.sha256).hexdigest()
