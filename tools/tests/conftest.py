"""Test settings. These keys are public examples and protect nothing real."""

import base64
import os

# Set before any test imports settings.py, so the real .env values are not used
os.environ["DATA_KEY"] = base64.b64encode(bytes(range(32))).decode()
os.environ["INDEX_KEY"] = base64.b64encode(bytes(range(32, 64))).decode()
os.environ["PERSONAL_NAMES"] = "Jane Doe,Ann"
os.environ["DATABASE_URL"] = "postgresql:///finance_dashboard_test"
