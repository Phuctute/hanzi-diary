import os
import subprocess
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_PNG = os.path.join(ROOT, "static", "img", "icon-512.png")
ICO_PATH = os.path.join(ROOT, "desktop_app", "HanziDiary.ico")
CS_PATH = os.path.join(ROOT, "desktop_app", "HanziDiary.cs")
OUT_DIR = os.path.join(ROOT, "static", "downloads")
OUT_EXE = os.path.join(OUT_DIR, "HanziDiary.exe")
CSC_EXE = r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"


def main():
    if not os.path.exists(CSC_EXE):
        print(f"ERROR: csc.exe not found at {CSC_EXE}", file=sys.stderr)
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)

    img = Image.open(SRC_PNG).convert("RGBA")
    img.save(
        ICO_PATH,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    cmd = [
        CSC_EXE,
        "/nologo",
        "/target:winexe",
        "/optimize+",
        f"/win32icon:{ICO_PATH}",
        f"/out:{OUT_EXE}",
        CS_PATH,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stdout)
        print(res.stderr, file=sys.stderr)
        sys.exit(res.returncode)

    size_kb = os.path.getsize(OUT_EXE) / 1024
    print(f"Built {OUT_EXE} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
