import pytest

from relay.timeparse import parse_duration


@pytest.mark.parametrize(
    ("text", "secs"),
    [
        ("35m", 2100),
        ("1h05m", 3900),
        ("90s", 90),
        ("300", 300),
        ("1:05:00", 3900),
        ("12:30", 750),
        ("1m30s", 90),
        ("1.5m", 90),
    ],
)
def test_parse(text: str, secs: float) -> None:
    assert parse_duration(text) == secs


@pytest.mark.parametrize("text", ["", "abc", "5x", "m5"])
def test_invalid(text: str) -> None:
    with pytest.raises(ValueError):
        parse_duration(text)
