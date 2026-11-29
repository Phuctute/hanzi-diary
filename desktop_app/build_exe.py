import io
import os
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_PNG = os.path.join(ROOT, "static", "img", "icon-512.png")
ICO_PATH = os.path.join(ROOT, "desktop_app", "HanziDiary.ico")
CS_PATH = os.path.join(ROOT, "desktop_app", "HanziDiary.cs")
OUT_DIR = os.path.join(ROOT, "static", "downloads")
OUT_EXE = os.path.join(OUT_DIR, "HanziDiary.exe")
CSC_EXE = r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
NUGET_URL = "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2903.40"


def ensure_webview2_files(cache_dir: str):
    core_dll = os.path.join(cache_dir, "Microsoft.Web.WebView2.Core.dll")
    wf_dll = os.path.join(cache_dir, "Microsoft.Web.WebView2.WinForms.dll")
    loader_dll = os.path.join(cache_dir, "WebView2Loader.dll")

    if all(os.path.exists(p) for p in (core_dll, wf_dll, loader_dll)):
        return core_dll, wf_dll, loader_dll

    os.makedirs(cache_dir, exist_ok=True)
    req = urllib.request.Request(NUGET_URL, headers={"User-Agent": "Mozilla/5.0"})
    data = urllib.request.urlopen(req, timeout=30).read()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        with open(core_dll, "wb") as f:
            f.write(z.read("lib/net462/Microsoft.Web.WebView2.Core.dll"))
        with open(wf_dll, "wb") as f:
            f.write(z.read("lib/net462/Microsoft.Web.WebView2.WinForms.dll"))
        with open(loader_dll, "wb") as f:
            f.write(z.read("runtimes/win-x64/native/WebView2Loader.dll"))
    return core_dll, wf_dll, loader_dll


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

    pkg_cache = os.path.join(tempfile.gettempdir(), "hanzidiary_webview2_1_0_2903_40")
    core_dll, wf_dll, loader_dll = ensure_webview2_files(pkg_cache)

    cmd = [
        CSC_EXE,
        "/nologo",
        "/platform:x64",
        "/target:winexe",
        "/optimize+",
        f"/win32icon:{ICO_PATH}",
        "/reference:System.dll",
        "/reference:System.Drawing.dll",
        "/reference:System.Windows.Forms.dll",
        f"/reference:{core_dll}",
        f"/reference:{wf_dll}",
        f"/resource:{core_dll},Microsoft.Web.WebView2.Core.dll",
        f"/resource:{wf_dll},Microsoft.Web.WebView2.WinForms.dll",
        f"/resource:{loader_dll},WebView2Loader.dll",
        f"/out:{OUT_EXE}",
        CS_PATH,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stdout)
        print(res.stderr, file=sys.stderr)
        sys.exit(res.returncode)

    size_kb = os.path.getsize(OUT_EXE) / 1024
    print(f"Built WebView2 native {OUT_EXE} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
