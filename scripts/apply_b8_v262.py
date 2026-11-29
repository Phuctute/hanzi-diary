# -*- coding: utf-8 -*-
"""
Integrate Book 8 (Thời Đại 2, L91-L106) dialogue/prose restorations and
34 extended dialogue re-timings (v2.6.2) into:
  - data/lesson_contents.json
  - data/offline_curriculum_2.json & .gz
  - data/offline_bundle.json & .gz
"""
import gzip
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS_DIR = os.path.join(ROOT, "scripts", "b8_fix_parts")
LC_PATH = os.path.join(ROOT, "data", "lesson_contents.json")
C2_PATH = os.path.join(ROOT, "data", "offline_curriculum_2.json")
C2_GZ_PATH = os.path.join(ROOT, "data", "offline_curriculum_2.json.gz")
BUNDLE_PATH = os.path.join(ROOT, "data", "offline_bundle.json")
BUNDLE_GZ_PATH = os.path.join(ROOT, "data", "offline_bundle.json.gz")

with open(os.path.join(PARTS_DIR, "dialogue1_l91_l106.json"), encoding="utf-8") as f:
    DLG1 = json.load(f)
with open(os.path.join(PARTS_DIR, "prose_l91_l106.json"), encoding="utf-8") as f:
    PROSE = json.load(f)
with open(os.path.join(PARTS_DIR, "extended_timings.json"), encoding="utf-8") as f:
    EXT = json.load(f)

assert len(DLG1) == 16, f"Expected 16 dialogue1 lessons, got {len(DLG1)}"
assert len(PROSE) == 16, f"Expected 16 prose lessons, got {len(PROSE)}"
assert len(EXT) == 34, f"Expected 34 extended timing entries, got {len(EXT)}"


def apply_updates(contents_dict):
    c_dlg1 = 0
    c_prose = 0
    c_ext = 0

    for lid_str, items in contents_dict.items():
        if not isinstance(items, list):
            continue
        for it in items:
            opt = it.get("dropdown_option") or ""
            itype = it.get("type") or ""
            cid = it.get("id")
            cid_str = str(cid) if cid is not None else None

            # 1. Book 8 Bài khoá 1 (L91-L106)
            if lid_str in DLG1 and (
                opt == "Bài khoá 1"
                or "Bài khoá 1" in opt
                or (itype == "dialogue" and "Bài khoá 1" in (it.get("title") or ""))
            ):
                src = DLG1[lid_str]
                it["content"] = src["content"]
                it["vietnamese"] = src["vietnamese"]
                it["script_json"] = src["script_json"]
                c_dlg1 += 1

            # 2. Book 8 Bài khoá 2 (L91-L106)
            elif lid_str in PROSE and (
                opt == "Bài khoá 2"
                or "Bài khoá 2" in opt
                or (itype == "lesson_text" and "課本短文" in (it.get("title") or ""))
            ):
                src = PROSE[lid_str]
                if "title" in src:
                    it["title"] = src["title"]
                it["content"] = src["content"]
                it["vietnamese"] = src["vietnamese"]
                it["script_json"] = src["script_json"]
                c_prose += 1

            # 3. Extended dialogues (34 items: Book 8 id=261-292 + Book 7 id=231, 241)
            elif cid_str in EXT:
                it["script_json"] = EXT[cid_str]
                c_ext += 1

    assert c_dlg1 == 16, f"Expected 16 dialogue1 updates, got {c_dlg1}"
    assert c_prose == 16, f"Expected 16 prose updates, got {c_prose}"
    assert c_ext == 34, f"Expected 34 extended timing updates, got {c_ext}"
    return c_dlg1, c_prose, c_ext


def write_json(path, obj, indent=2):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent)


def write_gz_json(path, obj):
    with gzip.open(path, "wt", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False)


def main():
    # 1. data/lesson_contents.json
    with open(LC_PATH, encoding="utf-8") as f:
        lc = json.load(f)
    counts = apply_updates(lc)
    write_json(LC_PATH, lc, indent=2)
    print(f"Updated lesson_contents.json: dlg1={counts[0]}, prose={counts[1]}, ext={counts[2]}")

    # 2. data/offline_curriculum_2.json & .gz
    with open(C2_PATH, encoding="utf-8") as f:
        c2 = json.load(f)
    counts_c2 = apply_updates(c2["lesson_contents"])
    write_json(C2_PATH, c2, indent=2)
    write_gz_json(C2_GZ_PATH, c2)
    print(f"Updated offline_curriculum_2.json(.gz): dlg1={counts_c2[0]}, prose={counts_c2[1]}, ext={counts_c2[2]}")

    # 3. data/offline_bundle.json & .gz
    with open(BUNDLE_PATH, encoding="utf-8") as f:
        bundle = json.load(f)
    counts_b = apply_updates(bundle["lesson_contents"])
    write_json(BUNDLE_PATH, bundle, indent=2)
    write_gz_json(BUNDLE_GZ_PATH, bundle)
    print(f"Updated offline_bundle.json(.gz): dlg1={counts_b[0]}, prose={counts_b[1]}, ext={counts_b[2]}")


if __name__ == "__main__":
    main()
