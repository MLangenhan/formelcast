from relay.state import TimingState, deep_merge


def test_dict_merge_recursive() -> None:
    target = {"Lines": {"1": {"Position": "1", "GapToLeader": ""}}}
    deep_merge(target, {"Lines": {"1": {"GapToLeader": "+1.2"}, "44": {"Position": "2"}}})
    assert target == {
        "Lines": {"1": {"Position": "1", "GapToLeader": "+1.2"}, "44": {"Position": "2"}}
    }


def test_index_keyed_dict_into_list() -> None:
    target = {"Sectors": [{"Value": "30.1"}, {"Value": "31.2"}, {"Value": ""}]}
    deep_merge(target, {"Sectors": {"0": {"Value": "29.9"}, "2": {"Value": "28.0"}}})
    assert target["Sectors"] == [{"Value": "29.9"}, {"Value": "31.2"}, {"Value": "28.0"}]


def test_index_beyond_list_extends() -> None:
    target = {"Stints": [{"Compound": "SOFT"}]}
    deep_merge(target, {"Stints": {"1": {"Compound": "HARD", "TotalLaps": 0}}})
    assert target["Stints"] == [{"Compound": "SOFT"}, {"Compound": "HARD", "TotalLaps": 0}]


def test_nested_segments() -> None:
    target = {"Sectors": [{"Segments": [{"Status": 0}, {"Status": 0}]}]}
    deep_merge(target, {"Sectors": {"0": {"Segments": {"1": {"Status": 2051}}}}})
    assert target["Sectors"][0]["Segments"] == [{"Status": 0}, {"Status": 2051}]


def test_list_replaces() -> None:
    target = {"Messages": [{"Message": "a"}, {"Message": "b"}]}
    deep_merge(target, {"Messages": [{"Message": "c"}]})
    assert target == {"Messages": [{"Message": "c"}]}


def test_scalar_replaces_and_none_target() -> None:
    assert deep_merge(None, {"a": 1}) == {"a": 1}
    assert deep_merge({"a": 1}, 5) == 5
    assert deep_merge({"a": {"b": 1}}, {"a": None}) == {"a": None}


def test_source_not_aliased() -> None:
    source = {"Messages": [{"Message": "x"}], "Nested": {"a": [1, 2]}}
    target = deep_merge({}, source)
    target["Messages"][0]["Message"] = "changed"
    target["Nested"]["a"].append(3)
    assert source == {"Messages": [{"Message": "x"}], "Nested": {"a": [1, 2]}}


def test_deleted_keys() -> None:
    target = {"Lines": {"1": {}, "2": {}}}
    deep_merge(target, {"Lines": {"_deleted": ["2"]}})
    assert target == {"Lines": {"1": {}}}


def test_index_dict_without_target_stays_dict() -> None:
    # The first diff for a missing array keeps index keys (consumers handle both forms).
    assert deep_merge(None, {"0": {"Compound": "SOFT"}}) == {"0": {"Compound": "SOFT"}}


def test_timing_state_apply() -> None:
    st = TimingState()
    st.apply("TrackStatus", {"Status": "1", "Message": "AllClear"})
    st.apply("TrackStatus", {"Status": "4", "Message": "SCDeployed"})
    st.apply("RaceControlMessages", {"Messages": []})
    st.apply("RaceControlMessages", {"Messages": {"0": {"Message": "GREEN"}}})
    snap = st.snapshot()
    assert snap["TrackStatus"] == {"Status": "4", "Message": "SCDeployed"}
    assert snap["RaceControlMessages"] == {"Messages": [{"Message": "GREEN"}]}
