"""Run each test module in its own process so audit hooks do not leak across suites."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def main():
    for suite in sorted((ROOT / "tests").glob("test_*.py")):
        run(sys.executable, "-I", "-B", "-S", "-X", "utf8", str(suite))
    node = shutil.which("node")
    if not node:
        sys.exit("Install Node.js 18+ for the JavaScript checks.")
    for script in sorted((ROOT / "static").glob("*.js")):
        run(node, "--check", str(script))
    for suite in ("test_logic.js", "test_demo.cjs"):
        run(node, "tests/" + suite)
    if "--ui" in sys.argv:
        for suite in ("ui_offline.cjs", "ui_alex.cjs", "ui_mic.cjs"):
            run(node, "tests/" + suite)


if __name__ == "__main__":
    main()
