import base64
import json
from pathlib import Path

import pytest

import crypto

EXAMPLES = json.loads((Path(__file__).parent / "shared_examples.json").read_text())


@pytest.mark.parametrize("example", EXAMPLES["encryption"])
def test_shared_encryption_examples(example):
    nonce = base64.b64decode(example["nonce"])
    assert crypto.encrypt(example["text"], example["context"], nonce) == example["encrypted"]
    assert crypto.decrypt(example["encrypted"], example["context"]) == example["text"]


@pytest.mark.parametrize("example", EXAMPLES["ids"])
def test_shared_id_examples(example):
    assert crypto.private_id(*example["parts"]) == example["id"]


def test_same_text_encrypts_differently_each_time():
    assert crypto.encrypt("500", "a") != crypto.encrypt("500", "a")


def test_value_cannot_be_moved_to_another_row():
    with pytest.raises(ValueError, match="Could not decrypt"):
        crypto.decrypt(crypto.encrypt("500", "row 1"), "row 2")


def test_wrong_key_fails_clearly(monkeypatch):
    token = crypto.encrypt("500", "a")
    monkeypatch.setenv("DATA_KEY", base64.b64encode(b"x" * 32).decode())
    with pytest.raises(ValueError, match="wrong key"):
        crypto.decrypt(token, "a")
