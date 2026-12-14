"""Export the public reader only, using version-controlled files from this repository."""
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    'index.html', 'manifest.webmanifest', 'robots.txt', 'PUBLIC_ABOUT.html',
    'NOTICE', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PUBLICATION.json',
    'data/people/people.json', 'data/people/portrait-sources.json',
}
EXTENSIONS = {'.jpg', '.png', '.webp', '.svg', '.mp3'}


def included(path):
    name = path.as_posix()
    return (name in FILES or
            (path.parent == Path('css') and path.suffix == '.css') or
            (path.parent == Path('js') and path.suffix == '.js') or
            (name.startswith('assets/') and path.suffix in EXTENSIONS and
             'generated' not in path.parts))


def main(out):
    out.mkdir(parents=True, exist_ok=False)
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    paths = [Path(name) for name in tracked if name and included(Path(name))]
    for path in paths:
        src = ROOT / path
        if src.is_symlink() or not src.resolve().is_relative_to(ROOT):
            raise ValueError(path)
        (out / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, out / path)
    for name in FILES:
        if not (out / name).is_file():
            raise FileNotFoundError(name)
    if 'window.JIANGSHAN_PUBLIC=true;' not in (out / 'index.html').read_text():
        raise ValueError('Build requires read-only mode')
    people = json.loads((out / 'data/people/people.json').read_text())['people']
    for person in people:
        if person['portrait_available'] and not (out / person['portrait']).is_file():
            raise FileNotFoundError(person['id'])
    version = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    status = {'mode': 'read-only', 'commit': version, 'people': len(people),
              'lives': sum(bool(p.get('life_story')) for p in people)}
    (out / 'health.json').write_text(json.dumps(status) + '\n')
    print(f"Exported {len(paths)} files", status)


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
