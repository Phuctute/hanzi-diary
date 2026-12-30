import os
import re
import json
import unicodedata
import hashlib
import time
import asyncio
import urllib.request
import urllib.parse
import urllib.error
import sqlite3
import subprocess
import gzip
import mimetypes
import threading
from collections import OrderedDict
try:
    import fcntl
except ImportError:
    fcntl = None
try:
    import edge_tts
except ImportError:
    edge_tts = None
try:
    import pypinyin as _pypinyin
    from pypinyin import Style as _PYStyle
    def _gen_pinyin(zh_text):
        return " ".join(_pypinyin.lazy_pinyin(zh_text, style=_PYStyle.TONE))
except ImportError:
    _pypinyin = None
    def _gen_pinyin(zh_text):
        return ""
mimetypes.add_type('image/webp', '.webp')
mimetypes.add_type('font/woff2', '.woff2')
mimetypes.add_type('font/woff', '.woff')
from datetime import datetime, timedelta
from flask import Flask, request, jsonify, render_template, send_from_directory, send_file, Response, redirect, make_response

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 604800

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
TTS_CACHE_DIR = os.path.join(DATA_DIR, "tts_cache")
os.makedirs(TTS_CACHE_DIR, exist_ok=True)

# Helper to load JSON
def load_json(filename, default=None):
    path = os.path.join(DATA_DIR, filename)
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"Error loading {filename}: {e}")
        return default

def save_json_atomic(filepath, data):
    if not filepath:
        return False
    d = os.path.dirname(filepath)
    if d:
        os.makedirs(d, exist_ok=True)
    tmp_path = f"{filepath}.tmp.{os.getpid()}_{threading.get_ident()}_{int(time.time()*1000)}"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp_path, filepath)
        return True
    except Exception as e:
        print(f"save_json_atomic failed for {filepath}: {e}")
        if os.path.exists(tmp_path):
            try: os.remove(tmp_path)
            except OSError: pass
        return False

def save_bytes_atomic(filepath, content_bytes):
    if not filepath:
        return False
    d = os.path.dirname(filepath)
    if d:
        os.makedirs(d, exist_ok=True)
    tmp_path = f"{filepath}.tmp.{os.getpid()}_{threading.get_ident()}_{int(time.time()*1000)}"
    try:
        with open(tmp_path, "wb") as f:
            f.write(content_bytes)
        os.replace(tmp_path, filepath)
        return True
    except Exception as e:
        print(f"save_bytes_atomic failed for {filepath}: {e}")
        if os.path.exists(tmp_path):
            try: os.remove(tmp_path)
            except OSError: pass
        return False

# Load datasets into memory on startup
print("Loading datasets into memory...")
CURRICULUMS = load_json("curriculums.json", [])
BOOKS = load_json("books.json", [])
LESSONS = load_json("lessons.json", [])
LESSON_VOCAB = load_json("lesson_vocab.json", {})
LESSON_CONTENTS = load_json("lesson_contents.json", {})
GRAMMAR = load_json("grammar.json", [])
GRAMMAR_TAGS = load_json("grammar_tags.json", {})
GRAMMAR_BY_ID = {g.get("grammar_id"): g for g in GRAMMAR}
RADICALS = load_json("radicals.json", [])
MEASURE_WORDS = load_json("measure_words.json", {"groups": [], "words": []})
DICT_TAGS = load_json("dict_tags.json", [])
TAG_VOCAB = load_json("tag_vocab.json", {})
SHADOWING_TOPICS = load_json("shadowing_topics.json", [])
SHADOWING_VIDEOS = load_json("shadowing_videos.json", [])
CN_VI_DICT = load_json("cn_vi.json", {})
HANVIET_DICT = load_json("hanviet.json", {})
TRANS_CACHE_DIR = os.path.join(DATA_DIR, "trans_cache")
os.makedirs(TRANS_CACHE_DIR, exist_ok=True)
TRANSLATE_MEM_CACHE = {}
_BUMP_COOLDOWN = {}
print(f"Loaded: {len(CURRICULUMS)} curriculums, {len(BOOKS)} books, {len(LESSONS)} lessons, {len(GRAMMAR)} grammar points, {len(RADICALS)} radicals, {len(CN_VI_DICT)} cn_vi words.")

# Build search index for vocabulary
ALL_VOCAB = []
for lid, vlist in LESSON_VOCAB.items():
    if isinstance(vlist, list):
        for w in vlist:
            if isinstance(w, dict) and "hanzi" in w:
                ALL_VOCAB.append(w)
print(f"Total vocabulary indexed: {len(ALL_VOCAB)} words.")
CHAR_META = load_json("char_meta.json", {})
_EXAMS_RAW = load_json("exams.json", {})
_KNOWN_EXAM_IDS = {
    str(ex.get("id"))
    for ex in (_EXAMS_RAW.get("data", []) if isinstance(_EXAMS_RAW, dict) else [])
    if isinstance(ex, dict) and ex.get("id") is not None
}
del _EXAMS_RAW
ALL_VOCAB_BY_ID = {}
ALL_VOCAB_BY_VID = {}
ALL_VOCAB_BY_DID = {}
for w in ALL_VOCAB:
    vid = str(w.get("vocab_id") or w.get("id") or "")
    if vid:
        ALL_VOCAB_BY_VID.setdefault(vid, w)
        ALL_VOCAB_BY_ID.setdefault(vid, w)
    did = str(w.get("dict_id") or "")
    if did:
        ALL_VOCAB_BY_DID.setdefault(did, w)
for w in ALL_VOCAB:
    did = str(w.get("dict_id") or "")
    if did:
        ALL_VOCAB_BY_ID.setdefault(did, w)
print(f"Loaded {len(CHAR_META)} char metadata, {len(ALL_VOCAB_BY_ID)} indexed by ID, {len(_KNOWN_EXAM_IDS)} known exams.")

