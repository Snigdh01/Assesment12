"""Create a clean source archive of the project (no dependencies or build output)."""

from __future__ import annotations

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT.parent / "InsureCore.zip"

EXCLUDE_DIRS = {
    "node_modules", ".next", "dist", "out", "coverage", ".git", "__pycache__",
    ".pytest_cache", ".venv", "venv", "storage", "test-results", "playwright-report",
    ".turbo", ".cache",
}
EXCLUDE_SUFFIXES = {".db", ".db-shm", ".db-wal", ".pyc", ".zip", ".log"}
EXCLUDE_FILES = {".env", ".env.local"}


def include(path: Path) -> bool:
    if any(part in EXCLUDE_DIRS for part in path.parts):
        return False
    if path.name in EXCLUDE_FILES:
        return False
    if path.suffix in EXCLUDE_SUFFIXES:
        return False
    if path.name.startswith(".env.") and path.name != ".env.example":
        return False
    return True


def main() -> None:
    files = [p for p in ROOT.rglob("*") if p.is_file() and include(p.relative_to(ROOT))]
    ARCHIVE.unlink(missing_ok=True)
    with zipfile.ZipFile(ARCHIVE, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path in sorted(files):
            arcname = Path("InsureCore") / path.relative_to(ROOT)
            zf.write(path, arcname.as_posix())
    size_mb = ARCHIVE.stat().st_size / (1024 * 1024)
    print(f"wrote {ARCHIVE} ({len(files)} files, {size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
