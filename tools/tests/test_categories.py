import json
from pathlib import Path

import pytest

from categories import CATEGORIES, MERCHANT_CATEGORIES, categorize, classify

EXAMPLES = json.loads((Path(__file__).parent / "shared_examples.json").read_text())


@pytest.mark.parametrize("description, category", [
    ("ONLINE TRANSFER TO  SAV ...1", "Savings Contributions"),  # two spaces
    ("ONLINE TRANSFER FROM SAV ...1", "Savings Withdrawals"),
    ("WAREHOUSE GAS #1", "Gas"),
    ("WAREHOUSE #1", "Shopping"),
    ("UBER EATS", "Take Out"),
    ("GAP #1", "Shopping"),
    ("SINGAPORE TOURS", "Uncategorized"),  # contains "GAP"
    ("SOMETHING NEW", "Uncategorized"),
])
def test_categorize(description, category):
    assert categorize(description) == category


@pytest.mark.parametrize("example", EXAMPLES["classify"])
def test_shared_classify_examples(example):
    category = example["category"]
    assert CATEGORIES[category] == example["categoryKind"]
    assert classify(category, example["cents"], example["accountKind"]) == example["expected"]


def test_payment_arriving_on_a_card_is_recognized():
    assert categorize("PAYMENT THANK YOU - WEB") == "Credit Card Payments"


def test_every_rule_uses_a_known_category():
    assert set(MERCHANT_CATEGORIES.values()) <= set(CATEGORIES)