# OpenCC character mapping for Traditional <-> Simplified
TS_MAP = {}
ts_path = os.path.join(DATA_DIR, "TSCharacters.txt")
if os.path.exists(ts_path):
    with open(ts_path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split("	")
            if len(parts) >= 2:
                TS_MAP[parts[0]] = parts[1].split(" ")[0]

ST_MAP = {}
st_path = os.path.join(DATA_DIR, "STCharacters.txt")
if os.path.exists(st_path):
    with open(st_path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split("	")
            if len(parts) >= 2:
                ST_MAP[parts[0]] = parts[1].split(" ")[0]

_od_s2tw = None
_od_tw2s = None
_libopencc = None
_py_opencc_s2tw = None
_py_opencc_tw2s = None
try:
    import opencc as _py_opencc_mod
    _py_opencc_s2tw = _py_opencc_mod.OpenCC("s2tw.json")
    _py_opencc_tw2s = _py_opencc_mod.OpenCC("tw2s.json")
    print("OpenCC Python package initialized (s2tw/tw2s)")
except Exception:
    _py_opencc_s2tw = None
    _py_opencc_tw2s = None

if not (_py_opencc_s2tw and _py_opencc_tw2s):
    for _libname in ["libopencc.so.1.1", "/usr/lib/x86_64-linux-gnu/libopencc.so.1.1", "libopencc.so.2", "libopencc.so"]:
        try:
            import ctypes
            _cand = ctypes.cdll.LoadLibrary(_libname)
            _cand.opencc_open.argtypes = [ctypes.c_char_p]
            _cand.opencc_open.restype = ctypes.c_void_p
            _cand.opencc_convert_utf8.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t]
            _cand.opencc_convert_utf8.restype = ctypes.c_void_p
            _cand.opencc_convert_utf8_free.argtypes = [ctypes.c_void_p]
            _cand.opencc_convert_utf8_free.restype = None
            _cand.opencc_close.argtypes = [ctypes.c_void_p]
            _cand.opencc_close.restype = ctypes.c_int
            _s2tw = _cand.opencc_open(b"s2tw.json")
            _tw2s = _cand.opencc_open(b"tw2s.json")
            if _s2tw and _tw2s:
                _libopencc = _cand
                _od_s2tw = _s2tw
                _od_tw2s = _tw2s
                print(f"OpenCC library initialized via {_libname}")
                break
        except Exception:
            continue

_OPENCC_LOCK = threading.Lock()

def to_simplified(s):
    if not s: return ""
    if _py_opencc_tw2s:
        try:
            with _OPENCC_LOCK:
                return _py_opencc_tw2s.convert(s)
        except Exception:
            pass
    if _libopencc and _od_tw2s:
        try:
            import ctypes
            b = s.encode("utf-8")
            with _OPENCC_LOCK:
                p = _libopencc.opencc_convert_utf8(_od_tw2s, b, len(b))
                r = ctypes.cast(p, ctypes.c_char_p).value.decode("utf-8")
                _libopencc.opencc_convert_utf8_free(p)
            return r
        except Exception:
            pass
    return "".join(TS_MAP.get(c, c) for c in s)

def to_traditional(s):
    if not s: return ""
    if _py_opencc_s2tw:
        try:
            with _OPENCC_LOCK:
                return _py_opencc_s2tw.convert(s)
        except Exception:
            pass
    if _libopencc and _od_s2tw:
        try:
            import ctypes
            b = s.encode("utf-8")
            with _OPENCC_LOCK:
                p = _libopencc.opencc_convert_utf8(_od_s2tw, b, len(b))
                r = ctypes.cast(p, ctypes.c_char_p).value.decode("utf-8")
                _libopencc.opencc_convert_utf8_free(p)
            return r
        except Exception:
            pass
    return "".join(ST_MAP.get(c, c) for c in s)

# Normalize ALL_VOCAB entries to ensure Traditional Chinese hanzi + Simplified variant
for w in ALL_VOCAB:
    raw_hz = (w.get("hanzi") or "").strip()
    if "/" in raw_hz:
        parts = [p.strip() for p in raw_hz.split("/") if p.strip()]
        trad_parts = [to_traditional(p) or p for p in parts]
        if len(set(trad_parts)) == len(parts):
            w["hanzi"] = "/".join(trad_parts)
        else:
            w["hanzi"] = raw_hz
        simp_parts = [to_simplified(p) or p for p in parts]
        simp = "/".join(simp_parts)
        if simp and simp != w["hanzi"]:
            w["hanzi_simplified"] = simp
        else:
            w["hanzi_simplified"] = None
    else:
        trad = to_traditional(raw_hz)
        if trad:
            w["hanzi"] = trad
        simp = to_simplified(trad or raw_hz)
        if simp and simp != (trad or raw_hz):
            w["hanzi_simplified"] = simp
        else:
            w["hanzi_simplified"] = None

VN_DIACRITICS_RE = re.compile(r'[ăâđêôơưàảãạằẳẵặầẩẫậèẻẽẹềểễệìỉĩịòỏõọồổỗộờởỡợùủũụừửữựỳỷỹỵ]', re.IGNORECASE)

def norm_hz(s):
    return (s or "").replace("臺", "台")

def remove_pinyin_tones(p):
    if not p: return ""
    p = p.lower().replace("ü", "v").replace("u:", "v")
    p = re.sub(r"[1-5]", "", p)
    p = unicodedata.normalize("NFD", p)
    p = "".join(c for c in p if unicodedata.category(c) != "Mn")
    return p.replace(" ", "").replace("-", "").replace("'", "")

def clean_pinyin_search(p):
    return remove_pinyin_tones(p)

def remove_vn_tones(s):
    if not s: return ""
    s = s.lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("đ", "d")

def _clean_core_vi(s):
    s = re.sub(r'\(.*?\)', '', s)
    s = re.sub(r'\[.*?\]', '', s)
    return s.strip().lower()

def _build_dict_index_item(did, vocab_id, hz, py, defn, tocfl_band=None, part_of_speech="Từ vựng", examples=None):
    simp = to_simplified(hz)
    first_vi = defn.split(";")[0].strip() if defn else ""
    first_c = hz[0] if hz else ""
    cm = CHAR_META.get(first_c, {})
    hz_vars = [v.strip().lower() for v in hz.split("/") if v.strip()]
    core_meanings = [_clean_core_vi(m) for m in re.split(r'[;,/]', defn) if _clean_core_vi(m)]
    first_core = core_meanings[0] if core_meanings else _clean_core_vi(defn)
    hz_l = hz.lower()
    simp_l = (simp or hz).lower()
    ex_list = examples or []
    return {
        "dict_id": did,
        "vocab_id": vocab_id,
        "hanzi": hz,
        "hanzi_simplified": simp if simp != hz else None,
        "hz_l": hz_l,
        "simp_l": simp_l,
        "norm_hz_l": norm_hz(hz_l),
        "norm_base": hz_l.split("/")[0].strip(),
        "hz_len": len(hz_l),
        "variants": hz_vars,
        "simp_variants": [to_simplified(v).lower() for v in hz_vars],
        "norm_variants": [norm_hz(v).lower() for v in hz_vars],
        "pinyin": py,
        "py_l": py.lower(),
        "pinyin_clean": clean_pinyin_search(py),
        "pinyin_syllables": [clean_pinyin_search(s) for s in re.split(r'[\s\-]+', py) if s],
        "definition": defn,
        "defn_l": defn.lower(),
        "first_meaning_vi": first_vi,
        "first_meaning_vi_clean": remove_vn_tones(first_vi).lower(),
        "core_meanings": core_meanings,
        "core_meanings_clean": [remove_vn_tones(m) for m in core_meanings],
        "first_core": first_core,
        "first_core_clean": remove_vn_tones(first_core),
        "first_core_len": len(first_core or hz_l),
        "vn_clean": remove_vn_tones(defn),
        "radical": cm.get("radical") if len(hz) == 1 else None,
        "stroke_count": cm.get("stroke_count") if len(hz) == 1 else None,
        "tocfl_band": tocfl_band if (tocfl_band and tocfl_band < 99) else None,
        "part_of_speech": part_of_speech or "Từ vựng",
        "examples": ex_list,
        "ex_len": len(ex_list)
    }

# Pre-computed deduplicated dictionary search index
DICT_INDEX = []
DICT_BY_ID = {}
seen_did = set()
for w in ALL_VOCAB:
    did = w.get("dict_id") or w.get("vocab_id")
    if not did or did in seen_did:
        continue
    seen_did.add(did)
    hz = (w.get("hanzi") or "").strip()
    if not hz:
        continue
    item = _build_dict_index_item(
        did=did,
        vocab_id=w.get("vocab_id") or did,
        hz=hz,
        py=(w.get("pinyin") or "").strip(),
        defn=(w.get("definition") or "").strip(),
        tocfl_band=w.get("tocfl_band"),
        part_of_speech=w.get("part_of_speech"),
        examples=w.get("examples")
    )
    DICT_INDEX.append(item)
    DICT_BY_ID[str(did)] = item

DICT_BY_HANZI = {}
for _it in DICT_INDEX:
    _hz = _it["hanzi"].lower()
    _simp = (_it["hanzi_simplified"] or _hz).lower()
    DICT_BY_HANZI.setdefault(_hz, _it)
    DICT_BY_HANZI.setdefault(_simp, _it)
    DICT_BY_HANZI.setdefault(_hz.replace("臺", "台"), _it)

# Bổ sung các mục từ có trong cn_vi.json nhưng chưa nằm trong giáo trình
_cnvi_id = -100001
for _k, _v in CN_VI_DICT.items():
    if not isinstance(_v, dict) or not _v.get("vi"):
        continue
    _raw_hz = (_k or "").strip()
    if not _raw_hz:
        continue
    _trad_hz = to_traditional(_raw_hz) or _raw_hz
    _k_l = _raw_hz.lower()
    _t_l = _trad_hz.lower()
    if _k_l in DICT_BY_HANZI or _t_l in DICT_BY_HANZI or norm_hz(_k_l) in DICT_BY_HANZI or norm_hz(_t_l) in DICT_BY_HANZI:
        continue
    _item = _build_dict_index_item(
        did=_cnvi_id,
        vocab_id=_cnvi_id,
        hz=_trad_hz,
        py=(_v.get("py") or "").strip(),
        defn=(_v.get("vi") or "").strip(),
        tocfl_band=None,
        part_of_speech="Từ điển",
        examples=[]
    )
    DICT_INDEX.append(_item)
    DICT_BY_ID[str(_cnvi_id)] = _item
    DICT_BY_HANZI.setdefault(_t_l, _item)
    DICT_BY_HANZI.setdefault(_k_l, _item)
    if _item["hanzi_simplified"]:
        DICT_BY_HANZI.setdefault(_item["hanzi_simplified"].lower(), _item)
    DICT_BY_HANZI.setdefault(_t_l.replace("臺", "台"), _item)
    _cnvi_id -= 1
print(f"Compiled optimized DICT_INDEX with {len(DICT_INDEX)} unique entries.")

# --- CVDICT (122k+ Chinese-Vietnamese entries, CC BY-SA 4.0) via SQLite + FTS5 ---
CVDICT_GZ_PATH = os.path.join(DATA_DIR, "cvdict.u8.gz")
CVDICT_DB_PATH = os.path.join(DATA_DIR, "cvdict.sqlite")
CVDICT_ID_OFFSET = -200000
_CVDICT_TLS = threading.local()

_PY_TONE_VOWELS = {
    "a": ("ā", "á", "ǎ", "à", "a"),
    "e": ("ē", "é", "ě", "è", "e"),
    "i": ("ī", "í", "ǐ", "ì", "i"),
    "o": ("ō", "ó", "ǒ", "ò", "o"),
    "u": ("ū", "ú", "ǔ", "ù", "u"),
    "ü": ("ǖ", "ǘ", "ǚ", "ǜ", "ü"),
    "A": ("Ā", "Á", "Ǎ", "À", "A"),
    "E": ("Ē", "É", "Ě", "È", "E"),
    "I": ("Ī", "Í", "Ǐ", "Ì", "I"),
    "O": ("Ō", "Ó", "Ǒ", "Ò", "O"),
    "U": ("Ū", "Ú", "Ǔ", "Ù", "U"),
    "Ü": ("Ǖ", "Ǘ", "Ǚ", "Ǜ", "Ü"),
}

def _numbered_pinyin_to_toned(py_raw):
    """Convert CC-CEDICT numbered pinyin (e.g. 'li2 pu3', 'lu:4') to tone-marked pinyin."""
    if not py_raw:
        return ""
    tokens = []
    for tok in py_raw.strip().split():
        t = tok.replace("u:", "ü").replace("U:", "Ü").replace("v", "ü").replace("V", "Ü")
        m = re.match(r"^([A-Za-züÜ]+)([1-5])$", t)
        if not m:
            tokens.append(t)
            continue
        base, tone = m.group(1), int(m.group(2))
        if tone == 5:
            tokens.append(base)
            continue
        low = base.lower()
        mark_idx = -1
        for ch in ("a", "e"):
            if ch in low:
                mark_idx = low.index(ch)
                break
        if mark_idx < 0 and "ou" in low:
            mark_idx = low.index("o")
        if mark_idx < 0:
            for idx in range(len(low) - 1, -1, -1):
                if low[idx] in "aeiouü":
                    mark_idx = idx
                    break
        if mark_idx >= 0 and base[mark_idx] in _PY_TONE_VOWELS:
            repl = _PY_TONE_VOWELS[base[mark_idx]][tone - 1]
            tokens.append(base[:mark_idx] + repl + base[mark_idx + 1:])
        else:
            tokens.append(base)
    return " ".join(tokens)

def _init_cvdict_db():
    """Build SQLite+FTS5 index from data/cvdict.u8.gz atomically when missing or stale."""
    if not os.path.exists(CVDICT_GZ_PATH):
        return False
    if os.path.exists(CVDICT_DB_PATH) and os.path.getmtime(CVDICT_DB_PATH) >= os.path.getmtime(CVDICT_GZ_PATH):
        return True
    tmp_path = f"{CVDICT_DB_PATH}.tmp.{os.getpid()}"
    for p in (tmp_path, CVDICT_DB_PATH + "-wal", CVDICT_DB_PATH + "-shm"):
        try:
            if os.path.exists(p):
                os.remove(p)
        except OSError:
            pass
    line_re = re.compile(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/\s*$")
    rows = []
    try:
        with gzip.open(CVDICT_GZ_PATH, "rt", encoding="utf-8", errors="replace") as f:
            for line in f:
                if not line or line.startswith("#"):
                    continue
                m = line_re.match(line.rstrip("\r\n"))
                if not m:
                    continue
                trad, simp, py_raw, def_raw = m.groups()
                py_toned = _numbered_pinyin_to_toned(py_raw)
                vi_parts = [p.strip() for p in def_raw.split("/") if p.strip()]
                if not vi_parts:
                    continue
                vi = "; ".join(vi_parts)
                rows.append((
                    trad,
                    simp,
                    norm_hz(trad.lower()),
                    py_toned,
                    clean_pinyin_search(py_toned),
                    vi,
                    remove_vn_tones(vi.lower()),
                ))
        conn = sqlite3.connect(tmp_path)
        conn.execute("PRAGMA journal_mode=OFF")
        conn.execute("PRAGMA synchronous=OFF")
        conn.execute(
            "CREATE TABLE entries ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "trad TEXT NOT NULL, simp TEXT NOT NULL, trad_norm TEXT NOT NULL, "
            "pinyin TEXT NOT NULL, py_clean TEXT NOT NULL, vi TEXT NOT NULL, vi_clean TEXT NOT NULL)"
        )
        conn.executemany(
            "INSERT INTO entries (trad, simp, trad_norm, pinyin, py_clean, vi, vi_clean) VALUES (?,?,?,?,?,?,?)",
            rows
        )
        conn.execute("CREATE INDEX idx_cv_trad ON entries(trad)")
        conn.execute("CREATE INDEX idx_cv_simp ON entries(simp)")
        conn.execute("CREATE INDEX idx_cv_trad_norm ON entries(trad_norm)")
        conn.execute("CREATE INDEX idx_cv_py_clean ON entries(py_clean)")
        try:
            conn.execute("CREATE VIRTUAL TABLE entries_fts USING fts5(vi_clean, content='entries', content_rowid='id')")
            conn.execute("INSERT INTO entries_fts(entries_fts) VALUES('rebuild')")
        except sqlite3.Error as fts_err:
            print(f"CVDICT FTS5 skipped: {fts_err}")
        conn.commit()
        conn.close()
        os.replace(tmp_path, CVDICT_DB_PATH)
        print(f"Built CVDICT SQLite index with {len(rows)} entries.")
        return True
    except Exception as e:
        print(f"Error building CVDICT index: {e}")
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except OSError:
            pass
        return False

_init_cvdict_db()

def _get_cvdict_conn():
    conn = getattr(_CVDICT_TLS, "conn", None)
    if conn is not None:
        return conn
    if not os.path.exists(CVDICT_DB_PATH):
        return None
    try:
        conn = sqlite3.connect(f"file:{CVDICT_DB_PATH}?mode=ro", uri=True, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        _CVDICT_TLS.conn = conn
        return conn
    except sqlite3.Error:
        return None

def _cvdict_row_to_item(row, idx=0):
    did = CVDICT_ID_OFFSET - int(row["id"])
    vi = row["vi"] or ""
    first_vi = vi.split(";")[0].strip() if vi else ""
    hz = row["trad"] or ""
    simp = row["simp"] or hz
    first_c = hz[0] if hz else ""
    cm = CHAR_META.get(first_c, {})
    return {
        "dict_id": did,
        "hanzi": hz,
        "hanzi_simplified": simp if simp != hz else None,
        "pinyin": row["pinyin"] or "",
        "tocfl_band": None,
        "radical": cm.get("radical") or first_c,
        "stroke_count": cm.get("stroke_count"),
        "weight": idx,
        "first_meaning_vi": first_vi,
        "definition": vi,
        "source": "cvdict",
    }

def _cvdict_get_by_id(did):
    conn = _get_cvdict_conn()
    if not conn or did > CVDICT_ID_OFFSET - 1:
        return None
    rowid = -(int(did) + abs(CVDICT_ID_OFFSET))
    row = conn.execute("SELECT * FROM entries WHERE id = ?", (rowid,)).fetchone()
    return _cvdict_row_to_item(row) if row else None

def _cvdict_lookup_exact(hz):
    conn = _get_cvdict_conn()
    q = (hz or "").strip()
    if not conn or not q:
        return None
    q_t = to_traditional(q) or q
    q_s = to_simplified(q) or q
    q_n = norm_hz(q_t.lower())
    row = conn.execute(
        "SELECT * FROM entries WHERE trad = ? OR trad = ? OR simp = ? OR simp = ? OR trad_norm = ? ORDER BY id LIMIT 1",
        (q, q_t, q, q_s, q_n)
    ).fetchone()
    return _cvdict_row_to_item(row) if row else None

def _cvdict_search(q_raw, q_trad, q_simp, q_norm, q_py, q_vn, is_vn, limit=20):
    conn = _get_cvdict_conn()
    if not conn or not q_raw:
        return []
    candidates = {}
    has_cjk = bool(re.search(r"[\u4e00-\u9fff]", q_raw))

    def _add(row, score):
        rid = int(row["id"])
        if rid not in candidates or score < candidates[rid][0]:
            candidates[rid] = (score, row)

    if has_cjk:
        for r in conn.execute(
            "SELECT * FROM entries WHERE trad IN (?,?) OR simp IN (?,?) OR trad_norm IN (?,?) LIMIT 20",
            (q_raw, q_trad, q_raw, q_simp, q_norm, norm_hz(q_trad))
        ):
            _add(r, 0)
        if len(candidates) < limit:
            for r in conn.execute(
                "SELECT * FROM entries WHERE trad LIKE ? OR trad LIKE ? OR simp LIKE ? ORDER BY LENGTH(trad) ASC LIMIT 30",
                (q_raw + "%", q_trad + "%", q_simp + "%")
            ):
                _add(r, 12 + len(r["trad"]))
    else:
        if not is_vn and q_py:
            for r in conn.execute("SELECT * FROM entries WHERE py_clean = ? ORDER BY LENGTH(trad) ASC LIMIT 15", (q_py,)):
                _add(r, 4)
        tokens = re.findall(r"[a-z0-9]+", q_vn or "")
        if tokens:
            fts_q = " ".join(f'"{t}"' for t in tokens[:6])
            q_vn_word_re = re.compile(r"\b" + re.escape(q_vn.strip()) + r"\b") if q_vn.strip() else None
            fts_rows = []
            try:
                fts_rows = conn.execute(
                    "SELECT e.* FROM entries_fts f JOIN entries e ON e.id = f.rowid "
                    "WHERE entries_fts MATCH ? ORDER BY LENGTH(e.vi) ASC LIMIT 50",
                    (fts_q,)
                ).fetchall()
            except sqlite3.Error:
                fts_rows = conn.execute(
                    "SELECT * FROM entries WHERE vi_clean LIKE ? ORDER BY LENGTH(vi) ASC LIMIT 40",
                    ("%" + q_vn.strip() + "%",)
                ).fetchall()
            for r in fts_rows:
                vc = r["vi_clean"] or ""
                if len(tokens) >= 2 and q_vn not in vc:
                    continue
                cores = [m.strip() for m in re.split(r"[;,/]", vc) if m.strip()]
                if any(c == q_vn for c in cores):
                    sc = 5
                elif any(c.startswith(q_vn + " ") for c in cores):
                    sc = 9
                elif q_vn_word_re and q_vn_word_re.search(vc):
                    sc = 16
                else:
                    sc = 26
                _add(r, sc)
        if not is_vn and len(q_py) >= 2 and len(candidates) < limit:
            for r in conn.execute(
                "SELECT * FROM entries WHERE py_clean LIKE ? ORDER BY LENGTH(py_clean) ASC LIMIT 20",
                (q_py + "%",)
            ):
                _add(r, 14 + len(r["py_clean"]))

    ordered = sorted(candidates.values(), key=lambda x: (x[0], len(x[1]["trad"]), len(x[1]["vi"])))
    return [_cvdict_row_to_item(r, idx) for idx, (_, r) in enumerate(ordered[:limit])]

def _cvdict_related(hz_clean, seen_norm, limit=18):
    conn = _get_cvdict_conn()
    if not conn or not hz_clean:
        return []
    out = []
    for r in conn.execute(
        "SELECT * FROM entries WHERE trad LIKE ? AND trad != ? ORDER BY LENGTH(trad) ASC LIMIT 40",
        (f"%{hz_clean}%", hz_clean)
    ):
        nb = norm_hz((r["trad"] or "").lower())
        if not nb or nb in seen_norm:
            continue
        seen_norm.add(nb)
        it = _cvdict_row_to_item(r)
        out.append({
            "dict_id": it["dict_id"],
            "hanzi": it["hanzi"],
            "hanzi_simplified": it["hanzi_simplified"],
            "pinyin": it["pinyin"],
            "definition": it["first_meaning_vi"],
        })
        if len(out) >= limit:
            break
    return out

LESSON_INFO_BY_ID = {str(l.get("lesson_id")): l for l in LESSONS if l.get("lesson_id") is not None}
_CTX_STOP_VI = {"biểu", "thị", "chỉ", "dùng", "làm", "có", "của", "và", "hoặc", "như", "một", "cách", "người", "vật", "thường", "trong", "cho", "với", "khi", "cái", "này", "đó", "từ", "để", "hay", "bị", "được", "nên", "vào", "ra", "lên", "xuống"}
_CTX_COMP_DEFS = {"越來越": "càng ngày càng"}
for _k, _v in CN_VI_DICT.items():
    if isinstance(_v, dict) and len(_k) >= 2 and _v.get("vi"):
        _CTX_COMP_DEFS[_k] = _v["vi"].lower()
for _it in DICT_INDEX:
    _b = (_it.get("hanzi") or "").split("/")[0].strip()
    if len(_b) >= 2 and _it.get("definition"):
        _CTX_COMP_DEFS[_b] = (_CTX_COMP_DEFS.get(_b, "") + " " + _it["definition"].lower()).strip()

def _ctx_vi_kw(s):
    return set(re.findall(r"[a-zà-ỹ]{2,}", (s or "").lower())) - _CTX_STOP_VI

def _ctx_max_match_tokens(sent):
    tokens = []
    i, n = 0, len(sent)
    while i < n:
        matched = None
        for L in (4, 3, 2):
            if i + L <= n and sent[i:i + L] in _CTX_COMP_DEFS:
                matched = sent[i:i + L]
                break
        if matched:
            tokens.append(matched)
            i += len(matched)
        else:
            tokens.append(sent[i])
            i += 1
    return tokens

def _ctx_match_line(line, hz_parts, defn_kw):
    body = re.sub(r"^[^：:]{1,12}[：:]\s*", "", line).strip()
    if not body:
        return []
    matched_tokens = []
    toks = None
    for p in hz_parts:
        if len(p) >= 2:
            if p in body:
                matched_tokens.append(p)
        else:
            if toks is None:
                toks = _ctx_max_match_tokens(body)
            if p in toks:
                matched_tokens.append(p)
            else:
                for t in toks:
                    if p in t and len(t) >= 2 and (defn_kw & _ctx_vi_kw(_CTX_COMP_DEFS.get(t, ""))):
                        matched_tokens.append(t)
    return list(dict.fromkeys(matched_tokens))

# Pre-computed TOCFL vocabulary by band (1-6)
TOCFL_VOCAB = {i: [] for i in range(1, 7)}
for it in DICT_INDEX:
    b = it.get("tocfl_band")
    if b in TOCFL_VOCAB:
        TOCFL_VOCAB[b].append(it)
print(f"Indexed TOCFL_VOCAB: {', '.join(f'Band {k}: {len(v)}' for k, v in TOCFL_VOCAB.items())}")

_TRANSLATE_CACHE_LOCK = threading.Lock()
_SHADOWING_LOCK = threading.Lock()
_SHADOWING_LAST_SAVE = 0.0
_PROXY_RL_LOCK = threading.Lock()
_PROXY_RL = {}

def _get_client_ip():
    if os.environ.get("TRUST_PROXY") == "1":
        return (
            request.headers.get("CF-Connecting-IP")
            or request.headers.get("X-Real-IP")
            or request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            or request.remote_addr
            or "unknown"
        )
    return request.remote_addr or "unknown"

def _check_proxy_rate_limit(bucket, limit=60, window=60):
    ip = _get_client_ip()
    now = time.time()
    key = f"{bucket}:{ip}"
    with _PROXY_RL_LOCK:
        if len(_PROXY_RL) > 4000:
            cutoff = now - window
            for k in list(_PROXY_RL.keys()):
                if not _PROXY_RL[k] or _PROXY_RL[k][-1] < cutoff:
                    _PROXY_RL.pop(k, None)
        ts_list = [t for t in _PROXY_RL.get(key, []) if now - t < window]
        if len(ts_list) >= limit:
            _PROXY_RL[key] = ts_list
            return False
        ts_list.append(now)
        _PROXY_RL[key] = ts_list
        return True

def _cache_mem_put(key, val):
    with _TRANSLATE_CACHE_LOCK:
        if len(TRANSLATE_MEM_CACHE) >= 1000:
            try:
                TRANSLATE_MEM_CACHE.pop(next(iter(TRANSLATE_MEM_CACHE)))
            except (StopIteration, KeyError):
                pass
        TRANSLATE_MEM_CACHE[key] = val

def _build_pinyin(zh_text, gtx_rm=""):
    rm = (gtx_rm or "").strip()
    if rm and not re.search(r'[\u4e00-\u9fff]', rm):
        # Lowercase leading capital from sentence-case while keeping tone diacritics
        return rm.lower()
    py_input = zh_text
    for src, dst in _TTS_PRONUNCIATION_MAP:
        if src in py_input:
            py_input = py_input.replace(src, dst)
    py_str = ""
    try:
        py_str = _gen_pinyin(py_input).strip()
    except Exception:
        pass
    if not py_str:
        py_parts = []
        for c in py_input:
            if '\u4e00' <= c <= '\u9fff':
                cm = CHAR_META.get(c) or {}
                c_py = cm.get("pinyin") or (CN_VI_DICT.get(c) or {}).get("py")
                if c_py:
                    py_parts.append(c_py.split(",")[0].strip())
        py_str = " ".join(py_parts)
    py_str = re.sub(r"\s+([，。！？；：、,.!?;:）」』》])", r"\1", py_str)
    py_str = re.sub(r"([（「『《])\s+", r"\1", py_str)
    return py_str

def _fetch_machine_translation(text, source_lang, target_lang):
    """Fetch translation (+ Taiwan-aware Pinyin via Google dt=rm) with fallbacks."""
    zh_is_target = target_lang.startswith("zh")
    # 1. Google gtx with dt=t&dt=rm: 1 call returns both translation & Taiwan Pinyin
    try:
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl={source_lang}&tl={target_lang}&dt=t&dt=rm&q={urllib.parse.quote(text)}"
        req = urllib.request.Request(url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        })
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        segs = data[0] if isinstance(data, list) and data and isinstance(data[0], list) else []
        translated = "".join(s[0] for s in segs if isinstance(s, list) and len(s) >= 2 and s[0] and s[1] is not None)
        rm_idx = 2 if zh_is_target else 3
        rm = " ".join(
            s[rm_idx] for s in segs
            if isinstance(s, list) and s[0] is None and len(s) > rm_idx and isinstance(s[rm_idx], str) and s[rm_idx]
        ).strip()
        detected = data[2] if isinstance(data, list) and len(data) > 2 and isinstance(data[2], str) else source_lang
        if translated:
            return translated, rm, detected, "google_gtx"
    except Exception:
        pass

    # 2. Fallback 1: Google clients5 (resistant to rate-limit)
    try:
        url = f"https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl={source_lang}&tl={target_lang}&q={urllib.parse.quote(text)}"
        req = urllib.request.Request(url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        })
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        translated = ""
        detected = source_lang
        if isinstance(data, list) and len(data) > 0:
            first = data[0]
            if isinstance(first, list) and len(first) > 0 and isinstance(first[0], str):
                translated = "".join(seg[0] for seg in data if isinstance(seg, list) and seg and seg[0])
                if len(first) > 1 and isinstance(first[1], str):
                    detected = first[1]
            elif isinstance(first, str):
                translated = " ".join(data)
        elif isinstance(data, str):
            translated = data
        if translated:
            return translated, "", detected, "google"
    except Exception:
        pass

    # 3. Fallback 2: MyMemory API
    try:
        pair = "zh-TW|vi" if not zh_is_target else "vi|zh-TW"
        url = f"https://api.mymemory.translated.net/get?q={urllib.parse.quote(text)}&langpair={pair}"
        req = urllib.request.Request(url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Referer": "https://zh.taiwandiary.vn/"
        })
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        mm_txt = data.get("responseData", {}).get("translatedText")
        if mm_txt and "MYMEMORY WARNING" not in mm_txt.upper():
            return mm_txt, "", source_lang, "mymemory"
    except Exception:
        pass

    return "", "", source_lang, ""

