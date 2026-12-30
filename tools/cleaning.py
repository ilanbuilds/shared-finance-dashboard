"""Removes private details from bank descriptions.

These rules look for patterns, so they can miss something new. Check a few
descriptions whenever a new bank is added.
"""

import re


def sanitize_description(description, names):
    """Return the description in capitals with private details redacted."""

    text = str(description).upper()


    # 1. Redact partially masked account numbers
    # Example: ########1234
    text = re.sub(
        r"(?<![A-Z0-9])#{2,}\s*\d{4}(?!\d)",
        "[REDACTED ACCOUNT]",
        text
    )

    # 2. Redact masked account numbers using X or *
    # Examples: XXXX1234, ****1234
    text = re.sub(
        r"(?<![A-Z0-9])(?:X{2,}|\*{2,})[\s-]*\d{2,4}\b",
        "[REDACTED ACCOUNT]",
        text
    )

    # 3. Redact Amazon Prime order/account identifiers
    # Example: AMAZON PRIME*A1A1A1A
    text = re.sub(
        r"(AMAZON PRIME\*)[A-Z0-9]{7}\b",
        r"\1[REDACTED ID]",
        text
    )

    # 5. Redact 15-character alphanumeric transaction IDs
    text = re.sub(
        r"\b(?=[A-Z0-9]{15}\b)(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{15}\b",
        "[REDACTED TRANSACTION ID]",
        text
    )

    
    # Remove partially masked account/card numbers
    # Examples: XXXX1234, ****1234, ending in 1234
    text = re.sub(
        r"\b(?:X{2,}|\*{2,}|#{2,})[\s-]*\d{2,4}\b",
        "[REDACTED ACCOUNT]",
        text
    )

    text = re.sub(
        r"\b(?:ENDING IN|ACCT ENDING|ACCOUNT ENDING|CARD ENDING)\s*#?\s*\d{2,4}\b",
        "[REDACTED ACCOUNT]",
        text
    )


    # 2. Remove labeled transaction/reference identifiers
    text = re.sub(
        r"\b(?:TRANSACTION(?:\s+ID)?|REFERENCE(?:\s+NUMBER)?|REF|TRACE(?:\s+NUMBER)?|CONFIRMATION(?:\s+NUMBER)?|AUTH(?:ORIZATION)?(?:\s+CODE)?)\s*[:#-]?\s*[A-Z0-9-]{5,}\b",
        "[REDACTED ID]",
        text
    )

    # 3. Remove account and card numbers
    text = re.sub(
        r"\b(ACCOUNT|ACCT|CARD|CARD NUMBER|ACCOUNT NUMBER)\s*[:#-]?\s*[A-Z0-9-]+",
        r"\1 [REDACTED]",
        text
    )

    # 4. Remove other long numeric identifiers
    text = re.sub(
    r"\b(?:ACCOUNT|ACCT|CARD)\s*[:#-]?\s*\d{4}\b",
    "[REDACTED ACCOUNT]",
    text
)
    # This catches numbers such as the six-digit Amazon identifier.
    text = re.sub(r"\b\d{6,}\b", "[REDACTED]", text)

    # 5. Remove email addresses
    text = re.sub(
        r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",
        "[REDACTED EMAIL]",
        text
    )

    # 6. Remove everything after "ZELLE PAYMENT TO/FROM", since that is where
    # the other person's name appears. No list of names is needed.
    text = re.sub(
        r"(ZELLE PAYMENT (?:TO|FROM))\s.*",
        r"\1 [REDACTED NAME]",
        text
    )

    # 7. Remove personal names you identify locally
    # The (?<![A-Z]) and (?![A-Z]) parts match whole names only,
    # so "ANN" does not alter "ANNUAL"
    for name in names:
        if name.strip():
            text = re.sub(
                r"(?<![A-Z])" + re.escape(name.upper()) + r"(?![A-Z])",
                "[REDACTED NAME]",
                text,
                flags=re.IGNORECASE
            )

    return text.strip()


def merchant_text(description):
    """Reduce a description to the part that stays the same each time.

    "SHIELD *AUTO 800-555-0100 US 11/24" and "SHIELD *AUTO 800-555-0100 US 12/24"
    both become "SHIELD AUTO US", so a category fix can cover both.

    This runs on the original description so that different Zelle payees stay
    different. Never save or print the result: it can contain names. Save
    crypto.private_id(...) of it instead.
    """
    words = re.sub(r"[^A-Z0-9' -]", " ", str(description).upper()).split()
    # Words with two or more digits are dates, phone numbers or reference IDs.
    # Words with one digit can be names, such as 7-CORNERS.
    kept = [word for word in words if sum(c.isdigit() for c in word) < 2]
    return " ".join(kept)
