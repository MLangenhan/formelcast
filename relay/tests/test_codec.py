import base64
import zlib

import pytest

from relay.codec import compress_z, decompress_z, normalize


def test_roundtrip() -> None:
    obj = {"Entries": [{"Utc": "2024-01-01T00:00:00Z", "Cars": {"1": {"Channels": {"0": 11000}}}}]}
    assert decompress_z(compress_z(obj)) == obj


def test_raw_deflate_with_bom_and_quotes() -> None:
    comp = zlib.compressobj(wbits=-zlib.MAX_WBITS)
    raw = comp.compress('﻿{"Position": []}'.encode()) + comp.flush()
    payload = '"' + base64.b64encode(raw).decode() + '"'
    assert decompress_z(payload) == {"Position": []}


def test_normalize_renames_z_topics() -> None:
    topic, data = normalize("CarData.z", compress_z({"Entries": []}))
    assert topic == "CarData"
    assert data == {"Entries": []}
    assert normalize("TimingData", {"a": 1}) == ("TimingData", {"a": 1})


def test_invalid_payload_raises() -> None:
    with pytest.raises(Exception):  # noqa: B017
        decompress_z("not base64 !!")
