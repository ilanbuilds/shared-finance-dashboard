import pytest

from cleaning import merchant_text, sanitize_description

NAMES = ["Jane Doe", "Ann"]


@pytest.mark.parametrize("raw, private", [
    ("Zelle payment to Sam Example REF99abc1234", "SAM"),
    ("Zelle payment from Sam Example 12345678901", "SAM"),
    ("Apple Cash bank xfer Jane Doe WEB ID: 123456789", "JANE"),
    ("Transfer to ####1234", "1234"),
    ("Card ending in 9876", "9876"),
    ("Receipt someone@example.com", "SOMEONE"),
])
def test_private_details_are_removed(raw, private):
    cleaned = sanitize_description(raw, NAMES)
    assert private not in cleaned
    assert "[REDACTED" in cleaned


def test_names_only_match_whole_words():
    assert sanitize_description("ANNUAL FEE", NAMES) == "ANNUAL FEE"
    assert sanitize_description("ANN SMITH", NAMES) == "[REDACTED NAME] SMITH"


def test_same_merchant_on_different_days_matches():
    first = merchant_text("SHIELD  *AUTO 800-555-0100 US 11/24")
    assert first == merchant_text("SHIELD *AUTO 800-555-0100 US        12/24")
    assert merchant_text("7-CORNERS SPRINGFIELD US 11/24") == "7-CORNERS SPRINGFIELD US"


def test_different_payees_stay_different():
    assert merchant_text("Zelle payment to Sam") != merchant_text("Zelle payment to Pat")
