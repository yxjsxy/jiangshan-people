"""Generate era downloads from the already-filtered public map only.

The full bundle stays available for comparisons, place searches and recovery.
Reuse the boot decoder to avoid maintaining a second geometry codec.
"""
from pathlib import Path
import argparse
import copy
import hashlib
import json
import re


def compact(value):
    return json.dumps(value, separators=(',', ':'), ensure_ascii=False)


def split_literal(text, marker='const D = '):
    start = text.index(marker) + len(marker)
    value, consumed = json.JSONDecoder().raw_decode(text[start:])
    return text[:start], value, text[start + consumed:]


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()[:10]


def era_data(full, keys):
    # Never copy a whole feature or ring table into a slice. Retain the exact
    # topology, feature order, labels and any regionRef dependencies.
    parts = {}
    todo = list(keys)
    for key in todo:
        if key in parts:
            continue
        source = full['d'][key]
        if source.get('prefectures') or 'prefRef' in source:
            raise ValueError('Refusing to export unfiltered geometry')
        parts[key] = copy.deepcopy(source)
        if source.get('regionRef'):
            todo.append(source['regionRef'])

    ids = {}
    rings = {}
    features = []

    def ring(i):
        return rings.setdefault(i, len(rings))

    def feature(i):
        if i not in ids:
            ids[i] = len(features)
            item = copy.deepcopy(full['f'][i])
            shape = item.get('shape', {})
            if '_p' in shape:
                shape['_p'] = [ring(r) for r in shape['_p']]
            if '_m' in shape:
                shape['_m'] = [[ring(r) for r in poly] for poly in shape['_m']]
            features.append(item)
        return ids[i]

    for snap in parts.values():
        for key in ('polities', 'regions'):
            if key in snap:
                snap[key] = [feature(i) for i in snap[key]]
    return {'r': [full['r'][i] for i in rings], 'f': features, 'd': parts}


def pack(root, check=False):
    def put(path, contents):
        file = root / path
        if file.is_file() and contents == file.read_text():
            return
        if check:
            raise ValueError('Missing or stale public map file: ' + str(path))
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_text(contents)

    folder = root / 'js'
    before, boot, after = split_literal((folder/'atlas_boot.js').read_text())
    full = split_literal((folder/'atlas_snapshots.js').read_text())[1]
    eras = split_literal((folder/'map_data.js').read_text(), 'window.DYNASTY_DATA = ')[1]
    seen = set(boot['d'])
    if seen != {'neighbors', 's_zhanguo_a'} or 'ATLAS_FULL_SNAPSHOTS_LOADED = true' in after:
        raise ValueError('Unexpected boot decoder')
    if any(v.get('prefectures') or 'prefRef' in v for v in boot['d'].values() if isinstance(v, dict)):
        raise ValueError('Refusing unfiltered boot map')
    table = {}
    for era in eras:
        name = era['key']
        if not re.fullmatch('[a-z]+', name) or name in table:
            raise ValueError(name)
        keys = [phase['snap'] for phase in era.get('phases', []) if 'snap' in phase]
        if name == 'prc':
            keys = ['s_prc']
        if not keys:
            raise ValueError('No phases for ' + name)
        data = era_data(full, keys)
        seen.update(data['d'])
        path = Path('js/snapshots') / (name + '.js')
        contents = before.replace('Historical Atlas Boot Seed', 'Jiangshan People dynasty snapshot · ' + name) + compact(data) + after
        put(path, contents)
        table[name] = [era['fromYear'], fingerprint(root / path)]
    if seen != set(full['d']):
        raise ValueError('Incomplete phase coverage ' + repr(seen ^ set(full['d'])))
    if set(p.stem for p in (folder/'snapshots').glob('*.js')) != set(table):
        raise ValueError('Unexpected era download')
    html = (root/'index.html').read_text()
    html = re.sub(r'  <script id="reader-map-routes">.*?</script>\n', '', html, flags=re.S)
    # A shared boundary year belongs to the later era, just as in _findDynastyIndex.
    hint = '''  <script id="reader-map-routes">
    window.JIANGSHAN_MAP_CHUNKS = ''' + compact(table) + ''';
    (function () {
      var year = new URLSearchParams(location.search).get('year');
      if (!/^-?[0-9]+$/.test(year) || !Number(year)) return;
      var routes = window.JIANGSHAN_MAP_CHUNKS;
      var key = Object.keys(routes).reverse().find(function (k) {return Number(year) >= routes[k][0];});
      if (!key || Number(year) === -403) return;
      // The self-contained decoder merges into the same dictionary as the
      // seed, in either order. Decode a shared link's map before the atlas
      // lays out its labels, without holding up the reader on a slow link.
      var src = 'js/snapshots/' + key + '.js?v=' + routes[key][1];
      var first = window.JiangshanFirstMap = {key: key, src: src};
      first.ready = new Promise(function (done) {
        var tag = document.createElement('script');
        tag.async = true;
        tag.fetchPriority = 'high';
        tag.onload = function () { first.loaded = true; done(); };
        tag.onerror = function () { tag.remove(); done(); };
        tag.src = src;
        document.head.appendChild(tag);
      });
    })();
  </script>
'''
    marker = '  <link rel="stylesheet" href="css/style.css'
    if marker not in html or 'src="js/atlas_snapshots.js' in html:
        raise ValueError('Unexpected blocking map script or missing stylesheet')
    html = html.replace(marker, hint + marker, 1)
    # Stamp *exported* lazy scripts, too. Some differ from their upstream
    # versions, so the original editor's digest would miss the reader cache.
    lazy = {'snapshots': 'atlas_snapshots', 'i18n': 'i18n_dict', 'lore': 'lore_detail',
            'pinyin': 'event_pinyin', 'hant': 'zh_hant', 'quiz': 'atlas_quiz',
            'quiz-poster': 'quiz_poster', 'narrator': 'atlas_narrator',
            'sources': 'milestone_sources', 'person': 'atlas_person',
            'genealogy': 'atlas_genealogy', 'feedback': 'atlas_feedback'}
    for key, bundle in lazy.items():
        label = 'data-v-' + key
        version = fingerprint(folder / (bundle + '.js'))
        html, count = re.subn(label + r'="[^"]+"', label + '="' + version + '"', html)
        if count != 1:
            raise ValueError('Expected one lazy script version: ' + key)
        html = re.sub(r"'js/" + bundle + r"\.js\?v=[\w-]+'", "'js/" + bundle + '.js?v=' + version + "'", html)
    html = re.sub(r'((?:src|href)=")((?:js|css)/[a-z_]+\.(?:js|css))(?:\?v=[\w-]+)?(")',
                  lambda m: m[1]+m[2]+'?v='+fingerprint(root / m[2])+m[3], html)
    html = re.sub(r'(assets/terrain_relief(?:_mobile)?\.webp)(?:\?v=[\w-]+)?',
                  lambda m: m[1]+'?v='+fingerprint(root / m[1]), html)
    put('index.html', html)
    return len(table), len(seen)-1


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('root', nargs='?', type=Path, default=Path(__file__).resolve().parents[1])
    ap.add_argument('--check', action='store_true')
    ns = ap.parse_args()
    count, snapshots = pack(ns.root, ns.check)
    print(f'{count} public era files, {snapshots} map snapshots')
