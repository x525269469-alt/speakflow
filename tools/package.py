"""Build the portable Windows archive from an explicit list of distributable files."""
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from storage import unpack, validate_course

FILES = (
    "VERSION", "app.py", "engine.py", "storage.py", "alex.py", "speech.ps1", "voice_check.py",
    "启动练习.cmd", "本地语音自检.cmd", "voice/README.md", "demo.html",
    "static/index.html", "static/app.js", "static/logic.js", "static/art.js",
    "static/app.css", "characters/Alex.json", "courses/coffee.zip",
    "docs/QUICKSTART.md",
)


def package():
    source = validate_course(json.loads((ROOT / "courses/coffee.json").read_text("utf-8")))
    if source != unpack((ROOT / "courses/coffee.zip").read_bytes(), "course"):
        sys.exit("Course data changed. Run python build_course.py before packaging.")
    version = (ROOT / "VERSION").read_text("ascii").strip()
    if not all(part.isdigit() for part in version.split(".")) or version.count(".") != 2:
        sys.exit("VERSION must be major.minor.patch")
    dest = ROOT / "dist" / f"SpeakFlow-Windows-v{version}.zip"
    dest.parent.mkdir(exist_ok=True)
    with ZipFile(dest, "w") as z:
        for name in FILES:
            path = ROOT / name
            if path.resolve() != path or not path.is_file():
                sys.exit(f"Missing or linked file: {name}")
            data = path.read_bytes()
            if name.endswith((".cmd", ".ps1")):
                data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            entry = ZipInfo("SpeakFlow/" + name)
            z.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(dest) as z:
        if z.testzip() or len(z.namelist()) != len(FILES):
            raise RuntimeError("Archive verification failed")
    demo = (ROOT / "demo.html").read_text("utf-8")
    logic = (ROOT / "static/logic.js").read_text("utf-8")
    if "</script" in logic.lower():
        sys.exit("Cannot inline script with a literal HTML closing tag")
    standalone = demo.replace('<script src="static/logic.js"></script>', '<script>\n' + logic + '\n</script>')
    if standalone == demo:
        sys.exit("Check static/logic.js reference in demo.html")
    preview = dest.parent / "SpeakFlow-Demo.html"
    preview.write_text(standalone, encoding="utf-8", newline="\n")
    demo_archive = dest.parent / f"SpeakFlow-Demo-v{version}.zip"
    with ZipFile(demo_archive, "w") as z:
        z.writestr(ZipInfo(preview.name), preview.read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(demo_archive) as z:
        if z.namelist() != [preview.name] or z.read(preview.name) != preview.read_bytes():
            raise RuntimeError("Demo verification failed")
    print(dest, preview, demo_archive, sep="\n")


if __name__ == "__main__":
    package()