def translate_chinese_to_vi(text):
    text = (text or "").strip()
    if not text or len(text) > 500:
        return None
    cache_key = "vi_trans_v2_" + hashlib.md5(text.encode("utf-8")).hexdigest()
    with _TRANSLATE_CACHE_LOCK:
        cached = TRANSLATE_MEM_CACHE.get(cache_key)
    if cached is not None:
        return cached
    cache_file = os.path.join(TRANS_CACHE_DIR, f"{cache_key}.json")
    if os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                res = json.load(f)
                if res and isinstance(res, dict) and res.get("vi"):
                    _cache_mem_put(cache_key, res)
                    return res
        except Exception:
            pass

    clean_text = re.sub(r'[\s\r\n]+', '', text)
    trad_text = to_traditional(clean_text)
    simp_text = to_simplified(clean_text)

    # 1. Local dictionary lookup for short words (<= 6 chars)
    has_sentence_punct = bool(re.search(r'[，。！？；：、“”‘’（）\n\r,!?;:.]', text))
    if len(clean_text) <= 6 and not has_sentence_punct:
        match_item = None
        for it in DICT_INDEX:
            hz = it["hanzi"]
            simp = it.get("hanzi_simplified") or hz
            if hz == clean_text or hz == trad_text or simp == simp_text or simp == clean_text:
                match_item = it
                break
        if match_item:
            res = {
                "q": text,
                "vi": match_item.get("definition") or match_item.get("first_meaning_vi") or "",
                "pinyin": match_item.get("pinyin") or "",
                "tocfl_band": match_item.get("tocfl_band"),
                "part_of_speech": match_item.get("part_of_speech") or "Từ vựng",
                "source": "dict_lesson"
            }
            _cache_mem_put(cache_key, res)
            save_json_atomic(cache_file, res)
            return res

        d_item = CN_VI_DICT.get(clean_text) or CN_VI_DICT.get(trad_text) or CN_VI_DICT.get(simp_text)
        if d_item and isinstance(d_item, dict) and d_item.get("vi"):
            res = {
                "q": text,
                "vi": d_item.get("vi"),
                "pinyin": d_item.get("py") or "",
                "tocfl_band": None,
                "part_of_speech": "Từ vựng",
                "source": "dict_cn_vi"
            }
            _cache_mem_put(cache_key, res)
            save_json_atomic(cache_file, res)
            return res

    # 2. Machine translation for phrases, sentences, or unlisted terms
    translated_vi, gtx_rm, _, trans_source = _fetch_machine_translation(text, "zh-TW", "vi")

    # Fallback: Sino-Vietnamese reading for short characters
    if not translated_vi and len(clean_text) <= 4:
        hv_parts = []
        for c in trad_text:
            cm = CHAR_META.get(c)
            hv = (cm.get("han_viet") if cm else None) or HANVIET_DICT.get(c)
            if hv:
                hv_parts.append(hv.split(",")[0].strip())
        if hv_parts and len(hv_parts) == len(trad_text):
            translated_vi = "Âm Hán-Việt: " + " ".join(hv_parts)
            trans_source = "hanviet"

    if translated_vi:
        res = {
            "q": text,
            "vi": translated_vi,
            "pinyin": _build_pinyin(trad_text, gtx_rm),
            "source": trans_source
        }
        _cache_mem_put(cache_key, res)
        save_json_atomic(cache_file, res)
        return res

    return None

_VI_NO_TONE_WORDS = {
    "di", "cho", "dem", "khong", "cua", "duoc", "nguoi", "muon", "lam", "uong", "hoc", "mua", "ban",
    "nha", "xe", "tien", "ngay", "hom", "nay", "mai", "truoc", "sau", "nhieu", "rat", "cung", "dang",
    "roi", "chua", "thich", "yeu", "biet", "noi", "nghe", "doc", "viet", "xem", "tim", "sao", "nao",
    "dau", "bao", "mot", "hai", "bon", "nam", "bay", "tam", "chin", "muoi", "toi", "anh", "chi", "ong",
    "minh", "chung", "day", "tai", "voi", "nhung", "nen", "neu", "thi", "hoac", "nhu", "vay", "nhe",
    "thoi", "luon", "nua", "nhat", "hon", "bang", "hoi", "kha", "cuc", "ky", "com", "pho", "nuoc",
    "cafe", "tra", "sua", "banh", "thit", "ca", "rau", "hoa", "qua", "phong", "truong", "lop", "thay",
    "co", "sach", "vo", "but", "may", "tinh", "dien", "thoai"
}

def _chunk_text_for_translate(text, max_len=450):
    """Split long paragraphs on sentence boundaries so Google gtx handles up to 1500+ chars cleanly."""
    if len(text) <= max_len:
        return [text]
    parts = re.split(r"(?<=[。！？!?.\n])\s*", text)
    chunks, cur = [], ""
    for p in parts:
        if not p:
            continue
        if len(p) > max_len:
            if cur:
                chunks.append(cur)
                cur = ""
            sub_parts = re.split(r"(?<=[，,;；:：])\s*", p)
            sub_cur = ""
            for sp in sub_parts:
                if len(sp) > max_len:
                    if sub_cur:
                        chunks.append(sub_cur)
                        sub_cur = ""
                    for i in range(0, len(sp), max_len):
                        chunks.append(sp[i:i + max_len])
                elif sub_cur and len(sub_cur) + len(sp) + 1 > max_len:
                    chunks.append(sub_cur)
                    sub_cur = sp
                else:
                    sub_cur = f"{sub_cur} {sp}".strip() if sub_cur else sp
            if sub_cur:
                chunks.append(sub_cur)
        elif cur and len(cur) + len(p) + 1 > max_len:
            chunks.append(cur)
            cur = p
        else:
            cur = f"{cur} {p}".strip() if cur else p
    if cur:
        chunks.append(cur)
    return chunks or [text[:max_len]]

def _fetch_machine_translation_chunked(text, source_lang, target_lang):
    chunks = _chunk_text_for_translate(text, 450)[:4]
    if len(chunks) == 1:
        return _fetch_machine_translation(chunks[0], source_lang, target_lang)
    trans_parts, rm_parts, detected_src, trans_source = [], [], source_lang, ""
    for ch in chunks:
        t, rm, det, src = _fetch_machine_translation(ch, source_lang, target_lang)
        if not t:
            return "", "", source_lang, ""
        trans_parts.append(t)
        if rm:
            rm_parts.append(rm)
        if det:
            detected_src = det
        if src:
            trans_source = src
    joiner = "" if target_lang.startswith("zh") else " "
    return joiner.join(trans_parts), " ".join(rm_parts), detected_src, trans_source

def _is_sentence_query(q, has_exact_hit=False):
    if has_exact_hit or not q:
        return False
    if re.search(r"[，。！？；：,.!?;:\n]", q):
        return True
    if len(re.findall(r"[\u4e00-\u9fff]", q)) >= 5:
        return True
    return len(re.findall(r"[A-Za-zÀ-ỹ]+", q)) >= 4

def _segment_chinese_sentence(zh_text, max_tokens=40):
    """Greedy longest-match segmentation of Chinese text into clickable dictionary tokens."""
    if not zh_text:
        return []
    segments = []
    i, n = 0, len(zh_text)
    while i < n and len(segments) < max_tokens:
        ch = zh_text[i]
        if not ("\u4e00" <= ch <= "\u9fff"):
            i += 1
            continue
        matched = None
        for L in (4, 3, 2, 1):
            if i + L > n:
                continue
            sub = zh_text[i:i + L]
            if not all("\u4e00" <= c <= "\u9fff" for c in sub):
                continue
            hit = DICT_BY_HANZI.get(sub.lower()) or DICT_BY_HANZI.get(norm_hz(sub.lower()))
            if hit:
                matched = {
                    "hanzi": sub,
                    "pinyin": hit.get("pinyin") or "",
                    "meaning": hit.get("first_meaning_vi") or "",
                    "dict_id": hit.get("dict_id"),
                }
                break
            if L >= 2:
                cv = _cvdict_lookup_exact(sub)
                if cv:
                    matched = {
                        "hanzi": sub,
                        "pinyin": cv.get("pinyin") or "",
                        "meaning": cv.get("first_meaning_vi") or "",
                        "dict_id": cv.get("dict_id"),
                    }
                    break
        if matched is None:
            cv1 = _cvdict_lookup_exact(ch)
            cm = CHAR_META.get(ch) or {}
            cnv = CN_VI_DICT.get(ch) or {}
            if cv1:
                matched = {
                    "hanzi": ch,
                    "pinyin": cv1.get("pinyin") or cm.get("pinyin") or "",
                    "meaning": cv1.get("first_meaning_vi") or "",
                    "dict_id": cv1.get("dict_id"),
                }
            else:
                meaning1 = (cnv.get("vi") or cm.get("han_viet") or HANVIET_DICT.get(ch) or "").split(";")[0].strip()
                matched = {
                    "hanzi": ch,
                    "pinyin": cnv.get("py") or cm.get("pinyin") or _build_pinyin(ch),
                    "meaning": meaning1,
                    "dict_id": None,
                }
        segments.append(matched)
        i += len(matched["hanzi"])
    return segments

_GEMINI_KEY_CACHE = None

def _get_gemini_api_key():
    global _GEMINI_KEY_CACHE
    if _GEMINI_KEY_CACHE is not None:
        return _GEMINI_KEY_CACHE
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        key_file = os.path.join(DATA_DIR, ".gemini_key")
        if os.path.exists(key_file):
            try:
                with open(key_file, "r", encoding="utf-8") as f:
                    key = f.read().strip()
            except OSError:
                key = ""
    _GEMINI_KEY_CACHE = key
    return key

def _fetch_gemini_translation(text, is_chinese):
    """Translate via Gemini 3.5 Flash Lite tuned for Taiwan Mandarin <-> Vietnamese."""
    key = _get_gemini_api_key()
    if not key:
        return None
    if is_chinese:
        prompt = (
            "Bạn là dịch giả tiếng Trung Đài Loan (Phồn thể) - tiếng Việt. "
            "Dịch ngắn gọn, tự nhiên, ĐÚNG VÀ ĐỦ Ý câu gốc sang tiếng Việt (không tự thêm bớt ý). "
            'Chỉ trả JSON {"translated":"bản dịch tiếng Việt","note":"chỉ ghi 1 câu ngắn BẰNG TIẾNG VIỆT nếu có tiếng lóng/từ đặc thù Đài Loan khó hiểu, câu bình thường để rỗng \\"\\""}:\n'
            + text
        )
    else:
        prompt = (
            "Bạn là dịch giả Việt - Trung Phồn thể chuẩn Đài Loan. "
            "Dịch ngắn gọn, tự nhiên theo khẩu ngữ Đài Loan, ĐÚNG VÀ ĐỦ Ý câu gốc, TUYỆT ĐỐI KHÔNG tự thêm vế câu hay ý mới không có trong câu gốc "
            "(dùng từ Đài Loan chuẩn như 蚵仔煎, 珍珠奶茶, 計程車, 捷運, 便當 khi có trong câu). "
            'Chỉ trả JSON {"translated":"chữ Hán Phồn thể","note":"chỉ ghi 1 câu ngắn BẰNG TIẾNG VIỆT nếu có từ vựng Đài Loan đáng chú ý, câu bình thường để rỗng \\"\\""}:\n'
            + text
        )
    body = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024, "responseMimeType": "application/json"},
    }).encode("utf-8")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={key}"
    try:
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=6.5) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        txt = raw["candidates"][0]["content"]["parts"][0]["text"].strip()
        txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.IGNORECASE).strip()
        obj = json.loads(txt)
        translated = (obj.get("translated") or "").strip()
        note = (obj.get("note") or "").strip()[:300]
        if note and len(re.findall(r"[\u4e00-\u9fff]", note)) >= 5 and not VN_DIACRITICS_RE.search(note):
            note = ""
        if not translated:
            return None
        if not is_chinese and not re.search(r"[\u4e00-\u9fff]", translated):
            return None
        return translated, note, "gemini"
    except urllib.error.HTTPError as e:
        print(f"Gemini translate HTTP {e.code}")
        return None
    except Exception as e:
        print(f"Gemini translate error: {type(e).__name__}")
        return None

def auto_translate_bidirectional(text):
    text = (text or "").strip()
    if not text or len(text) > 1500:
        return None

    # v6 cache key: faithful prompt + Vietnamese-only notes + sentence Hán-Việt suppressed
    cache_key = "auto_trans_v6_" + hashlib.md5(text.lower().encode("utf-8")).hexdigest()
    with _TRANSLATE_CACHE_LOCK:
        cached = TRANSLATE_MEM_CACHE.get(cache_key)
    if cached is not None:
        return cached

    cache_file = os.path.join(TRANS_CACHE_DIR, f"{cache_key}.json")
    if os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                res = json.load(f)
                if res and isinstance(res, dict) and (res.get("translated") or res.get("hanzi")):
                    _cache_mem_put(cache_key, res)
                    return res
        except Exception:
            pass

    is_chinese = bool(re.search(r'[\u4e00-\u9fff]', text))
    target_lang = "vi" if is_chinese else "zh-TW"
    if is_chinese:
        source_lang = "zh-TW"
    elif VN_DIACRITICS_RE.search(text):
        source_lang = "vi"
    else:
        tokens = re.findall(r"[a-z]+", text.lower())
        vi_hits = sum(1 for t in tokens if t in _VI_NO_TONE_WORDS)
        source_lang = "vi" if (len(tokens) >= 2 and (vi_hits >= 2 or vi_hits * 2 >= len(tokens))) else "auto"

    ai_note = ""
    gem = _fetch_gemini_translation(text, is_chinese) if _get_gemini_api_key() else None
    if gem:
        translated, ai_note, trans_source = gem
        gtx_rm = ""
        detected_src = "zh-TW" if is_chinese else ("vi" if source_lang == "vi" else "auto")
    else:
        translated, gtx_rm, detected_src, trans_source = _fetch_machine_translation_chunked(text, source_lang, target_lang)
        if not is_chinese and source_lang == "auto":
            zh_tmp = to_traditional(translated or "")
            if not translated or (detected_src and detected_src not in ("vi", "en")) or (len(text.split()) >= 2 and len(re.findall(r'[\u4e00-\u9fff]', zh_tmp)) <= 1):
                t2, r2, d2, s2 = _fetch_machine_translation_chunked(text, "vi", target_lang)
                if t2 and re.search(r'[\u4e00-\u9fff]', to_traditional(t2)):
                    translated, gtx_rm, detected_src, trans_source = t2, r2, d2, s2
    if not translated:
        return None

    if not is_chinese:
        zh_text = to_traditional(translated)
        # Skip echoing non-Chinese gibberish/numbers back when translator couldn't output Chinese
        if not re.search(r'[\u4e00-\u9fff]', zh_text):
            return None
        vi_text = text
    else:
        zh_text = to_traditional(text)
        vi_text = translated

    py_str = _build_pinyin(zh_text, gtx_rm)
    if len(re.findall(r"[\u4e00-\u9fff]", zh_text)) > 4:
        hv_str = ""
    else:
        hv_parts = []
        for c in zh_text:
            if '\u4e00' <= c <= '\u9fff':
                cm = CHAR_META.get(c) or {}
                c_hv = cm.get("han_viet") or HANVIET_DICT.get(c)
                if c_hv:
                    hv_parts.append(c_hv.split(",")[0].strip().capitalize())
        hv_str = " ".join(hv_parts) if hv_parts else ""

    segments = _segment_chinese_sentence(zh_text, max_tokens=40)
    res = {
        "query": text,
        "translated": translated,
        "hanzi": zh_text,
        "meaning_vi": vi_text,
        "pinyin": py_str,
        "han_viet": hv_str,
        "target_lang": target_lang,
        "source_lang": detected_src,
        "is_chinese_input": is_chinese,
        "is_sentence": _is_sentence_query(text, False),
        "segments": segments,
        "note": ai_note,
        "source": trans_source
    }

    _cache_mem_put(cache_key, res)
    save_json_atomic(cache_file, res)
    return res

@app.after_request
def add_cors_and_security_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.is_secure or request.headers.get("X-Forwarded-Proto", "").split(",")[0].strip().lower() == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if response.status_code == 200 and request.path.startswith("/static/") and (request.args.get("v") or request.args.get("_v")):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return response

