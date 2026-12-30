"""Decides what each transaction was for, and whether it counts as spending."""

# Every category, and how it is counted:
#   income, expense or transfer: always counted that way
#   by_sign: money in is income, money out is an expense
CATEGORIES = {
    "Income": "income",
    "Tax Refunds": "by_sign",
    "Check Deposits": "by_sign",
    "Groceries": "by_sign",
    "Restaurants": "by_sign",
    "Take Out": "by_sign",
    "Shopping": "by_sign",
    "Subscriptions": "by_sign",
    "Apple Services": "by_sign",
    "Health & Fitness": "by_sign",
    "Travel": "by_sign",
    "Transportation": "by_sign",
    "Gas": "by_sign",
    "Insurance": "by_sign",
    "Education": "by_sign",
    "Student Loans": "by_sign",
    "Taxes": "by_sign",
    "Cash Withdrawals": "by_sign",
    "Credit Card Payments": "by_sign",
    "Transfers": "by_sign",
    "Account Verification": "by_sign",
    "Uncategorized": "by_sign",
    # Only chosen by hand on the site, no rule picks these
    "Rent & Housing": "by_sign",
    "Utilities": "by_sign",
    "Medical": "by_sign",
    "Other": "by_sign",
    "Between Our Accounts": "transfer",
    "Investments": "transfer",
    "Savings Contributions": "transfer",
    "Savings Withdrawals": "transfer",
}

# Text to look for, and the category it means. The first match wins, so
# specific rules must come before general ones ("WAREHOUSE GAS" before
# "WAREHOUSE"). These are examples: add the merchants you use.
MERCHANT_CATEGORIES = {
    # Groceries
    "GREENLEAF MARKET": "Groceries",
    "CORNER PANTRY": "Groceries",

    # Eating out
    "LANTERN BISTRO": "Restaurants",
    "NOODLE EXPRESS": "Take Out",
    "TACO CART": "Take Out",
    "UBER EATS": "Take Out",

    # Getting around
    "WAREHOUSE GAS": "Gas",
    "SUMMIT FUEL": "Gas",
    "UBER": "Transportation",
    "LYFT": "Transportation",
    "BLUEBIRD AIR": "Travel",

    # Shopping
    "WAREHOUSE": "Shopping",
    "AMAZON": "Shopping",
    "TARGET": "Shopping",
    # The space after GAP matters: without it, "SINGAPORE" would match
    "GAP ": "Shopping",

    # Regular bills
    "NETFLIX": "Subscriptions",
    "SPOTIFY": "Subscriptions",
    "SHIELD AUTO INSURANCE": "Insurance",
    "FOUNDRY GYM": "Health & Fitness",
    "STUDENT LOAN": "Student Loans",
    "CITY POWER": "Utilities",

    # Income and taxes
    "PAYROLL": "Income",
    "DIRECT DEP": "Income",
    "TAX REF": "Tax Refunds",

    # Money moving between accounts
    "ONLINE TRANSFER TO SAV": "Savings Contributions",
    "ONLINE TRANSFER FROM SAV": "Savings Withdrawals",
    "NORTHSTAR INVEST": "Investments",
    "ZELLE": "Transfers",
    "VENMO": "Transfers",
    "E-PAYMENT": "Credit Card Payments",
    # The card's side of the same payment
    "PAYMENT THANK YOU": "Credit Card Payments",
    "AUTOPAY PAYMENT": "Credit Card Payments",

    "ATM": "Cash Withdrawals",
    "WITHDRAWAL": "Cash Withdrawals",
}


def categorize(description):
    """Return the category for a redacted description."""
    # Collapse repeated spaces: some banks write "TO  SAV"
    text = " ".join(str(description).upper().split())
    for keyword, category in MERCHANT_CATEGORIES.items():
        if keyword in text:
            return category
    return "Uncategorized"


def classify(category, cents, account_kind="checking"):
    """Return income, expense, transfer or other."""
    kind = CATEGORIES[category]
    # A payment arriving on a card pays off spending. It isn't income.
    if account_kind == "credit card" and category == "Credit Card Payments" and cents > 0:
        return "transfer"
    if kind != "by_sign":
        return kind
    if cents < 0:
        return "expense"
    return "income" if cents > 0 else "other"
