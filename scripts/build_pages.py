"""Export the public reader only, using version-controlled files from this repository."""
import json
from pathlib import Path
import shutil
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    'index.html', 'manifest.webmanifest', 'robots.txt', 'PUBLIC_ABOUT.html',
    'NOTICE', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PUBLICATION.json',
    'assets/terrain/index.json',
    'data/people/people.json', 'data/people/portrait-sources.json', 'data/people/folio-sources.json',
    'data/people/reader/index.json', 'data/people/reader/search.json', 'data/people/reader/works.json',
}
EXTENSIONS = {'.jpg', '.png', '.webp', '.svg', '.mp3'}


def included(path):
    name = path.as_posix()
    return (name in FILES or
            re.fullmatch(r'data/people/reader/[0-9a-f]{2}\.json', name) or
            (path.parent == Path('css') and path.suffix == '.css') or
            (path.parent == Path('js') and path.suffix == '.js') or
            (name.startswith('assets/') and path.suffix in EXTENSIONS and
             'generated' not in path.parts))


def validate_terrain(out):
    # The zoomed map fetches this manifest lazily. Check the exported files,
    # not the source tree, so a missing allow-list entry fails before deploy.
    root = out / 'assets/terrain'
    levels = json.loads((root / 'index.json').read_text())['levels']
    expected = set()
    for z, entries in levels.items():
        for entry in entries:
            if not re.fullmatch(r'[0-9]+', z) or not re.fullmatch(r'[0-9]+_[0-9]+', entry):
                raise ValueError('Invalid terrain coordinates')
            x, y = entry.split('_')
            expected.add(root / z / x / (y + '.webp'))
    present = set(root.glob('*/*/*.webp'))
    if not expected or expected != present:
        raise ValueError(f'Terrain manifest mismatch: {len(expected - present)} missing, '
                         f'{len(present - expected)} unlisted')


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
    validate_terrain(out)
    people = json.loads((out / 'data/people/people.json').read_text())['people']
    directory = json.loads((out / 'data/people/reader/index.json').read_text())
    if [p['id'] for p in people] != [p['id'] for p in directory['people']]:
        raise ValueError('Published directory differs from catalog')
    required = {p['part'] for p in directory['people']} | {'search', 'works'}
    if required != set(directory['revisions']):
        raise ValueError('Missing or stale reader revisions')
    for key, expected in directory['revisions'].items():
        if not re.fullmatch('(?:[0-9a-f]{2}|search|works)', key):
            raise ValueError(f'Invalid reader partition {key!r}')
        asset = out / 'data/people/reader' / (key + '.json')
        if not asset.is_file() or json.loads(asset.read_text())['version'] != expected:
            raise ValueError(f'Missing or stale reader partition {key}')
    for person in people:
        if person['portrait_available']:
            for field in ('portrait', 'portrait_preview'):
                if not (out / person[field]).is_file():
                    raise FileNotFoundError(person[field])
        life = person.get('life_story', {})
        for entry in life.get('chapters', []) + life.get('works', []):
            for plate in entry.get('folios', []):
                for field in ('file', 'preview'):
                    if not (out / plate[field]).is_file():
                        raise FileNotFoundError(plate[field])
    version = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    status = {'mode': 'read-only', 'commit': version, 'people': len(people),
              'lives': sum(bool(p.get('life_story')) for p in people)}
    (out / 'health.json').write_text(json.dumps(status) + '\n')
    print(f"Exported {len(paths)} files", status)


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