ALLOWED_DATA_EXTS = {".json", ".gz", ".webp", ".png", ".jpg", ".jpeg", ".txt", ".mp3"}
PRIVATE_DATA_FILES = {"user_history.json", "srs_progress.json", "notebook.json", "last_position.json"}

@app.route("/data/<path:filename>")
def serve_data_files(filename):
    if filename.startswith("image_cache/"):
        return proxy_image(filename[len("image_cache/"):])
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_DATA_EXTS or ".." in filename or filename.startswith(("/", "\\", ".")):
        return "Not Found", 404
    if os.path.basename(filename).lower() in PRIVATE_DATA_FILES:
        return "Not Found", 404
    resp = send_from_directory(DATA_DIR, filename)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp

@app.route("/health")
def health_check():
    return "OK", 200, {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache"}

_INDEX_HTML_LOCK = threading.Lock()
_INDEX_HTML_CACHE = None
_INDEX_HTML_GZ = None
_INDEX_HTML_MTIME = 0
_INDEX_HTML_ETAG = ""

_JSON_FILE_CACHE_LOCK = threading.Lock()
_JSON_FILE_CACHE = {}  # path -> (mtime, raw_bytes, gz_bytes)

def _serve_cached_json_file(path, cache_control="public, max-age=3600"):
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return None
    with _JSON_FILE_CACHE_LOCK:
        entry = _JSON_FILE_CACHE.get(path)
        if not entry or entry[0] != mtime:
            with open(path, "rb") as f:
                raw = f.read()
            gz = gzip.compress(raw, compresslevel=6) if len(raw) >= 1024 else None
            entry = (mtime, raw, gz)
            if len(_JSON_FILE_CACHE) > 64:
                _JSON_FILE_CACHE.clear()
            _JSON_FILE_CACHE[path] = entry
    _, raw, gz = entry
    if gz and "gzip" in request.headers.get("Accept-Encoding", ""):
        resp = Response(gz, mimetype="application/json; charset=utf-8")
        resp.headers["Content-Encoding"] = "gzip"
    else:
        resp = Response(raw, mimetype="application/json; charset=utf-8")
    resp.headers["Vary"] = "Accept-Encoding"
    resp.headers["Cache-Control"] = cache_control
    return resp

def get_index_response():
    global _INDEX_HTML_CACHE, _INDEX_HTML_GZ, _INDEX_HTML_MTIME, _INDEX_HTML_ETAG
    index_path = os.path.join(BASE_DIR, "templates", "index.html")
    try:
        mtime = os.path.getmtime(index_path)
    except OSError:
        mtime = 0
    with _INDEX_HTML_LOCK:
        if _INDEX_HTML_CACHE is None or mtime != _INDEX_HTML_MTIME:
            try:
                with open(index_path, "r", encoding="utf-8") as f:
                    html_txt = f.read()
                encoded_html = html_txt.encode("utf-8")
                _INDEX_HTML_CACHE = html_txt
                _INDEX_HTML_MTIME = mtime
                _INDEX_HTML_GZ = gzip.compress(encoded_html, compresslevel=6)
                _INDEX_HTML_ETAG = f'"{hashlib.md5(encoded_html).hexdigest()[:16]}"'
            except Exception as e:
                print(f"Error loading index.html: {e}")
                return make_response(render_template("index.html"))
        html_cache = _INDEX_HTML_CACHE
        html_gz = _INDEX_HTML_GZ
        etag = _INDEX_HTML_ETAG

    if request.headers.get("If-None-Match") == etag:
        res = Response(status=304)
        res.headers["ETag"] = etag
        res.headers["Cache-Control"] = "no-cache, must-revalidate"
        return res

    if html_gz and "gzip" in request.headers.get("Accept-Encoding", ""):
        res = make_response(html_gz)
        res.headers["Content-Encoding"] = "gzip"
    else:
        res = make_response(html_cache)
    res.headers["Content-Type"] = "text/html; charset=utf-8"
    res.headers["Vary"] = "Accept-Encoding"
    res.headers["ETag"] = etag
    res.headers["Cache-Control"] = "no-cache, must-revalidate"
    return res

@app.route("/")
def index():
    return get_index_response()

@app.route("/manifest.json")
def serve_manifest():
    response = send_from_directory(os.path.join(BASE_DIR, "static"), "manifest.json", mimetype="application/manifest+json")
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Access-Control-Allow-Origin"] = "*"
    return response

@app.route("/sw.js")
@app.route("/service-worker.js")
def serve_sw():
    response = send_from_directory(os.path.join(BASE_DIR, "static"), "sw.js", mimetype="application/javascript")
    response.headers["Service-Worker-Allowed"] = "/"
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return response

@app.route("/favicon.ico")
def serve_favicon():
    return send_from_directory(os.path.join(BASE_DIR, "static", "img"), "favicon.ico", mimetype="image/x-icon")

@app.route("/apple-touch-icon.png")
@app.route("/apple-touch-icon-precomposed.png")
def serve_apple_touch_icon():
    return send_from_directory(os.path.join(BASE_DIR, "static", "img"), "apple-touch-icon.png", mimetype="image/png")

@app.route("/pwa/sounds/<path:filename>")
def serve_pwa_sounds(filename):
    resp = send_from_directory(os.path.join(BASE_DIR, "static", "pwa", "sounds"), filename, mimetype="audio/mpeg")
    resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return resp

_TTS_INFLIGHT_GUARD = threading.Lock()
_TTS_INFLIGHT_LOCKS = {}

_TTS_PRONUNCIATION_MAP = (
    ("蚵仔煎", "鵝紫煎"),
    ("蚵仔麵線", "鵝紫麵線"),
    ("蚵仔", "鵝紫"),
)

def generate_tts_mp3(text):
    clean_text = text.strip()[:200]
    if not clean_text:
        return None
    spoken_text = clean_text
    for src, dst in _TTS_PRONUNCIATION_MAP:
        if src in spoken_text:
            spoken_text = spoken_text.replace(src, dst)
    import hashlib
    h = hashlib.md5(spoken_text.encode("utf-8")).hexdigest()
    cache_path = os.path.join(TTS_CACHE_DIR, f"{h}.mp3")
    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
        return cache_path

    import subprocess
    import time
    voices = ["zh-TW-HsiaoChenNeural", "zh-TW-YunJheNeural", "zh-CN-XiaoxiaoNeural"]

    with _TTS_INFLIGHT_GUARD:
        lock = _TTS_INFLIGHT_LOCKS.get(h)
        if lock is None:
            lock = threading.Lock()
            _TTS_INFLIGHT_LOCKS[h] = lock

    try:
        with lock:
            if os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
                return cache_path

            tmp_path = os.path.join(TTS_CACHE_DIR, f"{h}.tmp.{os.getpid()}_{int(time.time()*1000)}.mp3")
            for voice in voices:
                # Ưu tiên dùng trực tiếp thư viện Python edge_tts (nhanh gấp đôi subprocess)
                if edge_tts is not None:
                    try:
                        async def _gen():
                            comm = edge_tts.Communicate(spoken_text, voice)
                            await asyncio.wait_for(comm.save(tmp_path), timeout=8)
                        asyncio.run(_gen())
                        if os.path.exists(tmp_path) and os.path.getsize(tmp_path) > 0:
                            os.replace(tmp_path, cache_path)
                            _evict_tts_cache_if_needed()
                            return cache_path
                    except Exception:
                        pass

                # Fallback qua CLI subprocess nếu môi trường cần
                try:
                    cmd = ["edge-tts", "--voice", voice, "--text", spoken_text, "--write-media", tmp_path]
                    res = subprocess.run(cmd, timeout=5, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    if res.returncode == 0 and os.path.exists(tmp_path) and os.path.getsize(tmp_path) > 0:
                        os.replace(tmp_path, cache_path)
                        _evict_tts_cache_if_needed()
                        return cache_path
                except Exception:
                    pass
                finally:
                    if os.path.exists(tmp_path):
                        try:
                            os.remove(tmp_path)
                        except OSError:
                            pass

            if os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
                return cache_path
            return None
    finally:
        with _TTS_INFLIGHT_GUARD:
            if _TTS_INFLIGHT_LOCKS.get(h) is lock and not lock.locked():
                _TTS_INFLIGHT_LOCKS.pop(h, None)

_TTS_EVICT_LOCK = threading.Lock()
_TTS_EVICT_LAST = 0.0
_TTS_WRITE_COUNT = 0

def _evict_tts_cache_if_needed(max_bytes=500 * 1024 * 1024, target_bytes=400 * 1024 * 1024):
    global _TTS_EVICT_LAST, _TTS_WRITE_COUNT
    now = time.time()
    with _TTS_EVICT_LOCK:
        _TTS_WRITE_COUNT += 1
        if _TTS_WRITE_COUNT < 50 and (now - _TTS_EVICT_LAST) < 300:
            return
        _TTS_WRITE_COUNT = 0
        _TTS_EVICT_LAST = now
        try:
            entries = []
            total = 0
            with os.scandir(TTS_CACHE_DIR) as it:
                for e in it:
                    if e.is_file() and e.name.endswith(".mp3"):
                        st = e.stat()
                        total += st.st_size
                        entries.append((st.st_mtime, st.st_size, e.path))
            if total <= max_bytes:
                return
            entries.sort(key=lambda x: x[0])
            for _, sz, path in entries:
                if total <= target_bytes:
                    break
                try:
                    os.remove(path)
                    total -= sz
                except OSError:
                    pass
        except OSError:
            pass

@app.route("/audio/tts/<path:filename>")
def serve_audio_tts(filename):
    text = filename[:-4] if filename.endswith(".mp3") else filename
    text = text.strip()
    if not text or len(text) > 300:
        return "Invalid text", 400
    if not _check_proxy_rate_limit("tts", limit=80, window=60):
        return "Too Many Requests", 429
    cache_path = generate_tts_mp3(text)
    if cache_path and os.path.exists(cache_path):
        resp = send_file(cache_path, mimetype="audio/mpeg")
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp
    return "Audio not available", 404

_SHADOWING_COUNTS_FILE = os.path.join(DATA_DIR, "shadowing_play_counts.json")
_SHADOWING_COUNTS_LOCK_FILE = _SHADOWING_COUNTS_FILE + ".lock"
_SHADOWING_BASE_COUNTS = {
    str(v.get("id")): int(v.get("play_count") or 0)
    for v in SHADOWING_VIDEOS
    if isinstance(v, dict) and v.get("id") is not None
}

def _read_shadowing_counts():
    counts = dict(_SHADOWING_BASE_COUNTS)
    if os.path.exists(_SHADOWING_COUNTS_FILE):
        try:
            with open(_SHADOWING_COUNTS_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
            if isinstance(saved, dict):
                for k, val in saved.items():
                    try:
                        iv = int(val)
                        if iv > counts.get(str(k), 0):
                            counts[str(k)] = iv
                    except (ValueError, TypeError):
                        pass
        except Exception:
            pass
    return counts

def _bump_shadowing_count(vid):
    vid_key = str(vid)
    with _SHADOWING_LOCK:
        lf = None
        try:
            lf = open(_SHADOWING_COUNTS_LOCK_FILE, "a+")
            if fcntl is not None:
                fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
            counts = {}
            if os.path.exists(_SHADOWING_COUNTS_FILE):
                try:
                    with open(_SHADOWING_COUNTS_FILE, "r", encoding="utf-8") as f:
                        loaded = json.load(f)
                    if isinstance(loaded, dict):
                        counts = {str(k): int(val) for k, val in loaded.items()}
                except Exception:
                    counts = {}
            base = _SHADOWING_BASE_COUNTS.get(vid_key, 0)
            new_val = max(base, int(counts.get(vid_key, base))) + 1
            counts[vid_key] = new_val
            save_json_atomic(_SHADOWING_COUNTS_FILE, counts)
            return new_val
        finally:
            if lf is not None:
                if fcntl is not None:
                    try:
                        fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
                    except OSError:
                        pass
                lf.close()

DICT_CACHE_DIR = os.path.join(DATA_DIR, "dict_cache")
os.makedirs(DICT_CACHE_DIR, exist_ok=True)

_DICT_MEM_LOCK = threading.Lock()
_DICT_SEARCH_CACHE = OrderedDict()
_DICT_DETAIL_MEMO = OrderedDict()
_REMOTE_DICT_TOKEN = {"ts": 0, "token": "", "at": 0.0}

def _dict_lru_get(cache, key):
    with _DICT_MEM_LOCK:
        val = cache.get(key)
        if val is not None:
            cache.move_to_end(key)
        return val

def _dict_lru_set(cache, key, val, limit=512):
    with _DICT_MEM_LOCK:
        cache[key] = val
        cache.move_to_end(key)
        while len(cache) > limit:
            cache.popitem(last=False)

def _get_remote_dict_token():
    now = time.time()
    with _DICT_MEM_LOCK:
        if _REMOTE_DICT_TOKEN["token"] and (now - _REMOTE_DICT_TOKEN["at"]) < 90:
            return _REMOTE_DICT_TOKEN["ts"], _REMOTE_DICT_TOKEN["token"]
    req_t = urllib.request.Request("https://zh.taiwandiary.vn/api.php?action=dict_search_token", headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": "https://zh.taiwandiary.vn/"
    })
    resp_t = urllib.request.urlopen(req_t, timeout=4)
    t_json = json.loads(resp_t.read().decode("utf-8"))
    ts, token = t_json["ts"], t_json["token"]
    with _DICT_MEM_LOCK:
        _REMOTE_DICT_TOKEN.update({"ts": ts, "token": token, "at": time.time()})
    return ts, token

def _clean_moe_text(s):
    return re.sub(r"[`~]", "", s or "").strip()

def _fetch_moedict(hanzi):
    """Fetch official Taiwan MOE (Moedict CC0) entry with disk cache + Vietnamese meaning gloss."""
    hz = to_traditional((hanzi or "").split("/")[0].strip())
    if not hz or len(hz) > 6 or not re.fullmatch(r"[\u4e00-\u9fff]+", hz):
        return None
    cache_file = os.path.join(DICT_CACHE_DIR, f"moedict_{hashlib.md5(hz.encode('utf-8')).hexdigest()}.json")
    if os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                cached = json.load(f)
            return None if (not cached or cached.get("missing")) else cached
        except Exception:
            pass
    if not _check_proxy_rate_limit("moedict", limit=60, window=60):
        return None
    try:
        url = f"https://www.moedict.tw/a/{urllib.parse.quote(hz)}.json"
        req = urllib.request.Request(url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        })
        with urllib.request.urlopen(req, timeout=2.2) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            save_json_atomic(cache_file, {"missing": True})
        return None
    except Exception:
        return None

    h_list = raw.get("h") or []
    if not h_list or not isinstance(h_list[0], dict):
        save_json_atomic(cache_file, {"missing": True})
        return None
    h0 = h_list[0]
    zhuyin = _clean_moe_text(h0.get("b") or "")
    pinyin = _clean_moe_text(h0.get("p") or "")
    defs = []
    syn_set, ant_set = [], []
    def _norm_moe_vi(s):
        return re.sub(r'[\s.,;!?。，；！？]+', '', (s or '').lower())
    seen_moe_vi = set()
    seen_moe_zh = set()
    for d in (h0.get("d") or []):
        if not isinstance(d, dict):
            continue
        for s in (d.get("s") or "").split(","):
            cs = _clean_moe_text(s)
            if cs and cs != hz and cs not in syn_set:
                syn_set.append(cs)
        for a in (d.get("a") or "").split(","):
            ca = _clean_moe_text(a)
            if ca and ca != hz and ca not in ant_set:
                ant_set.append(ca)
        if len(defs) >= 3:
            continue
        m_zh = _clean_moe_text(d.get("f") or "")
        if not m_zh:
            continue
        zh_key = _norm_moe_vi(m_zh)
        if zh_key in seen_moe_zh:
            continue
        seen_moe_zh.add(zh_key)
        ex_list = []
        for ex in (d.get("e") or [])[:2]:
            ce = _clean_moe_text(ex).lstrip("如：")
            if ce:
                ex_list.append(ce)
        m_vi = ""
        if len(defs) < 2:
            t_vi, _, _, _ = _fetch_machine_translation(m_zh, "zh-TW", "vi")
            m_vi = (t_vi or "").strip()
            vi_key = _norm_moe_vi(m_vi)
            if vi_key and vi_key in seen_moe_vi:
                continue
            if vi_key:
                seen_moe_vi.add(vi_key)
        defs.append({
            "pos": _clean_moe_text(d.get("type") or "") or "MOE Đài Loan",
            "meaning_zh": m_zh,
            "meaning_vi": m_vi,
            "examples_zh": ex_list,
        })
    if not zhuyin and not defs:
        save_json_atomic(cache_file, {"missing": True})
        return None
    out = {
        "hanzi": hz,
        "zhuyin": zhuyin,
        "pinyin": pinyin,
        "definitions": defs,
        "synonyms": syn_set[:6],
        "antonyms": ant_set[:6],
    }
    save_json_atomic(cache_file, out)
    return out

def get_rich_dict_detail(did, hanzi=None):
    raw_did = str(did).strip() if did is not None else ""
    safe_did = raw_did if re.fullmatch(r"[a-zA-Z0-9_-]+", raw_did) else ""
    if not safe_did and hanzi:
        hz_q = hanzi.strip().lower()
        hz_t = to_traditional(hz_q).lower() if hz_q else ""
        matched_dict = (
            DICT_BY_HANZI.get(hz_q)
            or DICT_BY_HANZI.get(hz_t)
            or DICT_BY_HANZI.get(hz_q.replace("臺", "台"))
            or DICT_BY_HANZI.get(hz_t.replace("臺", "台"))
        )
        if matched_dict and matched_dict.get("dict_id") is not None:
            safe_did = str(matched_dict["dict_id"]).strip()

    memo_key = f"id:{safe_did}" if safe_did else (f"hz:{hanzi.strip().lower()}" if hanzi else "")
    if memo_key:
        memo_hit = _dict_lru_get(_DICT_DETAIL_MEMO, memo_key)
        if memo_hit is not None:
            return memo_hit

    cache_file = os.path.join(DICT_CACHE_DIR, f"{safe_did}.json") if safe_did else None
    data = None
    if cache_file and os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            pass

    if not data and safe_did and safe_did.isdigit() and _check_proxy_rate_limit("dict_detail", limit=60, window=60):
        try:
            ts, token = _get_remote_dict_token()

            url = f"https://zh.taiwandiary.vn/api.php?action=dict_lookup_detail&dict_id={safe_did}&ts={ts}&token={token}"
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Referer": "https://zh.taiwandiary.vn/"
            })
            resp = urllib.request.urlopen(req, timeout=4)
            res = json.loads(resp.read().decode("utf-8"))
            if res.get("success") and res.get("data"):
                data = res["data"]
                if cache_file:
                    save_json_atomic(cache_file, data)
        except Exception as e:
            print(f"Remote fetch for dict_id={safe_did} failed: {e}")

    if not data:
        word = None
        if safe_did:
            if safe_did.lstrip("-").isdigit() and int(safe_did) <= CVDICT_ID_OFFSET - 1:
                word = _cvdict_get_by_id(int(safe_did))
            else:
                word = DICT_BY_ID.get(safe_did) or next((w for w in ALL_VOCAB if str(w.get("dict_id") or w.get("vocab_id") or w.get("id")) == safe_did), None)
        if not word and hanzi:
            hz_l = hanzi.strip().lower()
            word = (
                DICT_BY_HANZI.get(hz_l)
                or DICT_BY_HANZI.get(to_traditional(hz_l).lower())
                or next((w for w in ALL_VOCAB if (w.get("hanzi") or "").lower() == hz_l), None)
                or _cvdict_lookup_exact(hanzi)
            )
        if word:
            data = dict(word)
            raw_examples = data.get("examples") or []
            mapped_examples = []
            for ex in raw_examples:
                raw_hz = ex.get("examples_hanzi") or ex.get("example_zh") or ""
                clean_hz = re.sub(r"^\[[^\]]+\]\s*", "", raw_hz)
                py = ex.get("examples_pinyin") or ex.get("example_pinyin") or ""
                vi = ex.get("examples_translation") or ex.get("example_vi") or ""
                mapped_examples.append({
                    "example_zh": clean_hz or raw_hz,
                    "example_pinyin": py,
                    "example_vi": vi
                })
            ex0 = mapped_examples[0] if mapped_examples else {}
            pos_label = data.get("part_of_speech") or "Từ vựng"
            word_src = data.get("source") or "tocfl_textbook"
            if word_src == "cvdict":
                cv_parts = [p.strip() for p in (data.get("definition") or "").split(";") if p.strip()]
                data["senses"] = [{
                    "meaning_vi": m,
                    "pos": pos_label,
                    "source": "cvdict",
                    "register": "general",
                    "example_zh": "",
                    "example_pinyin": "",
                    "example_vi": "",
                    "examples": []
                } for m in (cv_parts[:8] or [data.get("definition") or ""])]
            else:
                data["senses"] = [{
                    "meaning_vi": data.get("definition", ""),
                    "pos": pos_label,
                    "source": word_src,
                    "register": "textbook",
                    "example_zh": ex0.get("example_zh", ""),
                    "example_pinyin": ex0.get("example_pinyin", ""),
                    "example_vi": ex0.get("example_vi", ""),
                    "examples": mapped_examples
                }]
            data["sense_groups"] = [{
                "pos": pos_label,
                "senses": data["senses"]
            }]

    if data:
        raw_hz = data.get("hanzi", "")
        if "/" in raw_hz:
            parts = [p.strip() for p in raw_hz.split("/") if p.strip()]
            trad_parts = [to_traditional(p) or p for p in parts]
            trad_hz = "/".join(trad_parts) if len(set(trad_parts)) == len(parts) else raw_hz
            data["hanzi"] = trad_hz
            simp_parts = [to_simplified(p) or p for p in parts]
            simp_hz = "/".join(simp_parts)
            if simp_hz and simp_hz != trad_hz:
                data["hanzi_simplified"] = simp_hz
            else:
                data["hanzi_simplified"] = None
        else:
            trad_hz = to_traditional(raw_hz) if raw_hz else ""
            if trad_hz:
                data["hanzi"] = trad_hz
            simp_hz = data.get("hanzi_simplified") or to_simplified(trad_hz or raw_hz)
            if simp_hz and simp_hz != (trad_hz or raw_hz):
                data["hanzi_simplified"] = simp_hz
            else:
                data["hanzi_simplified"] = None

        for s in data.get("senses", []):
            if s.get("example_zh"):
                s["example_zh"] = to_traditional(s["example_zh"])
            for ex in s.get("examples", []):
                if ex.get("example_zh"):
                    ex["example_zh"] = to_traditional(ex["example_zh"])
                if ex.get("examples_hanzi"):
                    ex["examples_hanzi"] = to_traditional(ex["examples_hanzi"])
        for g in data.get("sense_groups", []):
            for s in g.get("senses", []):
                if s.get("example_zh"):
                    s["example_zh"] = to_traditional(s["example_zh"])
                for ex in s.get("examples", []):
                    if ex.get("example_zh"):
                        ex["example_zh"] = to_traditional(ex["example_zh"])
                    if ex.get("examples_hanzi"):
                        ex["examples_hanzi"] = to_traditional(ex["examples_hanzi"])

        hz = data.get("hanzi", "")
        chars_info = []
        for c in hz:
            cm = CHAR_META.get(c, {})
            chars_info.append({
                "char": c,
                "radical": cm.get("radical") or c,
                "radical_name": cm.get("radical_name") or cm.get("radical") or c,
                "stroke_count": cm.get("stroke_count"),
                "han_viet": cm.get("han_viet") or "",
                "decomposition": cm.get("decomposition") or ""
            })
        data["chars_info"] = chars_info
        if not data.get("han_viet"):
            data["han_viet"] = " ".join(c.get("han_viet", "").split(",")[0].strip() for c in chars_info if c.get("han_viet"))
        first_c = chars_info[0] if chars_info else {}
        if not data.get("radical"):
            data["radical"] = first_c.get("radical")
        if not data.get("stroke_count"):
            data["stroke_count"] = first_c.get("stroke_count")
            
        if not data.get("related"):
            hz_clean = hz.split("/")[0].strip()
            related_words = []
            seen_rel = set()
            if hz_clean:
                for w in DICT_INDEX:
                    w_hz = w.get("hanzi") or ""
                    if hz_clean in w_hz and w_hz != hz_clean:
                        seen_rel.add(norm_hz(w_hz.split("/")[0].lower()))
                        related_words.append({
                            "dict_id": w["dict_id"],
                            "hanzi": w["hanzi"],
                            "hanzi_simplified": w["hanzi_simplified"],
                            "pinyin": w["pinyin"],
                            "definition": w["first_meaning_vi"]
                        })
                related_words.sort(key=lambda r: (len(r["hanzi"]), r["hanzi"]))
                related_words = related_words[:24]
                if len(related_words) < 12:
                    related_words.extend(_cvdict_related(hz_clean, seen_rel, limit=18 - len(related_words)))
            data["related"] = related_words[:30]

        moe = _fetch_moedict(hz)
        if moe:
            if moe.get("zhuyin") and not data.get("zhuyin"):
                data["zhuyin"] = moe["zhuyin"]
            if not data.get("synonyms") and moe.get("synonyms"):
                data["synonyms"] = [{
                    "hanzi": s,
                    "hanzi_simplified": to_simplified(s) if to_simplified(s) != s else None,
                    "pinyin": _build_pinyin(s),
                    "definition": ""
                } for s in moe["synonyms"]]
            if not data.get("antonyms") and moe.get("antonyms"):
                data["antonyms"] = [{
                    "hanzi": a,
                    "hanzi_simplified": to_simplified(a) if to_simplified(a) != a else None,
                    "pinyin": _build_pinyin(a),
                    "definition": ""
                } for a in moe["antonyms"]]
            existing_sources = {s.get("source") for s in (data.get("senses") or []) if isinstance(s, dict)}
            if "moedict" not in existing_sources and moe.get("definitions"):
                def _norm_vi_key(s):
                    return re.sub(r"[\s.,;!?。，；！？]+", "", (s or "").lower())
                seen_vi_keys = {
                    _norm_vi_key(s.get("meaning_vi"))
                    for s in (data.get("senses") or [])
                    if isinstance(s, dict) and s.get("meaning_vi")
                }
                moe_senses = []
                for md in moe["definitions"][:2]:
                    m_vi = (md.get("meaning_vi") or "").strip()
                    vi_k = _norm_vi_key(m_vi)
                    if vi_k and vi_k in seen_vi_keys:
                        continue
                    if vi_k:
                        seen_vi_keys.add(vi_k)
                    ex_objs = [{
                        "example_zh": ex_zh,
                        "example_pinyin": _build_pinyin(ex_zh),
                        "example_vi": ""
                    } for ex_zh in (md.get("examples_zh") or [])]
                    moe_senses.append({
                        "meaning_vi": m_vi,
                        "meaning_zh": md.get("meaning_zh") or "",
                        "pos": md.get("pos") or "MOE Đài Loan",
                        "source": "moedict",
                        "register": "moedict",
                        "example_zh": ex_objs[0]["example_zh"] if ex_objs else "",
                        "example_pinyin": ex_objs[0]["example_pinyin"] if ex_objs else "",
                        "example_vi": "",
                        "examples": ex_objs,
                    })
                if moe_senses:
                    data.setdefault("senses", []).extend(moe_senses)
                    data.setdefault("sense_groups", []).append({
                        "pos": "Từ điển MOE (Đài Loan)",
                        "senses": moe_senses
                    })

        if memo_key:
            _dict_lru_set(_DICT_DETAIL_MEMO, memo_key, data, limit=512)

    return data

