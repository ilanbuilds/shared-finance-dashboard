import pytest
from dotenv import dotenv_values

from setup_sign_in import save

CLIENT_ID = "123.apps.googleusercontent.com"


def test_settings_are_saved_without_touching_the_others(tmp_path):
    path = tmp_path / ".env"
    path.write_text("DATA_KEY=keep\n")
    save([" A@Example.com ", ""], CLIENT_ID, "secret", path)
    first = dotenv_values(path)
    save(["a@example.com", "b@example.com"], CLIENT_ID, "new", path)
    second = dotenv_values(path)
    assert first["ALLOWED_EMAILS"] == "a@example.com"
    assert second["ALLOWED_EMAILS"] == "a@example.com,b@example.com"
    assert second["DATA_KEY"] == "keep"
    assert second["BETTER_AUTH_SECRET"] == first["BETTER_AUTH_SECRET"]
    assert path.stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize("emails, client_id, secret", [
    ([""], CLIENT_ID, "s"), (["name"], CLIENT_ID, "s"),
    (["a@example.com"], "wrong", "s"), (["a@example.com"], CLIENT_ID, " "),
])
def test_mistakes_change_nothing(tmp_path, emails, client_id, secret):
    path = tmp_path / ".env"
    path.write_text("DATA_KEY=keep\n")
    with pytest.raises(SystemExit):
        save(emails, client_id, secret, path)
    assert path.read_text() == "DATA_KEY=keep\n"


def test_a_secret_pasted_twice_is_saved_once(tmp_path):
    path = tmp_path / ".env"
    path.touch()
    save(["a@example.com"], CLIENT_ID, "made-up-secret" * 2, path)
    assert dotenv_values(path)["GOOGLE_CLIENT_SECRET"] == "made-up-secret"
