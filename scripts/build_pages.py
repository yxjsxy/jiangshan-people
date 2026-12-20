"""Export the public reader only, using version-controlled files from this repository."""
import hashlib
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
    'data/people/reader/short.json', 'data/people/reader/longer.json', 'data/people/reader/notes.json',
    'data/people/reader/guide.json', 'data/people/reader/index.json', 'data/people/reader/search.json', 'data/people/reader/works.json',
}
EXTENSIONS = {'.jpg', '.png', '.webp', '.svg', '.mp3'}


def included(path):
    name = path.as_posix()
    return (name in FILES or
            re.fullmatch(r'data/people/reader/(?:[0-9a-f]{2}|labels-[0-9]{2})\.json', name) or
            re.fullmatch(r'js/snapshots/[a-z]+\.js', name) or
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


def write_reader_cache(out, directory, guide):
    # Only include exact, content-versioned URLs. No user-specific state,
    # privately hosted readers or network-first HTML goes into this cache.
    def sha(path):
        return hashlib.sha256(path.read_bytes()).hexdigest()

    html = (out/'index.html').read_text()
    # Discover the render-blocking styles on the first HTML packet, before the
    # directory. Reuse the two stamped stylesheet URLs, including their hashes.
    styles = re.findall(r'<link rel="stylesheet" href="(css/(?:style|people)\.css\?v=[0-9a-f]+)"', html)
    marker = '<meta name="viewport"'
    if len(set(styles)) != 2 or html.count(marker) != 1:
        raise ValueError('Missing viewport or versioned reader styles')
    end = html.index('>', html.index(marker)) + 1
    hints = ''.join(f'\n  <link rel="preload" href="{url}" as="style" fetchpriority="high" />'
                    for url in dict.fromkeys(styles))
    html = html[:end] + hints + html[end:]
    assets = {}
    for path in [*(out/'js').rglob('*.js'), *(out/'css').glob('*.css'),
                 *(out/'assets').glob('terrain_relief*.webp')]:
        digest = sha(path)
        assets[path.relative_to(out).as_posix() + '?v=' + digest[:10]] = digest
    # A preview's filename already includes a content-derived key. Keep
    # originals, unvisited files and private/generated portraits out of cache.
    for item in directory['people']:
        path = item.get('portrait')
        if path and re.fullmatch(r'assets/people-previews/[0-9a-f]{20}\.webp', path):
            assets[path] = sha(out/path)
    root = out/'data/people/reader'
    for key, version in {**directory['revisions'], **guide['volumes'], **guide['workSections'], 'notes': guide['notes'], 'guide': None, 'index': None}.items():
        file = root / (key + '.json')
        digest = sha(file)
        assets[file.relative_to(out).as_posix()+'?v='+(version or digest[:10])] = digest
    template = (ROOT/'scripts/reader-worker.js').read_text()
    marker = '/* PUBLIC_FILES */ {}'
    if template.count(marker) != 1:
        raise ValueError('Missing cache manifest slot')
    worker = template.replace(marker, json.dumps(assets,sort_keys=True,separators=(',',':')))
    slot = "/* EDITION */ ''"
    if worker.count(slot) != 1:
        raise ValueError('Expected one versioned cache name')
    edition = hashlib.sha256(worker.encode()).hexdigest()[:16]
    (out/'reader-worker.js').write_text(worker.replace(slot, repr(edition)))
    client = (ROOT/'scripts/reader-start.js').read_text()
    if html.count('</body>') != 1:
        raise ValueError('Expected one reader body')
    (out/'index.html').write_text(html.replace('</body>', '<script>\n'+client+'</script>\n</body>'))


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
    subprocess.run([sys.executable, str(ROOT/'scripts/pack_map.py'), '--check', str(out)],
                   check=True, timeout=45)
    people = json.loads((out / 'data/people/people.json').read_text())['people']
    directory = json.loads((out / 'data/people/reader/index.json').read_text())
    if [p['id'] for p in people] != [p['id'] for p in directory['people']]:
        raise ValueError('Published directory differs from catalog')
    guide = json.loads((out/'data/people/reader/guide.json').read_text())
    if guide['revisions'] != directory['revisions'] or not guide['volumes']:
        raise ValueError('Invalid startup directory')
    for key, expected in guide['volumes'].items():
        if not re.fullmatch(r'labels-[0-9]{2}', key):
            raise ValueError('Invalid caption file')
        path = out / 'data/people/reader' / (key + '.json')
        if not path.is_file() or json.loads(path.read_text())['version'] != expected:
            raise ValueError('Missing or stale captions ' + key)
    if json.loads((out/'data/people/reader/notes.json').read_text())['version'] != guide['notes']:
        raise ValueError('Stale reading notes')
    for key in ('short','longer'):
        section = out/'data/people/reader'/(key+'.json')
        if json.loads(section.read_text())['version'] != guide['workSections'][key]:
            raise ValueError('Stale work section ' + key)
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
    write_reader_cache(out, directory, guide)
    version = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    status = {'mode': 'read-only', 'commit': version, 'people': len(people),
              'lives': sum(bool(p.get('life_story')) for p in people)}
    (out / 'health.json').write_text(json.dumps(status) + '\n')
    print(f"Exported {len(paths)} files", status)


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