_OFFLINE_CACHE_LOCK = threading.Lock()
_OFFLINE_FILE_CACHE = {}
_OFFLINE_BUNDLE_JSON = None
_OFFLINE_BUNDLE_GZ = None

def get_offline_bundle_data(bundle_type=None, curriculum_id=None):
    global _OFFLINE_BUNDLE_JSON, _OFFLINE_BUNDLE_GZ

    b_type = str(bundle_type).strip() if bundle_type is not None else ""
    cid = str(curriculum_id).strip() if curriculum_id is not None else ""
    explicit_target = bool(b_type or cid)

    if b_type == "core":
        fn = "offline_core.json"
    elif b_type:
        return None, None
    elif cid:
        if not re.fullmatch(r"[0-9]+", cid):
            return None, None
        fn = f"offline_curriculum_{cid}.json"
    else:
        fn = "offline_bundle.json"

    p_gz = os.path.join(DATA_DIR, fn + ".gz")
    p_raw = os.path.join(DATA_DIR, fn)

    if os.path.exists(p_raw) and os.path.exists(p_gz):
        mt = os.path.getmtime(p_gz)
        with _OFFLINE_CACHE_LOCK:
            cached = _OFFLINE_FILE_CACHE.get(fn)
            if cached and cached[0] == mt:
                return cached[1], cached[2]
            with open(p_raw, "r", encoding="utf-8") as f:
                j = f.read()
            with open(p_gz, "rb") as f:
                gz = f.read()
            _OFFLINE_FILE_CACHE[fn] = (mt, j, gz)
            return j, gz

    if explicit_target:
        return None, None

    with _OFFLINE_CACHE_LOCK:
        if _OFFLINE_BUNDLE_JSON is None:
            bundle = {
                "version": "3.1.41",
                "curriculums": CURRICULUMS,
                "books": BOOKS,
                "lessons": LESSONS,
                "lesson_vocab": LESSON_VOCAB,
                "lesson_contents": LESSON_CONTENTS,
                "grammar": GRAMMAR,
                "radicals": RADICALS,
                "measure_words": MEASURE_WORDS,
                "dict_tags": DICT_TAGS,
                "tag_vocab": TAG_VOCAB,
                "shadowing_topics": SHADOWING_TOPICS,
                "char_meta": CHAR_META,
                "char_decomp": load_json("char_decomp.json", {})
            }
            _OFFLINE_BUNDLE_JSON = json.dumps(bundle, ensure_ascii=False)
            _OFFLINE_BUNDLE_GZ = gzip.compress(_OFFLINE_BUNDLE_JSON.encode("utf-8"), compresslevel=6)
        return _OFFLINE_BUNDLE_JSON, _OFFLINE_BUNDLE_GZ

@app.route("/api/offline_bundle", methods=["GET"])
@app.route("/api/offline-bundle", methods=["GET"])
def api_offline_bundle():
    b_type = request.args.get("type", "")
    cid = request.args.get("curriculum_id", "")
    bundle_json, bundle_gz = get_offline_bundle_data(bundle_type=b_type, curriculum_id=cid)
    if bundle_json is None or bundle_gz is None:
        return jsonify({"success": False, "message": "Offline bundle not found"}), 404
    accept_encoding = request.headers.get("Accept-Encoding", "")
    if "gzip" in accept_encoding:
        resp = Response(bundle_gz, mimetype="application/json")
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Vary"] = "Accept-Encoding"
        resp.headers["Cache-Control"] = "public, max-age=86400"
        resp.headers["Access-Control-Allow-Origin"] = "*"
        return resp
    resp = Response(bundle_json, mimetype="application/json")
    resp.headers["Vary"] = "Accept-Encoding"
    resp.headers["Cache-Control"] = "public, max-age=86400"
    resp.headers["Access-Control-Allow-Origin"] = "*"
    return resp

_ALL_DICTATION_JSON = json.dumps({
    "success": True,
    "data": [
        it
        for items in LESSON_CONTENTS.values()
        if isinstance(items, list)
        for it in items
        if isinstance(it, dict) and it.get("type") in ("dialogue", "paragraph", "passage", "lesson_text")
    ]
}, ensure_ascii=False)

