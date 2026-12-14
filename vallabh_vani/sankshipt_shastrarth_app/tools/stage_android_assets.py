"""Copy the built reader and the book into the Android project's assets.

The book (text, page scans, charts) is not kept in the repository; it is built into a
site folder by the other tools here. This copies what the app needs from that folder
into ``android/app/src/main/assets/www`` so that Gradle packs it into the APK.

Usage: python stage_android_assets.py SITE_DIR [ANDROID_PROJECT_DIR]
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

FILES = ("index.html", "book.json")
FOLDERS = {"charts": ".png", "pages": ".png", "fonts": ""}


def stage(site: Path, project: Path) -> int:
    """Replace the staged assets with a fresh copy; return the number of files copied."""
    www = project / "app" / "src" / "main" / "assets" / "www"
    if www.exists():
        shutil.rmtree(www)
    www.mkdir(parents=True)
    count = 0
    for name in FILES:
        shutil.copy2(site / name, www / name)
        count += 1
    for folder, suffix in FOLDERS.items():
        (www / folder).mkdir()
        for src in sorted((site / folder).iterdir()):
            if src.is_file() and src.name.endswith(suffix):
                shutil.copy2(src, www / folder / src.name)
                count += 1
    return count


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    site = Path(sys.argv[1]).resolve()
    here = Path(__file__).resolve().parent
    project = (
        Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else here.parent / "android"
    )
    for name in FILES:
        if not (site / name).is_file():
            sys.exit(f"{site / name} is missing: build the site first")
    count = stage(site, project)
    print(f"staged {count} files into {project / 'app/src/main/assets/www'}")


if __name__ == "__main__":
    main()
