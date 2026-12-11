"""Fast smoke test for Hanzi Diary static parity, stroke data, and Flask routes."""
import gzip
import json
import pathlib
import re
import sys
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent


def check_static_parity() -> None:
    assert (ROOT / "index.html").read_bytes() == (ROOT / "templates/index.html").read_bytes(), "index.html != templates/index.html"
    assert (ROOT / "sw.js").read_bytes() == (ROOT / "static/sw.js").read_bytes(), "sw.js != static/sw.js"
    assert (ROOT / "manifest.json").read_bytes() == (ROOT / "static/manifest.json").read_bytes(), "manifest.json != static/manifest.json"

    os_js = (ROOT / "static/js/offline-store.js").read_text(encoding="utf-8")
    m = re.search(r"DATA_VERSION\s*=\s*['\"]([^'\"]+)['\"]", os_js)
    assert m, "DATA_VERSION missing in offline-store.js"
    data_ver = m.group(1)
    core = json.loads((ROOT / "data/offline_core.json").read_text(encoding="utf-8"))
    assert core.get("version") == data_ver, f"offline_core.json version {core.get('version')} != DATA_VERSION {data_ver}"

    with gzip.open(ROOT / "data/hanzi_tw.json.gz", "rt", encoding="utf-8") as f:
        tw = json.load(f)
    assert len(tw) >= 4800, f"hanzi_tw too small: {len(tw)}"
    assert len(tw["時"]["strokes"]) == 10 and tw["時"].get("radStrokes") == [0, 1, 2, 3], "時 MOE data mismatch"
    assert len(tw["為"]["strokes"]) == 9 and tw["為"].get("radStrokes") == [5, 6, 7, 8], "為 MOE data mismatch"
    print(f"PASS static checks (DATA_VERSION={data_ver}, hanzi_tw={len(tw)})")


def check_flask_routes() -> None:
    sys.path.insert(0, str(ROOT))
    try:
        import app as app_mod  # noqa: PLC0415
    except ImportError:
        print("SKIP Flask route checks (Flask not installed locally; run inside container)")
        return

    client = app_mod.app.test_client()
    assert client.get("/health").status_code == 200
    assert client.get("/").status_code == 200

    r_tw = client.get(f"/hanzi-tw/{urllib.parse.quote('時')}.json")
    assert r_tw.status_code == 200
    d_tw = r_tw.get_json()
    assert len(d_tw["strokes"]) == 10 and d_tw.get("radStrokes") == [0, 1, 2, 3]

    r_g = client.get(f"/api.php?action=search_grammar&q={urllib.parse.quote('把')}")
    assert r_g.status_code == 200 and r_g.get_json().get("success") is True

    r_rev = client.get("/api.php?action=get_lesson_review&lesson_id=19")
    assert r_rev.status_code == 200 and r_rev.get_json().get("success") is True

    r_v = client.get("/api.php?action=get_vocab_by_ids&ids=6052")
    assert r_v.status_code == 200 and len(r_v.get_json().get("data", [])) == 1

    # Security: private files and traversal must be blocked
    assert client.get("/data/user_history.json").status_code == 404
    assert client.get("/dict/user_history.json").status_code == 404
    assert client.get("/hanzi-tw/..%2Fapp.py").status_code == 404
    assert client.get("/audio/../../app.py").status_code in (400, 404)
    print("PASS Flask route & security checks")


if __name__ == "__main__":
    check_static_parity()
    check_flask_routes()