@app.route("/api.php", methods=["GET", "POST"])
def api_php():
    action = request.args.get("action") or request.form.get("action") or ""
    if action in ("get_offline_bundle", "offline_bundle"):
        return api_offline_bundle()
    elif action == "get_curriculum_types":
        return jsonify(CURRICULUMS)
    elif action == "get_books":
        cid = request.args.get("curriculum_id")
        if cid:
            try:
                cid = int(cid)
                return jsonify([b for b in BOOKS if b.get("curriculum_type_id") == cid])
            except ValueError:
                pass
        return jsonify(BOOKS)
    elif action == "get_lessons":
        bid = request.args.get("book_id")
        if bid:
            try:
                bid = int(bid)
                return jsonify([l for l in LESSONS if l.get("book_id") == bid])
            except ValueError:
                pass
        return jsonify(LESSONS)
    elif action == "get_lesson_topics":
        topics = sorted({l.get("topic") for l in LESSONS if l.get("topic")})
        return jsonify(topics)
    elif action == "get_lessons_by_topic":
        topic = request.args.get("topic") or ""
        return jsonify([l for l in LESSONS if l.get("topic") == topic])
    elif action == "get_lesson_review":
        lid = str(request.args.get("lesson_id") or "").strip()
        lesson_obj = next((l for l in LESSONS if str(l.get("lesson_id")) == lid), None)
        grammar_list = []
        if lesson_obj and GRAMMAR_TAGS:
            book_short = (lesson_obj.get("book_name") or "").split("|")[0].strip()
            lesson_colon = (lesson_obj.get("lesson") or "").replace(" - ", ": ", 1).strip()
            target_tag_name = f"{book_short} - {lesson_colon}" if book_short else lesson_colon
            matched_tag = next(
                (t for t in GRAMMAR_TAGS.values() if t.get("tag_type") == "topic" and t.get("tag_name") == target_tag_name),
                None
            )
            if not matched_tag and lesson_colon:
                matched_tag = next(
                    (t for t in GRAMMAR_TAGS.values() if t.get("tag_type") == "topic" and lesson_colon in (t.get("tag_name") or "")),
                    None
                )
            if matched_tag:
                for gid in matched_tag.get("grammar_ids", []):
                    g = GRAMMAR_BY_ID.get(gid)
                    if g:
                        exs = g.get("examples") or []
                        grammar_list.append({
                            "grammar_id": g.get("grammar_id"),
                            "pattern_zh": g.get("pattern_zh") or "",
                            "pattern_pinyin": g.get("pattern_pinyin") or "",
                            "title_vi": g.get("title_vi") or "",
                            "example": exs[0] if exs else None
                        })
        raw_vocabs = LESSON_VOCAB.get(lid, []) if lid else []
        contents_text = "\n".join(c.get("content", "") for c in LESSON_CONTENTS.get(lid, []) if isinstance(c, dict))
        picked_vocabs = []
        if contents_text and raw_vocabs:
            for v in raw_vocabs:
                hz = (v.get("hanzi") or "").split("/")[0].strip()
                if hz and hz in contents_text:
                    picked_vocabs.append(v)
                    if len(picked_vocabs) >= 12:
                        break
        if not picked_vocabs and raw_vocabs:
            picked_vocabs = raw_vocabs[:12]
        vocab_list = [
            {
                "dict_id": v.get("dict_id") or v.get("vocab_id") or v.get("id") or 0,
                "vocab_id": v.get("vocab_id") or v.get("dict_id") or v.get("id") or 0,
                "hanzi": v.get("hanzi") or "",
                "pinyin": v.get("pinyin") or "",
                "definition": v.get("definition") or v.get("first_meaning_vi") or ""
            }
            for v in picked_vocabs if isinstance(v, dict)
        ]
        return jsonify({"success": True, "data": {"grammar": grammar_list, "vocab": vocab_list}})
    elif action == "get_vocabularies":
        lid = request.args.get("lesson_id")
        if lid and str(lid) not in ("0", "", "all"):
            return jsonify(LESSON_VOCAB.get(str(lid), []))
        return jsonify(ALL_VOCAB)
    elif action == "get_lesson_contents":
        lid = request.args.get("lesson_id")
        return jsonify({"success": True, "data": LESSON_CONTENTS.get(str(lid), []) if lid else []})
    elif action == "get_all_dictation_contents":
        resp = Response(_ALL_DICTATION_JSON, mimetype="application/json")
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp
    elif action == "get_dict_tags":
        cat = request.args.get("category")
        tags = [t for t in DICT_TAGS if t.get("category") == cat] if cat else DICT_TAGS
        return jsonify({"success": True, "data": tags})
    elif action in ("get_vocab_by_tag", "get_tag_vocab"):
        tid = request.args.get("tag_id")
        return jsonify({"success": True, "data": TAG_VOCAB.get(str(tid), []) if tid else []})
    elif action in ("get_vocab_by_tocfl_band", "get_tocfl_vocab"):
        band = request.args.get("band") or request.args.get("level")
        try:
            b_val = int(band)
            data = TOCFL_VOCAB.get(b_val, [])
            resp = jsonify({"success": True, "data": data, "total": len(data), "band": b_val})
            resp.headers["Cache-Control"] = "public, max-age=3600"
            return resp
        except (ValueError, TypeError):
            return jsonify({"success": False, "message": "Invalid band", "data": []})
    elif action == "get_char_meta":
        chars = request.args.get("chars") or request.args.get("char") or ""
        chars_res = {}
        for c in chars:
            if c in CHAR_META:
                chars_res[c] = CHAR_META[c]
        return jsonify({"success": True, "data": chars_res})
    elif action == "get_vocab_contexts":
        req_did = str(request.args.get("dict_id") or "").strip()
        req_vid = str(request.args.get("vocab_id") or request.args.get("id") or "").strip()
        req_lid = str(request.args.get("lesson_id") or "").strip()
        word = None
        if req_lid and req_lid in LESSON_VOCAB:
            if req_vid:
                word = next((w for w in LESSON_VOCAB[req_lid] if str(w.get("vocab_id") or w.get("id") or "") == req_vid), None)
            if not word and (req_did or req_vid):
                tgt = req_did or req_vid
                word = next((w for w in LESSON_VOCAB[req_lid] if str(w.get("dict_id") or "") == tgt), None)
        if not word:
            if req_vid:
                word = ALL_VOCAB_BY_VID.get(req_vid) or ALL_VOCAB_BY_ID.get(req_vid)
            elif req_did:
                word = ALL_VOCAB_BY_DID.get(req_did) or ALL_VOCAB_BY_ID.get(req_did)
        contexts = []
        if word and word.get("hanzi"):
            hz_parts = [p.strip() for p in re.split(r"[/,、()（）\s…·，]+", word["hanzi"]) if p.strip()]
            defn_kw = _ctx_vi_kw(word.get("definition") or "")
            pref_lid = req_lid or str(word.get("lesson_id") or "").strip()
            pref_bid = str((LESSON_INFO_BY_ID.get(pref_lid) or {}).get("book_id") or word.get("book_id") or "").strip()

            def _lid_rank(item):
                lid_k = str(item[0])
                bid_k = str((LESSON_INFO_BY_ID.get(lid_k) or {}).get("book_id") or "")
                prio = 0 if (pref_lid and lid_k == pref_lid) else (1 if (pref_bid and bid_k == pref_bid) else 2)
                return (prio, int(lid_k) if lid_k.isdigit() else 99999)

            for lid, clist in sorted(LESSON_CONTENTS.items(), key=_lid_rank):
                if not isinstance(clist, list):
                    continue
                l_info = LESSON_INFO_BY_ID.get(str(lid), {})
                short_book = (l_info.get("book_name") or "").split("|")[0].strip()
                short_lesson = (l_info.get("lesson") or f"Bài {lid}").split("-")[0].strip()
                for c in clist:
                    c_lines = [ln.strip() for ln in (c.get("content") or "").split("\n") if ln.strip()]
                    v_lines = [ln.strip() for ln in (c.get("vietnamese") or "").split("\n") if ln.strip()]
                    aligned_vi = (len(c_lines) == len(v_lines))
                    matched_rows = []
                    hl_set = []
                    seen_lines = set()
                    for idx_ln, ln in enumerate(c_lines):
                        if ln in seen_lines:
                            continue
                        tokens = _ctx_match_line(ln, hz_parts, defn_kw)
                        if not tokens:
                            continue
                        seen_lines.add(ln)
                        for tk in tokens:
                            if tk not in hl_set:
                                hl_set.append(tk)
                        row = {"line": ln}
                        if aligned_vi and idx_ln < len(v_lines):
                            row["vi"] = v_lines[idx_ln]
                        matched_rows.append(row)
                        if len(matched_rows) >= 2:
                            break
                    if matched_rows:
                        opt = (c.get("dropdown_option") or "").strip()
                        title_parts = [p for p in (short_book, short_lesson, opt) if p]
                        contexts.append({
                            "hanzi": hz_parts[0] if hz_parts else "",
                            "hl_tokens": hl_set,
                            "title": " · ".join(title_parts) if title_parts else f"Bài {lid}",
                            "lesson_title": opt or short_lesson,
                            "book_id": c.get("book_id") or l_info.get("book_id"),
                            "lesson_id": c.get("lesson_id") or lid,
                            "content_id": c.get("content_id") or c.get("id"),
                            "lines": matched_rows
                        })
                        if len(contexts) >= 3:
                            break
                if len(contexts) >= 3:
                    break
        return jsonify({"success": True, "data": contexts})
    elif action == "get_grammar_tags":
        tag_type = request.args.get("tag_type")
        if GRAMMAR_TAGS:
            tags_list = list(GRAMMAR_TAGS.values())
            if tag_type:
                tags_list = [t for t in tags_list if t.get("tag_type") == tag_type]
            tags_list.sort(key=lambda t: t.get("sort_order", 0))
            data = [
                {
                    "tag_id": t["tag_id"],
                    "tag_type": t.get("tag_type"),
                    "tag_name": t.get("tag_name"),
                    "sort_order": t.get("sort_order", 0),
                    "grammar_count": t.get("grammar_count", len(t.get("grammar_ids", [])))
                }
                for t in tags_list
            ]
        elif tag_type == "top_n":
            data = [
                {"tag_id": 6, "tag_type": "top_n", "tag_name": "Top 10 hay dùng", "sort_order": 1, "grammar_count": 10},
                {"tag_id": 7, "tag_type": "top_n", "tag_name": "Top 20 hay dùng", "sort_order": 2, "grammar_count": 20},
                {"tag_id": 8, "tag_type": "top_n", "tag_name": "Top 50 hay dùng", "sort_order": 3, "grammar_count": 50}
            ]
        else:
            data = [
                {"tag_id": 9, "tag_type": "curriculum", "tag_name": "TBCL Chính thức (Đài Loan)", "sort_order": 0, "grammar_count": 495},
                {"tag_id": 1, "tag_type": "curriculum", "tag_name": "Giáo trình Đương Đại 1", "sort_order": 1, "grammar_count": 3},
                {"tag_id": 2, "tag_type": "curriculum", "tag_name": "Giáo trình Đương Đại 2", "sort_order": 2, "grammar_count": 2},
                {"tag_id": 12, "tag_type": "curriculum", "tag_name": "Giáo trình Thời Đại 2", "sort_order": 3, "grammar_count": 48},
                {"tag_id": 29, "tag_type": "curriculum", "tag_name": "Giáo trình Đương Đại 4", "sort_order": 5, "grammar_count": 43},
                {"tag_id": 42, "tag_type": "curriculum", "tag_name": "Giáo trình Đương Đại 5", "sort_order": 6, "grammar_count": 34}
            ]
        return jsonify({"success": True, "data": data})
    elif action == "get_grammar_list":
        band = request.args.get("band")
        search = request.args.get("search", "").strip().lower()
        tag_id = request.args.get("tag_id")
        try:
            page = max(1, int(request.args.get("page", 1)))
        except (ValueError, TypeError):
            page = 1
        try:
            page_size = max(1, min(100, int(request.args.get("page_size", 10))))
        except (ValueError, TypeError):
            page_size = 10
        res = GRAMMAR
        if tag_id:
            try:
                tid_str = str(int(tag_id))
                if GRAMMAR_TAGS and tid_str in GRAMMAR_TAGS:
                    target_ids = GRAMMAR_TAGS[tid_str].get("grammar_ids", [])
                    res = [GRAMMAR_BY_ID[gid] for gid in target_ids if gid in GRAMMAR_BY_ID]
                else:
                    tid = int(tag_id)
                    if tid == 6: res = res[:10]
                    elif tid == 7: res = res[:20]
                    elif tid == 8: res = res[:50]
                    else: res = []
            except ValueError:
                pass
        if band:
            try:
                b_val = int(band)
                res = [g for g in res if g.get("tocfl_band") == b_val]
            except ValueError:
                pass
        if search:
            s_trad = to_traditional(search).lower()
            s_simp = to_simplified(search).lower()
            s_vn = remove_vn_tones(search)
            s_py = clean_pinyin_search(search)
            res = [
                g for g in res
                if search in (g.get("pattern_zh") or "").lower()
                or s_trad in (g.get("pattern_zh") or "").lower()
                or s_simp in (g.get("pattern_zh") or "").lower()
                or (s_py and s_py in clean_pinyin_search(g.get("pattern_pinyin") or ""))
                or s_vn in remove_vn_tones(g.get("title_vi") or "")
            ]
        total = len(res)
        start = (page - 1) * page_size
        return jsonify({"success": True, "data": res[start:start+page_size], "total": total})
    elif action == "search_grammar":
        q = (request.args.get("q") or request.args.get("search") or "").strip().lower()
        if not q:
            return jsonify({"success": True, "data": []})
        q_trad = to_traditional(q).lower()
        q_simp = to_simplified(q).lower()
        q_terms = {q, q_trad, q_simp} - {""}
        matches = []
        for g in GRAMMAR:
            pat = (g.get("pattern_zh") or "").lower()
            py = (g.get("pattern_pinyin") or "").lower()
            title = (g.get("title_vi") or "").lower()
            exp = (g.get("explanation_vi") or "").lower()
            if any(t in pat or t in py or t in title or t in exp for t in q_terms):
                matches.append(g)
                if len(matches) >= 20:
                    break
        return jsonify({"success": True, "data": matches, "total": len(matches)})
    elif action == "get_grammar_contexts":
        gid_raw = request.args.get("grammar_id") or request.args.get("id")
        try:
            g = GRAMMAR_BY_ID.get(int(gid_raw))
        except (ValueError, TypeError):
            g = None
        contexts = []
        if g and g.get("pattern_zh"):
            pat = g["pattern_zh"]
            parts = [p.strip() for p in re.split(r'(?:\.{2,}|…+|～|~|/|（|）|\(|\)|\s)+', pat) if p.strip()]
            if parts:
                for lid, clist in LESSON_CONTENTS.items():
                    if not isinstance(clist, list):
                        continue
                    for c in clist:
                        if not isinstance(c, dict):
                            continue
                        content_lines = [line.strip() for line in (c.get("content") or "").split("\n") if line.strip()]
                        vi_lines = [line.strip() for line in (c.get("vietnamese") or "").split("\n")]
                        matched = []
                        for idx, line in enumerate(content_lines):
                            pos = 0
                            ok = True
                            for p in parts:
                                found = line.find(p, pos)
                                if found == -1:
                                    ok = False
                                    break
                                pos = found + len(p)
                            if ok:
                                vi_txt = vi_lines[idx] if idx < len(vi_lines) else ""
                                matched.append({"line": line, "vi": vi_txt})
                                if len(matched) >= 3:
                                    break
                        if matched:
                            contexts.append({
                                "title": c.get("dropdown_option") or c.get("title") or f"Bài {lid}",
                                "lesson_title": c.get("dropdown_option") or f"Bài {lid}",
                                "book_id": c.get("book_id"),
                                "lesson_id": c.get("lesson_id") or lid,
                                "content_id": c.get("content_id") or c.get("id"),
                                "lines": matched
                            })
                            if len(contexts) >= 5:
                                break
                    if len(contexts) >= 5:
                        break
        return jsonify({"success": True, "data": contexts})
    elif action in ("grammar_detail", "get_grammar_detail"):
        gid = request.args.get("grammar_id") or request.args.get("id")
        item = next((g for g in GRAMMAR if str(g.get("grammar_id") or g.get("id")) == str(gid)), None)
        return jsonify({"success": True if item else False, "data": item})
    elif action in ("get_grammar_by_ids", "get_grammar_bookmarks"):
        ids_param = request.args.get("ids") or request.args.get("grammar_ids") or ""
        if not ids_param and request.is_json:
            payload = request.get_json(silent=True) or {}
            ids_param = payload.get("ids") or payload.get("grammar_ids") or []
        if isinstance(ids_param, str):
            id_list = [s.strip() for s in ids_param.split(",") if s.strip()]
        elif isinstance(ids_param, list):
            id_list = [str(s) for s in ids_param if s]
        else:
            id_list = []
        results = []
        for gid_str in id_list:
            try:
                gid = int(gid_str)
                item = GRAMMAR_BY_ID.get(gid)
                if item:
                    results.append(item)
            except ValueError:
                pass
        return jsonify({"success": True, "data": results, "total": len(results)})
    elif action in ("grammar_bookmark_toggle", "grammar_bookmark_remove", "grammar_bookmark_clear"):
        return jsonify({"success": True, "message": "OK"})
    elif action == "get_radicals":
        strokes = request.args.get("strokes")
        search = request.args.get("search", "").strip().lower()
        res = RADICALS
        if strokes:
            try:
                s_val = int(strokes)
                res = [r for r in res if r.get("strokes") == s_val]
            except ValueError:
                pass
        if search:
            s_vn = remove_vn_tones(search)
            s_py = clean_pinyin_search(search)
            res = [
                r for r in res
                if search in (r.get("radical") or "").lower()
                or (s_py and s_py in clean_pinyin_search(r.get("pinyin") or ""))
                or s_vn in remove_vn_tones(r.get("hanviet") or "")
                or s_vn in remove_vn_tones(r.get("meaning_vi") or "")
            ]
        return jsonify({"success": True, "data": res})
    elif action == "get_measure_words":
        group_id = request.args.get("group")
        groups = MEASURE_WORDS.get("groups", [])
        words = MEASURE_WORDS.get("words", [])
        if group_id:
            words = [w for w in words if w.get("group_id") == group_id]
        return jsonify({"success": True, "groups": groups, "words": words})
    elif action in ("get_words_by_ids", "get_vocab_by_ids"):
        ids_param = request.args.get("ids") or request.args.get("dict_ids") or ""
        if not ids_param and request.is_json:
            payload = request.get_json(silent=True) or {}
            ids_param = payload.get("ids") or payload.get("dict_ids") or []
        if isinstance(ids_param, str):
            id_list = [s.strip() for s in ids_param.split(",") if s.strip()]
        elif isinstance(ids_param, list):
            id_list = [str(s) for s in ids_param if s]
        else:
            id_list = []

        id_list = id_list[:50]
        results = []
        for did_str in id_list:
            did_key = str(did_str).strip()
            item = DICT_BY_ID.get(did_key)
            if item:
                results.append(item)
        return jsonify({"success": True, "data": results, "items": results, "words": results})
    elif action in ("notebook_group_list", "get_notebook_groups"):
        return jsonify({"success": True, "groups": [{"id": 1, "name": "Từ vựng yêu thích", "words": []}], "data": [{"id": 1, "name": "Từ vựng yêu thích", "words": []}]})
    elif action in ("notebook_group_create", "notebook_group_delete", "notebook_add", "notebook_group_add_word", "notebook_group_remove_word", "notebook_remove_word"):
        return jsonify({"success": True, "message": "OK"})
    elif action in ("notebook_group_words", "get_saved_vocab"):
        return jsonify({"success": True, "data": [], "items": [], "words": []})
    elif action == "get_shadowing_topics":
        return jsonify({"success": True, "data": SHADOWING_TOPICS})
    elif action in ("get_shadowing_videos", "get_top_shadowing_videos"):
        topic = request.args.get("topic")
        counts = _read_shadowing_counts()
        res = [
            dict(v, play_count=counts.get(str(v.get("id")), int(v.get("play_count") or 0)))
            for v in SHADOWING_VIDEOS
            if not topic or v.get("topic") == topic
        ]
        if action == "get_top_shadowing_videos":
            res.sort(key=lambda v: int(v.get("play_count") or 0), reverse=True)
        limit_str = request.args.get("limit")
        if limit_str:
            try:
                res = res[:max(0, int(limit_str))]
            except ValueError:
                pass
        elif action == "get_top_shadowing_videos":
            res = res[:8]
        return jsonify({"success": True, "data": res, "total": len(res)})
    elif action == "bump_shadowing_video":
        global _BUMP_COOLDOWN
        data = request.get_json(silent=True) or {}
        vid = data.get("id") or request.args.get("id") or request.form.get("id")
        if vid is not None and str(vid) in _SHADOWING_BASE_COUNTS:
            client_ip = _get_client_ip()
            now = time.time()
            key = f"{client_ip}:{vid}"
            with _SHADOWING_LOCK:
                if key in _BUMP_COOLDOWN and (now - _BUMP_COOLDOWN[key]) < 30:
                    counts = _read_shadowing_counts()
                    return jsonify({"success": True, "play_count": counts.get(str(vid), _SHADOWING_BASE_COUNTS[str(vid)])})
                _BUMP_COOLDOWN[key] = now
                if len(_BUMP_COOLDOWN) > 5000:
                    cutoff = now - 60
                    _BUMP_COOLDOWN = {k: ts for k, ts in _BUMP_COOLDOWN.items() if ts > cutoff}
            new_count = _bump_shadowing_count(vid)
            return jsonify({"success": True, "play_count": new_count})
        return jsonify({"success": True, "data": []})
    elif action == "get_shadowing_video":
        vid = request.args.get("id")
        safe_vid = re.sub(r"[^a-zA-Z0-9_-]", "", str(vid or ""))
        if safe_vid:
            cache_dir = os.path.join(DATA_DIR, "shadowing_cache")
            cache_file = os.path.join(cache_dir, f"{safe_vid}.json")
            if os.path.exists(cache_file):
                try:
                    with open(cache_file, "r", encoding="utf-8") as f:
                        return jsonify(json.load(f))
                except Exception:
                    pass
            if _check_proxy_rate_limit("shadowing_video", limit=60, window=60):
                try:
                    url = f"https://zh.taiwandiary.vn/api.php?action=get_shadowing_video&id={safe_vid}"
                    req = urllib.request.Request(url, headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                        "Referer": "https://zh.taiwandiary.vn/"
                    })
                    with urllib.request.urlopen(req, timeout=5) as resp:
                        remote_data = json.loads(resp.read().decode("utf-8"))
                    if remote_data.get("success") and remote_data.get("data"):
                        os.makedirs(cache_dir, exist_ok=True)
                        save_json_atomic(cache_file, remote_data)
                        return jsonify(remote_data)
                except Exception:
                    pass
        v_local = next((v for v in SHADOWING_VIDEOS if str(v.get("id")) == str(vid)), None)
        return jsonify({"success": True if v_local else False, "data": v_local or {}})
    elif action == "dict_search_token":
        ts = int(time.time())
        token = hashlib.sha256(f"dict_token_{ts}".encode()).hexdigest()[:16]
        return jsonify({"success": True, "ts": ts, "token": token})
    elif action in ("translate_zh", "translate"):
        q = (request.args.get("q") or request.form.get("q") or request.args.get("text") or request.form.get("text") or "").strip()
        if not q:
            return jsonify({"success": False, "message": "Missing text", "data": None})
        if len(q) > 500:
            return jsonify({"success": False, "message": "Text too long (max 500 chars)", "data": None}), 400
        if not _check_proxy_rate_limit("translate", limit=60, window=60):
            return jsonify({"success": False, "message": "Too many requests", "data": None}), 429
        res = translate_chinese_to_vi(q)
        if res:
            return jsonify({"success": True, "data": res})
        return jsonify({"success": False, "message": "Translation unavailable", "data": None})
    elif action == "lookup_hanzi":
        q = (request.args.get("q") or request.args.get("keyword") or "").strip()
        if not q:
            return jsonify({"success": True, "data": None})
        if len(q) > 500:
            return jsonify({"success": False, "message": "Query too long (max 500 chars)", "data": None}), 400
        
        q_raw = q.lower()
        q_trad = to_traditional(q_raw)
        
        def _norm_hz(s):
            return (s or "").replace("臺", "台")

        q_norm = _norm_hz(q_raw)
        q_trad_norm = _norm_hz(q_trad)
        
        # 1. Exact match in local DICT_INDEX / ALL_VOCAB (O(1) dict lookup)
        match_item = (
            DICT_BY_HANZI.get(q_raw)
            or DICT_BY_HANZI.get(q_trad)
            or DICT_BY_HANZI.get(q_norm)
            or DICT_BY_HANZI.get(q_trad_norm)
        )
        
        if match_item:
            defn = match_item.get("definition") or match_item.get("first_meaning_vi") or ""
            return jsonify({
                "success": True,
                "data": {
                    "dict_id": match_item["dict_id"],
                    "hanzi": match_item["hanzi"],
                    "pinyin": match_item["pinyin"],
                    "definition": defn,
                    "first_meaning_vi": match_item.get("first_meaning_vi") or defn,
                    "part_of_speech": match_item.get("part_of_speech") or "Từ vựng",
                    "tocfl_band": match_item.get("tocfl_band"),
                    "examples": match_item.get("examples") or []
                }
            })
            
        # 2. Check local dict_cache
        cache_key = hashlib.md5(f"lookup_hz_{q_trad}".encode("utf-8")).hexdigest()
        cache_file = os.path.join(DICT_CACHE_DIR, f"{cache_key}.json")
        if os.path.exists(cache_file):
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    cached_data = json.load(f)
                    if cached_data:
                        return jsonify({"success": True, "data": cached_data})
            except Exception:
                pass

        # 2.5 Check local CN_VI_DICT (12,223 words)
        d_item = CN_VI_DICT.get(q_raw) or CN_VI_DICT.get(q_trad) or CN_VI_DICT.get(q)
        if d_item and isinstance(d_item, dict) and d_item.get("vi"):
            return jsonify({
                "success": True,
                "data": {
                    "dict_id": None,
                    "hanzi": q_trad or q,
                    "pinyin": d_item.get("py") or "",
                    "definition": d_item.get("vi"),
                    "first_meaning_vi": d_item.get("vi"),
                    "part_of_speech": "Từ vựng",
                    "tocfl_band": None,
                    "examples": []
                }
            })

        # 2.6 Check CVDICT SQLite (122k+ entries)
        cv_item = _cvdict_lookup_exact(q)
        if cv_item:
            return jsonify({
                "success": True,
                "data": {
                    "dict_id": cv_item["dict_id"],
                    "hanzi": cv_item["hanzi"],
                    "pinyin": cv_item["pinyin"],
                    "definition": cv_item["definition"],
                    "first_meaning_vi": cv_item["first_meaning_vi"],
                    "part_of_speech": "Từ vựng",
                    "tocfl_band": None,
                    "examples": []
                }
            })
        
        # 3. Fallback to remote API
        if _check_proxy_rate_limit("lookup_hanzi", limit=60, window=60):
            try:
                req_url = f"https://zh.taiwandiary.vn/api.php?action=lookup_hanzi&q={urllib.parse.quote(q_trad or q)}"
                req = urllib.request.Request(req_url, headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                    "Referer": "https://zh.taiwandiary.vn/"
                })
                resp = urllib.request.urlopen(req, timeout=3.5)
                res = json.loads(resp.read().decode("utf-8"))
                if res.get("success") and res.get("data"):
                    data = res["data"]
                    save_json_atomic(cache_file, data)
                    return jsonify({"success": True, "data": data})
            except Exception as e:
                print(f"Remote lookup_hanzi fetch error for {q}: {e}")
            
        # 4. Partial fallback search in local DICT_INDEX
        for it in DICT_INDEX:
            hz = it["hanzi"].lower()
            if hz.startswith(q_raw) or hz.startswith(q_trad):
                defn = it.get("definition") or it.get("first_meaning_vi") or ""
                return jsonify({
                    "success": True,
                    "data": {
                        "dict_id": it["dict_id"],
                        "hanzi": it["hanzi"],
                        "pinyin": it["pinyin"],
                        "definition": defn,
                        "first_meaning_vi": it.get("first_meaning_vi") or defn,
                        "part_of_speech": it.get("part_of_speech") or "Từ vựng",
                        "tocfl_band": it.get("tocfl_band"),
                        "examples": it.get("examples") or []
                    }
                })

        return jsonify({"success": True, "data": None})

    elif action == "dict_lookup_search":
        q = (request.args.get("q") or request.args.get("keyword") or "").strip()
        if not q:
            return jsonify({"success": True, "data": []})
        if len(q) > 1500:
            return jsonify({"success": False, "data": [], "message": "Query too long (max 1500 chars)"}), 400
        
        q_raw = q.lower()
        cached_search = _dict_lru_get(_DICT_SEARCH_CACHE, q_raw)
        if cached_search is not None:
            return jsonify(cached_search)

        is_vn = bool(VN_DIACRITICS_RE.search(q_raw))
        q_trad = to_traditional(q_raw)
        q_simp = to_simplified(q_raw)
        q_py = clean_pinyin_search(q_raw)
        q_vn = remove_vn_tones(q_raw)
        q_norm = norm_hz(q_raw)
        q_raw_word_re = re.compile(r"\b" + re.escape(q_raw) + r"\b") if is_vn else None
        q_vn_word_re = re.compile(r"\b" + re.escape(q_vn) + r"\b") if not is_vn else None

        matches = []
        for item in DICT_INDEX:
            score = 999
            hz = item["hz_l"]
            simp = item["simp_l"]
            py = item["py_l"]
            py_c = item["pinyin_clean"]
            defn = item["defn_l"]
            defn_c = item["vn_clean"]
            variants = item["variants"] or [hz]
            simp_variants = item["simp_variants"] or [simp]
            norm_variants = item["norm_variants"] or [item["norm_hz_l"]]

            # 1. Exact Hanzi match (Traditional, Simplified, variants, normalized 台/臺)
            if (q_raw in variants or q_trad in variants or q_simp in simp_variants or
                q_norm in norm_variants or hz == q_raw or simp == q_raw or hz == q_trad or
                item["norm_hz_l"] == q_norm):
                score = 0
            # 2. Hanzi starts with
            elif (hz.startswith(q_raw) or simp.startswith(q_raw) or hz.startswith(q_trad) or
                  any(v.startswith(q_raw) or v.startswith(q_trad) for v in variants)):
                score = 10 + item["hz_len"]
            # 3. Hanzi contains
            elif q_raw in hz or q_raw in simp or q_trad in hz or any(q_raw in v for v in variants):
                score = 20 + item["hz_len"]
            else:
                if is_vn:
                    # Bỏ qua sớm phần lớn mục từ bằng phép kiểm tra chuỗi C trước khi chạy regex/vòng lặp
                    if q_raw in defn or "(" in defn or "[" in defn:
                        core_list = item["core_meanings"]
                        first_c = item["first_core"]
                        if first_c == q_raw or any(m == q_raw for m in core_list):
                            score = 1
                        elif any(m.startswith(q_raw + " ") for m in core_list):
                            score = 4
                        elif any(m.endswith(" " + q_raw) for m in core_list):
                            score = 5
                        elif any(q_raw_word_re.search(m) for m in core_list):
                            score = 8
                        elif q_raw in defn and q_raw_word_re.search(defn):
                            score = 15
                        elif q_raw in defn:
                            score = 25
                else:
                    has_py_sub = bool(q_py and q_py in py_c)
                    has_vn_sub = bool(q_vn in defn_c or "(" in defn or "[" in defn)
                    if has_py_sub or has_vn_sub:
                        core_list_c = item["core_meanings_clean"]
                        first_c_clean = item["first_core_clean"]
                        if py == q_raw or (q_py and py_c == q_py):
                            score = 2
                        elif has_vn_sub and (first_c_clean == q_vn or any(m == q_vn for m in core_list_c)):
                            score = 3
                        elif has_py_sub and len(q_py) >= 2 and py_c.startswith(q_py):
                            score = 6 + len(py_c)
                        elif has_vn_sub and any(m.startswith(q_vn + " ") for m in core_list_c):
                            score = 7
                        elif has_vn_sub and any(m.endswith(" " + q_vn) for m in core_list_c):
                            score = 8
                        elif has_vn_sub and any(q_vn_word_re.search(m) for m in core_list_c):
                            score = 11
                        elif has_py_sub and len(q_py) >= 2 and any(s.startswith(q_py) for s in item["pinyin_syllables"]):
                            score = 16 + len(py_c)
                        elif q_vn in defn_c and q_vn_word_re.search(defn_c):
                            score = 20
                        elif q_vn in defn_c:
                            score = 30

            if score < 999:
                band = item["tocfl_band"] or 99
                # Ưu tiên: Điểm khớp (score) -> Cấp độ từ phổ biến (TOCFL Band 1-3 trước Band 5-6) -> Độ dài nghĩa ngắn gọn
                matches.append((score, band, item["first_core_len"], -item["ex_len"], item["hz_len"], item["norm_base"], item))

        matches.sort(key=lambda x: (x[0], x[1], x[2], x[3], x[4]))

        # Deduplicate kết quả theo chữ Hán cơ bản (loại bỏ từ trùng lặp dạng 週末 và 週末/周末)
        dedup_items = []
        seen_base = set()
        for m in matches:
            norm_b = m[5]
            if norm_b in seen_base:
                continue
            seen_base.add(norm_b)
            dedup_items.append(m[6])
            if len(dedup_items) >= 20:
                break

        has_exact_hit = any(m[0] in (0, 1) for m in matches)
        is_sentence = _is_sentence_query(q, has_exact_hit)

        limit = 20
        top_items = dedup_items[:limit]
        res_data = []
        for idx, it in enumerate(top_items):
            res_data.append({
                "dict_id": it["dict_id"],
                "hanzi": it["hanzi"],
                "pinyin": it["pinyin"],
                "tocfl_band": it["tocfl_band"],
                "radical": it["radical"],
                "stroke_count": it["stroke_count"],
                "weight": idx,
                "first_meaning_vi": it["first_meaning_vi"],
                "definition": it.get("definition") or it["first_meaning_vi"],
                "hanzi_simplified": it["hanzi_simplified"],
                "source": "tocfl_textbook" if int(it["dict_id"]) > 0 else "cn_vi"
            })

        if not is_sentence and len(res_data) < limit:
            cv_hits = _cvdict_search(q_raw, q_trad, q_simp, q_norm, q_py, q_vn, is_vn, limit=limit - len(res_data))
            for ch in cv_hits:
                nb = norm_hz((ch.get("hanzi") or "").split("/")[0].lower())
                if nb and nb not in seen_base:
                    seen_base.add(nb)
                    ch["weight"] = len(res_data)
                    res_data.append(ch)
                    if len(res_data) >= limit:
                        break

        ai_trans = None
        if (not res_data or is_sentence) and (len(q) >= 2 or re.search(r'[\u4e00-\u9fff]', q)):
            if _check_proxy_rate_limit("dict_search_ai", limit=40, window=60):
                ai_trans = auto_translate_bidirectional(q)

        payload = {
            "success": True,
            "data": res_data,
            "ai_translation": ai_trans
        }
        if res_data or ai_trans:
            _dict_lru_set(_DICT_SEARCH_CACHE, q_raw, payload, limit=512)
        return jsonify(payload)
    elif action in ("dict_lookup_detail", "get_vocab_detail"):
        did = request.args.get("dict_id") or request.args.get("vocab_id") or request.args.get("id")
        hanzi = (request.args.get("q") or request.args.get("hanzi") or "").strip()
        if len(hanzi) > 500 or len(str(did or "")) > 100:
            return jsonify({"success": False, "data": None, "message": "Query too long"}), 400
        data = get_rich_dict_detail(did, hanzi)
        if data:
            return jsonify({"success": True, "data": data})
        return jsonify({"success": False, "data": None, "message": "Word not found"})

    elif action == "check_session":
        return jsonify({
            "success": True,
            "user": {
                "id": 1,
                "name": "Người học",
                "username": "guest",
                "email": "",
                "role": "user",
                "vip": 1,
                "tocfl_level": "Band A",
                "avatar": "/static/img/hanzi_icon.png"
            }
        })
    elif action == "get_profile":
        return jsonify({
            "success": True,
            "data": {
                "id": 1,
                "name": "Người học",
                "username": "guest",
                "email": "",
                "role": "user",
                "vip": 1,
                "tocfl_level": "Band A",
                "avatar": "/static/img/hanzi_icon.png"
            }
        })
    elif action == "get_last_position":
        return jsonify({"success": True, "data": {"book_id": 1, "lesson_id": 1, "module": "flashcard"}})
    elif action in ("save_last_position", "update_srs", "save_flashcard_progress", "save_quiz_progress", "record_activity", "daily_check_in", "logout", "update_profile", "clear_quiz_progress"):
        return jsonify({"success": True, "message": "OK"})
    elif action == "get_srs_stats":
        return jsonify({
            "success": True,
            "data": {
                "due_today": 0, "new_words": 0, "learning": 0, "mastered": 0,
                "total": len(ALL_VOCAB), "points": 0, "current_streak": 0, "longest_streak": 0,
                "avg_ease": 2.5, "history": {}, "forecast": {}, "leech_cards": []
            }
        })
    elif action == "get_lesson_srs_stats":
        return jsonify({
            "success": True,
            "data": {
                "mastered": 0, "recalling": 0, "not_mastered": 0, "forgot": 0,
                "due_now": 0, "buckets": {"1": 0, "2": 0, "3": 0, "4": 0, "deep": 0}
            }
        })
    elif action == "get_due_vocab":
        lid = request.args.get("lesson_id") or request.form.get("lesson_id")
        ids_param = request.args.get("ids") or request.form.get("ids")
        if not ids_param and request.is_json:
            j = request.get_json(silent=True) or {}
            ids_param = j.get("ids")
            if not lid:
                lid = j.get("lesson_id")

        due_ids = []
        if isinstance(ids_param, list):
            due_ids = [str(x).strip() for x in ids_param if str(x).strip()]
        elif isinstance(ids_param, str) and ids_param.strip():
            due_ids = [x.strip() for x in ids_param.split(",") if x.strip()]

        due_list = []
        if due_ids:
            seen = set()
            for vid in due_ids:
                if vid in ALL_VOCAB_BY_ID and vid not in seen:
                    w = ALL_VOCAB_BY_ID[vid]
                    if lid and str(lid) not in ("0", "", "all"):
                        w_lid = str(w.get("lesson_id") or "")
                        if w_lid and w_lid != str(lid):
                            continue
                    due_list.append(w)
                    seen.add(vid)

        if not due_list and not due_ids:
            if lid and str(lid) not in ("0", "", "all") and str(lid) in LESSON_VOCAB:
                due_list = LESSON_VOCAB[str(lid)][:25]
            else:
                due_list = ALL_VOCAB[:25]
        elif not due_list and due_ids:
            if lid and str(lid) not in ("0", "", "all") and str(lid) in LESSON_VOCAB:
                due_list = LESSON_VOCAB[str(lid)][:25]
            else:
                due_list = ALL_VOCAB[:25]
        return jsonify({"success": True, "data": due_list})
    elif action == "get_exams":
        exams_path = os.path.join(DATA_DIR, "exams.json")
        cached_resp = _serve_cached_json_file(exams_path)
        if cached_resp is not None:
            return cached_resp
        return jsonify({"success": True, "data": []})
    elif action == "get_exam_detail":
        raw_eid = request.args.get("exam_id") or request.args.get("id") or ""
        eid = re.sub(r"[^a-zA-Z0-9_-]", "", str(raw_eid))
        if not eid or not eid.isdigit():
            return jsonify({"success": False, "message": "Mã đề thi không hợp lệ"}), 400
        if _KNOWN_EXAM_IDS and eid not in _KNOWN_EXAM_IDS:
            return jsonify({"success": False, "message": "Đề thi không tồn tại"}), 404
        cache_path = os.path.join(DATA_DIR, "exam_cache", f"exam_{eid}.json")
        cached_resp = _serve_cached_json_file(cache_path)
        if cached_resp is not None:
            return cached_resp
        if not _check_proxy_rate_limit("exam_detail", limit=20, window=60):
            return jsonify({"success": False, "message": "Quá nhiều yêu cầu, vui lòng thử lại sau"}), 429
        try:
            url = f"https://zh.taiwandiary.vn/api.php?action=get_exam_detail&exam_id={eid}"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if isinstance(data, dict) and data.get("success") and data.get("data"):
                save_json_atomic(cache_path, data)
            return jsonify(data)
        except Exception as e:
            print(f"get_exam_detail failed for exam_id={eid}: {e}")
            return jsonify({"success": False, "message": "Lỗi tải đề thi"}), 502
    elif action == "get_cat_exam_detail":
        cat_path = os.path.join(DATA_DIR, "exam_cache", "cat_all.json")
        cached_resp = _serve_cached_json_file(cat_path)
        if cached_resp is not None:
            return cached_resp
        if not _check_proxy_rate_limit("cat_exam_detail", limit=10, window=60):
            return jsonify({"success": False, "message": "Quá nhiều yêu cầu, vui lòng thử lại sau"}), 429
        try:
            url = "https://zh.taiwandiary.vn/api.php?action=get_cat_exam_detail"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if isinstance(data, dict) and data.get("success") and data.get("data"):
                save_json_atomic(cat_path, data)
            return jsonify(data)
        except Exception as e:
            print(f"get_cat_exam_detail failed: {e}")
            return jsonify({"success": False, "message": "Lỗi tải đề CAT"}), 502
    elif action in ("save_cat_response", "submit_exam", "save_exam_result"):
        # Exam results are persisted client-side in localStorage; keep stateless OK stub.
        return jsonify({"success": True, "message": "OK", "data": {}})
    elif action in ("get_history", "get_exam_history"):
        # History is stored per-device in client localStorage; do not expose shared server file.
        return jsonify({"success": True, "data": []})
    elif action == "get_review":
        return jsonify({"success": False, "data": {}})

    elif action == "unlock_exams":
        return jsonify({"success": True, "message": "Đã mở khóa đề thi"})
    elif action in ("get_leaderboard", "get_tocfl_honors"):
        return jsonify({"success": True, "data": []})
    return jsonify({"success": True, "data": []})

@app.route("/api/curriculums")
def api_curriculums():
    return jsonify(CURRICULUMS)

@app.route("/api/books")
def api_books():
    cid = request.args.get("curriculum_id")
    if cid:
        try:
            cid = int(cid)
            res = [b for b in BOOKS if b.get("curriculum_type_id") == cid]
            return jsonify(res)
        except ValueError:
            pass
    return jsonify(BOOKS)

@app.route("/api/lessons")
def api_lessons():
    bid = request.args.get("book_id")
    if bid:
        try:
            bid = int(bid)
            res = [l for l in LESSONS if l.get("book_id") == bid]
            return jsonify(res)
        except ValueError:
            pass
    return jsonify(LESSONS)

@app.route("/api/vocabularies")
def api_vocabularies():
    lid = request.args.get("lesson_id")
    if not lid:
        return jsonify([])
    v = LESSON_VOCAB.get(str(lid), [])
    return jsonify(v)

@app.route("/api/lesson_contents")
def api_lesson_contents():
    lid = request.args.get("lesson_id")
    if not lid:
        return jsonify([])
    c = LESSON_CONTENTS.get(str(lid), [])
    return jsonify(c)

@app.route("/api/grammar")
def api_grammar():
    band = request.args.get("band")
    search = request.args.get("search", "").strip().lower()
    tag = request.args.get("tag", "").strip().lower()

    res = GRAMMAR
    if band:
        try:
            b_val = int(band)
            res = [g for g in res if g.get("tocfl_band") == b_val]
        except ValueError:
            pass

    if search:
        res = [
            g for g in res
            if search in (g.get("pattern_zh") or "").lower()
            or search in (g.get("pattern_pinyin") or "").lower()
            or search in (g.get("title_vi") or "").lower()
            or search in (g.get("explanation_vi") or "").lower()
        ]

    return jsonify(res)

@app.route("/api/radicals")
def api_radicals():
    strokes = request.args.get("strokes")
    search = request.args.get("search", "").strip().lower()

    res = RADICALS
    if strokes:
        try:
            s_val = int(strokes)
            res = [r for r in res if r.get("strokes") == s_val]
        except ValueError:
            pass

    if search:
        res = [
            r for r in res
            if search in (r.get("radical") or "").lower()
            or search in (r.get("pinyin") or "").lower()
            or search in (r.get("hanviet") or "").lower()
            or search in (r.get("meaning_vi") or "").lower()
        ]

    return jsonify(res)

@app.route("/api/measure_words")
def api_measure_words():
    group_id = request.args.get("group")
    groups = MEASURE_WORDS.get("groups", [])
    words = MEASURE_WORDS.get("words", [])

    if group_id:
        words = [w for w in words if w.get("group_id") == group_id]

    return jsonify({"groups": groups, "words": words})

@app.route("/api/dict_tags")
def api_dict_tags():
    cat = request.args.get("category")
    if cat:
        return jsonify([t for t in DICT_TAGS if t.get("category") == cat])
    return jsonify(DICT_TAGS)

@app.route("/api/tag_vocab")
def api_tag_vocab():
    tid = request.args.get("tag_id")
    if not tid:
        return jsonify([])
    return jsonify(TAG_VOCAB.get(str(tid), []))

@app.route("/api/shadowing_topics")
def api_shadowing_topics():
    return jsonify(SHADOWING_TOPICS)

@app.route("/api/shadowing_videos")
def api_shadowing_videos():
    topic = request.args.get("topic")
    try:
        page = max(1, int(request.args.get("page", 1)))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = max(1, min(100, int(request.args.get("limit", 20))))
    except (ValueError, TypeError):
        limit = 20

    counts = _read_shadowing_counts()
    res = [
        dict(v, play_count=counts.get(str(v.get("id")), int(v.get("play_count") or 0)))
        for v in SHADOWING_VIDEOS
        if not topic or v.get("topic") == topic
    ]

    start = (page - 1) * limit
    end = start + limit
    return jsonify({
        "total": len(res),
        "page": page,
        "limit": limit,
        "data": res[start:end]
    })

@app.route("/api/search")
def api_search():
    q = request.args.get("q", "").strip().lower()
    if not q or len(q) < 1:
        return jsonify([])

    results = []
    for w in ALL_VOCAB:
        if (
            q in (w.get("hanzi") or "").lower()
            or q in (w.get("pinyin") or "").lower()
            or q in (w.get("definition") or "").lower()
        ):
            results.append(w)
            if len(results) >= 50:
                break
    return jsonify(results)

# Edge TTS with disk caching
@app.route("/api/tts")
def api_tts():
    text = request.args.get("text", "").strip()
    if not text or len(text) > 300:
        return "Invalid text", 400
    if not _check_proxy_rate_limit("tts", limit=80, window=60):
        return "Too Many Requests", 429
    cache_path = generate_tts_mp3(text)
    if cache_path and os.path.exists(cache_path):
        resp = send_file(cache_path, mimetype="audio/mpeg")
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp
    return jsonify({"error": "TTS generation failed"}), 404

AUDIO_CACHE_DIR = os.path.join(DATA_DIR, "audio_cache")
os.makedirs(AUDIO_CACHE_DIR, exist_ok=True)
_SAFE_AUDIO_PATH_RE = re.compile(r"^[A-Za-z0-9_./-]+\.(?:mp3|m4a)$", re.IGNORECASE)
_SAFE_IMAGE_PATH_RE = re.compile(r"^[A-Za-z0-9_./-]+\.(?:webp|png|jpg|jpeg)$", re.IGNORECASE)

def _serve_proxied_audio(filepath, cache_relpath, upstream_url):
    if ".." in filepath or filepath.startswith(("/", "\\", ".")) or not _SAFE_AUDIO_PATH_RE.fullmatch(filepath):
        return "Invalid path", 400
    base_dir = os.path.abspath(AUDIO_CACHE_DIR)
    cache_path = os.path.abspath(os.path.join(base_dir, cache_relpath))
    if os.path.commonpath([base_dir, cache_path]) != base_dir:
        return "Invalid path", 400
    mime = "audio/mp4" if filepath.lower().endswith(".m4a") else "audio/mpeg"
    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
        resp = send_file(cache_path, mimetype=mime)
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp

    if not _check_proxy_rate_limit("audio_proxy", limit=60, window=60):
        return "Too Many Requests", 429
    try:
        req = urllib.request.Request(upstream_url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Referer": "https://zh.taiwandiary.vn/"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            ct = resp.headers.get("Content-Type", "").lower()
            if "audio" not in ct and "octet-stream" not in ct:
                return "Audio not found", 404
            content = resp.read(15 * 1024 * 1024 + 1)
            if len(content) > 15 * 1024 * 1024:
                return "File too large", 413
            saved = save_bytes_atomic(cache_path, content)
        resp = send_file(cache_path, mimetype=mime) if saved else Response(content, mimetype=mime)
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp
    except Exception as e:
        print(f"proxy_audio failed for {upstream_url}: {e}")
        return "Audio not found", 404

@app.route("/audio/<path:filepath>")
def proxy_audio(filepath):
    return _serve_proxied_audio(filepath, filepath, f"https://zh.taiwandiary.vn/audio/{filepath}")

@app.route("/baikhoa/<path:filepath>")
def proxy_baikhoa_audio(filepath):
    return _serve_proxied_audio(filepath, os.path.join("baikhoa", filepath), f"https://zh.taiwandiary.vn/baikhoa/{filepath}")

IMAGE_CACHE_DIR = os.path.join(DATA_DIR, "image_cache")
os.makedirs(IMAGE_CACHE_DIR, exist_ok=True)

@app.route("/image/<path:filepath>")
def proxy_image(filepath):
    if ".." in filepath or filepath.startswith(("/", "\\", ".")) or not _SAFE_IMAGE_PATH_RE.fullmatch(filepath):
        return "Invalid path", 400
    base_dir = os.path.abspath(IMAGE_CACHE_DIR)
    cache_path = os.path.abspath(os.path.join(base_dir, filepath))
    if os.path.commonpath([base_dir, cache_path]) != base_dir:
        return "Invalid path", 400
    fp_lower = filepath.lower()
    mime = "image/webp" if fp_lower.endswith(".webp") else ("image/png" if fp_lower.endswith(".png") else "image/jpeg")
    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
        resp = send_file(cache_path, mimetype=mime)
        resp.headers["Cache-Control"] = "public, max-age=2592000"
        return resp

    # Check alias Daidai <-> Dangdai locally before fetching
    base_name = os.path.basename(filepath)
    if "Daidai" in base_name:
        alt_path = os.path.abspath(os.path.join(base_dir, filepath.replace("Daidai", "Dangdai")))
        if os.path.commonpath([base_dir, alt_path]) == base_dir and os.path.exists(alt_path) and os.path.getsize(alt_path) > 0:
            resp = send_file(alt_path, mimetype=mime)
            resp.headers["Cache-Control"] = "public, max-age=2592000"
            return resp
    elif "Dangdai" in base_name:
        alt_path = os.path.abspath(os.path.join(base_dir, filepath.replace("Dangdai", "Daidai")))
        if os.path.commonpath([base_dir, alt_path]) == base_dir and os.path.exists(alt_path) and os.path.getsize(alt_path) > 0:
            resp = send_file(alt_path, mimetype=mime)
            resp.headers["Cache-Control"] = "public, max-age=2592000"
            return resp

    if not _check_proxy_rate_limit("image_proxy", limit=60, window=60):
        return "Too Many Requests", 429
    url = f"https://zh.taiwandiary.vn/image/{filepath}"
    try:
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Referer": "https://zh.taiwandiary.vn/"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            ct = resp.headers.get("Content-Type", "").lower()
            if not ct.startswith("image/"):
                return "Image not found", 404
            content = resp.read(5 * 1024 * 1024 + 1)
            if len(content) > 5 * 1024 * 1024:
                return "File too large", 413
            if content.startswith(b"<!DOCTYPE") or content.startswith(b"<html") or b"LiteSpeed" in content[:200]:
                return "Not Found", 404
            saved = save_bytes_atomic(cache_path, content)
        resp = send_file(cache_path, mimetype=mime) if saved else Response(content, mimetype=mime)
        resp.headers["Cache-Control"] = "public, max-age=2592000"
        return resp
    except Exception as e:
        print(f"proxy_image failed for {filepath}: {e}")
        return "Image not found", 404

@app.route("/dict/<path:filename>")
def serve_dict_file(filename):
    ext = os.path.splitext(filename)[1].lower()
    if ext != ".json" or "/" in filename or "\\" in filename or ".." in filename or filename.startswith("."):
        return "Not Found", 404
    if os.path.basename(filename).lower() in PRIVATE_DATA_FILES:
        return "Not Found", 404
    return send_from_directory(DATA_DIR, filename, mimetype="application/json")

_HANZI_TW_LOCK = threading.Lock()
_HANZI_TW_CACHE = None

def _get_hanzi_tw_cache():
    global _HANZI_TW_CACHE
    if _HANZI_TW_CACHE is not None:
        return _HANZI_TW_CACHE
    with _HANZI_TW_LOCK:
        if _HANZI_TW_CACHE is not None:
            return _HANZI_TW_CACHE
        cache = {}
        gz_path = os.path.join(DATA_DIR, "hanzi_tw.json.gz")
        if os.path.exists(gz_path):
            try:
                with gzip.open(gz_path, "rt", encoding="utf-8") as f:
                    raw = json.load(f)
                if isinstance(raw, dict):
                    for ch, obj in raw.items():
                        cache[ch] = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                print(f"Loaded {len(cache)} Taiwan MOE stroke characters.")
            except Exception as e:
                print(f"Error loading hanzi_tw.json.gz: {e}")
        _HANZI_TW_CACHE = cache
        return _HANZI_TW_CACHE

@app.route("/hanzi-tw/<path:filename>")
def serve_hanzi_tw(filename):
    if not filename.endswith(".json") or "/" in filename or "\\" in filename or ".." in filename:
        return "Not Found", 404
    ch = filename[:-5]
    if len(ch) != 1:
        return "Not Found", 404
    payload = _get_hanzi_tw_cache().get(ch)
    if not payload:
        return "Not Found", 404
    resp = Response(payload, mimetype="application/json")
    resp.headers["Cache-Control"] = "public, max-age=2592000"
    return resp

# Nạp sẵn trước khi Gunicorn --preload fork để 2 worker dùng chung RAM (copy-on-write)
_get_hanzi_tw_cache()

@app.route("/admin_content_api.php")
def admin_content_api():
    action = request.args.get("action")
    if action == "get_dictionary_stats":
        band_dist = [{"tocfl_band": k, "cnt": len(v)} for k, v in sorted(TOCFL_VOCAB.items())]
        return jsonify({
            "success": True,
            "total_words": len(DICT_INDEX),
            "band_dist": band_dist
        })
    return jsonify({"success": True, "data": []})

@app.route("/api_notifications.php", methods=["GET", "POST"])
def api_notifications():
    return jsonify({"success": True, "count": 0, "data": []})



@app.route("/index.php")
def serve_index_php():
    return redirect("/", code=301)

@app.route("/api_tracking.php", methods=["GET", "POST"])
def api_tracking():
    return jsonify({"success": True})

@app.route("/<page>/static/<path:filename>")
def serve_subpage_static(page, filename):
    return send_from_directory(os.path.join(BASE_DIR, "static"), filename)

@app.route("/<page>")
def serve_page(page):
    valid_pages = {
        "karaoke", "listening", "shadowing", "flashcard", 
        "vocab", "quiz", "tocfl", "dictation", "srs", "writing", 
        "dashboard", "grammar", "grammar-hub", "radicals", "bo-thu", 
        "measure_words", "luong-tu", "vocab-notebook-hub", "calculator", "dict-lookup", "dict_lookup.php"
    }
    if page in valid_pages:
        return get_index_response()
    return "Not Found", 404

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8910, debug=False, threaded=True)
