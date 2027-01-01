"""Portable publication gates; these tests do not submit any model jobs."""
import hashlib
import http.client
import json
from pathlib import Path
import re
import threading
import unittest

import serve_people

ROOT = Path(__file__).resolve().parents[1]


class PublicationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT / 'data/people/people.json').read_text())
        cls.server = serve_people.ThreadingHTTPServer(('127.0.0.1', 0), serve_people.Handler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, path, method='GET', body=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request(method, path, body=body, headers=headers or {})
        response = conn.getresponse()
        result = response.status, response.read()
        conn.close()
        return result

    def test_catalog_depth_and_era_coverage(self):
        people = self.data['people']
        self.assertEqual(len(people), 1332)
        self.assertEqual(len({p['id'] for p in people}), len(people))
        focused = [p for p in people if p.get('life_story')]
        self.assertGreaterEqual(len(focused), 1285)
        self.assertTrue(all(p.get('life_story') for p in people if p.get('supplement')))
        self.assertGreaterEqual(sum('suitang' in p['periods'] and '诗人' in p['roles'] for p in focused), 20)
        self.assertGreaterEqual(sum('song' in p['periods'] and '词人' in p['roles'] for p in focused), 20)
        self.assertGreaterEqual(sum('ming' in p['periods'] for p in focused), 10)
        self.assertGreaterEqual(sum(len(p['life_story']['chapters']) for p in focused), 8113)
        self.assertGreaterEqual(sum(bool(w.get('full_text')) for p in focused for w in p['life_story']['works']), 807)
        profiles = [p['atlas'] for p in people if p.get('atlas')]
        self.assertEqual(len(profiles), 215)
        self.assertEqual(sum(len(p['entries']) for p in profiles), 1084)
        self.assertEqual(sum(p.get('date_status') == 'reference' for p in people), 219)
        self.assertEqual(sum(bool(p.get('personal_name')) for p in people), 232)
        ids = {p['id'] for p in people}
        self.assertEqual(len(self.data['era_registry']), 567)
        self.assertTrue(all(row['person_id'] in ids for row in self.data['era_registry']))

    def test_reading_edition_and_dynasty_entry(self):
        people = self.data['people']
        index = {p['id']:p for p in people}
        links = [r for p in people for r in p.get('connections', [])]
        self.assertEqual(len(links), 2 * 1153)
        self.assertEqual(sum(bool(r['year']) for r in links), 2 * 862)
        self.assertEqual(sum(bool(p.get('king_sequence')) for p in people), 67)
        self.assertTrue(all(c['id'] in index for c in links))
        html = (ROOT / 'index.html').read_text()
        self.assertIn('min="-1600"', html)
        self.assertIn('<h2 id="dynasty-title">商</h2>', html)
        self.assertIn('商代开端', html)
        for script in ('people_early.js', 'people_origins.js'):
            self.assertTrue((ROOT / 'js' / script).is_file())
            self.assertLess(html.index('src="js/' + script), html.index('id="atlas-app-script"'))
        info = json.loads((ROOT / 'PUBLICATION.json').read_text())['catalog']
        self.assertEqual(info['first_year'], -1600)
        self.assertEqual(info['relationships'], len(links)//2)
        lives = [p['life_story'] for p in people if p.get('life_story')]
        self.assertEqual(info['focused_lives'], len(lives))
        for key in ('works', 'chapters', 'appraisals'):
            self.assertEqual(info[key], sum(len(life.get(key, [])) for life in lives))
        self.assertEqual(info['appraisal_passages'], sum(
            bool(v.get('passage')) for life in lives for v in life.get('appraisals', [])))
        self.assertEqual(info['dated_chapters'], sum(
            chapter['year'] is not None for life in lives for chapter in life['chapters']))
        self.assertEqual(info['chronicle_pick_years'], len(self.data['chronicle_picks']))
        self.assertGreaterEqual(info['appraisals'], 2239)
        self.assertGreaterEqual(info['appraisal_passages'], 2214)
        self.assertEqual(info['reading_links'], sum(len(p.get('reading_links', [])) for p in people))
        notes = [p['supplement'] for p in people if p.get('supplement')]
        self.assertGreaterEqual(len(notes), 879)
        self.assertEqual(info['reading_notes'], len(notes))
        self.assertEqual(info['wikipedia_notes'], sum(bool(note.get('wikipedia')) for note in notes))
        xu = index['xu_guangqi']['life_story']['works'][0]
        self.assertIn('由顯入微', xu['full_text'])
        self.assertTrue(xu['full_text'].endswith('吳淞徐光啟書。'))
        self.assertNotIn('凡三易稿', xu['full_text'])
        for p in people:
            for work in p.get('life_story',{}).get('works',[]):
                self.assertNotIn('返回頂部', work['full_text'])
                self.assertNotIn('参阅维基百科中的', work['full_text'])

    def test_front_door(self):
        """The star goes to this repository, the thanks to the original, the shared card to a real picture."""
        html = (ROOT / 'index.html').read_text()
        own, original = 'https://github.com/yxjsxy/jiangshan-people', 'https://github.com/DeanChensj/jiangshan-map'
        links = dict(re.findall(r'<a id="([\w-]+)"[^>]*? href="([^"]+)"', html))
        self.assertEqual(links['act-github-star'], own)
        self.assertEqual(links['lnk-more-github'], own)
        self.assertEqual(links['lnk-more-upstream'], original)
        self.assertIn(own, (ROOT / 'js/atlas_quiz.js').read_text())
        # The square on the score card is drawn from a matrix. It must lead to this edition as well.
        poster = (ROOT / 'js/quiz_poster.js').read_text()
        self.assertIn("SHARE_URL_FULL = 'https://yxjsxy.github.io/jiangshan-people/?quiz=1'", poster)
        self.assertNotIn('deanchen.me', poster)
        rows = re.findall(r"^    '([01]{33})',$", poster, re.M)
        self.assertEqual(len(rows), 33)
        self.assertEqual(hashlib.sha256(''.join(rows).encode()).hexdigest()[:16], 'b957b9d2c0ebc435')
        image = re.search(r'property="og:image" content="https://yxjsxy\.github\.io/jiangshan-people/([^"]+)"', html)[1]
        data = (ROOT / image).read_bytes()
        self.assertEqual(data[:2], b'\xff\xd8')
        self.assertLess(len(data), 400_000)
        for name in re.findall(r'\]\((docs/screenshots/[^)]+)\)', (ROOT / 'README.md').read_text()):
            self.assertTrue((ROOT / name).is_file(), name)
        self.assertIn(original, (ROOT / 'README.md').read_text())

    def test_editorial_coverage(self):
        people = {p['id']:p for p in self.data['people']}
        other = {'qing', 'modern', 'minguo', 'contemporary'}
        fallback, indirect = set(), set()
        for p in people.values():
            if p.get('added_on'):
                self.assertNotIn('supplement', p)
                self.check_added_life(p)
                continue
            if p['name'] == '顺治帝' or other.intersection(p['periods']):
                self.assertNotIn('supplement', p)
                continue
            with self.subTest(person=p['id']):
                note = p['supplement']
                self.assertTrue(note['keyword'] and len(note['text']) >= 24)
                ids = {s['id'] for s in p['sources']}
                wiki = note.get('wikipedia')
                if wiki:
                    self.assertEqual(wiki['url'], 'https://zh.wikipedia.org/w/index.php?oldid=' + str(wiki['revision']))
                    self.assertTrue(wiki['locator'] and wiki['revised'] <= wiki['checked'])
                    if wiki['kind'] != '人物':
                        self.assertFalse(wiki.get('facts'))
                        indirect.add(p['name'])
                else:
                    self.assertIn(note['source_id'], ids)
                    fallback.add(p['name'])
                for link in p.get('reading_links', []):
                    self.assertIn(link['id'], people)
                    self.assertNotEqual(p['id'], link['id'])
                if p.get('portrait_available'):
                    self.assertTrue(p.get('life_story'))
                life = p.get('life_story')
                if not life:
                    continue
                self.assertEqual(life['intro'], p['bio'])
                self.assertEqual(life['legacy'], p['achievement'])
                self.assertGreaterEqual(len(life['chapters']), 4)
                dated = [c['year'] for c in life['chapters'] if c['year'] is not None]
                self.assertEqual(dated, sorted(dated))
                self.assertTrue(life['appraisals'])
                for v in life['appraisals']:
                    self.assertIn(v['source_id'], ids)
                    self.assertTrue(v['author'] and v['text'] and v['locator'])
                    if 'passage' in v:
                        self.assertIn(v['locator'], v['passage'])
                        self.assertLessEqual(len(v['passage']), 240)
                        if 'reading' in v:
                            self.assertIn(v['locator'], v['reading'])
                            strip = str.maketrans('', '', '，。．、？！「」『』《》')
                            self.assertEqual(v['passage'].translate(strip), v['reading'].translate(strip))
                        self.assertNotRegex(v['passage'], r'编辑|編輯|\[|\]|[<>]')
                for work in life['works']:
                    self.assertIn(work['source']['id'], ids)
                    self.assertTrue(work['full_text'] and work['context'] and work['date_note'])
        self.assertEqual(fallback, {'辛余靡', '师酉', '李克'})
        self.assertEqual(indirect, {'盂', '史墙', '雍姬', '密康公母'})

    def check_added_life(self, p):
        """2026-12-24 增补的传记没有百科补记，改以逐章原文为准。"""
        ids = {s['id'] for s in p['sources']}
        life = p['life_story']
        self.assertEqual(life['intro'], p['bio'])
        self.assertEqual(life['legacy'], p['achievement'])
        self.assertGreaterEqual(len(life['chapters']), 4)
        dated = [c['year'] for c in life['chapters'] if c['year'] is not None]
        self.assertEqual(dated, sorted(dated))
        if p['birth'] is not None and dated:
            self.assertGreaterEqual(dated[0], p['birth'])
        if p['death'] is not None and dated:
            self.assertLessEqual(dated[-1], p['death'] + 1)
        self.assertGreaterEqual(sum('passage' in c for c in life['chapters']), 3)
        for c in life['chapters']:
            self.assertTrue(c['title'] and c['text'] and c['time_label'] and c['place'])
            self.assertLessEqual(set(c['source_ids']), ids)
        self.assertTrue(life['appraisals'])
        for v in life['appraisals']:
            self.assertIn(v['source_id'], ids)
            self.assertIn(v['locator'], v['passage'])
            self.assertLessEqual(len(v['passage']), 240)

    def test_second_voices_differ_and_carry_their_source(self):
        """补写的第二条评价：另一位评者，自带原文，不与页内已有引文重复。"""
        from scripts.enrich_people import simplified
        plain = simplified()
        count = 0
        for p in self.data['people']:
            voices = (p.get('life_story') or {}).get('appraisals', [])
            for v in voices:
                if not v.get('added_on'):
                    continue
                count += 1
                with self.subTest(person=p['name']):
                    self.assertIn(v['source_id'], {s['id'] for s in p['sources']})
                    self.assertIn(v['locator'], v['passage'])
                    self.assertTrue(45 <= len(v['text']) <= 130)
                    others = [o for o in voices if o is not v]
                    self.assertTrue(others)
                    self.assertNotIn(v['author'], [o['author'] for o in others])
                    for o in others:
                        if o.get('passage'):
                            self.assertNotIn(plain(v['passage']), plain(o['passage']))
        self.assertGreaterEqual(count, 655)

    def test_pages_carry_no_drafting_tool_names(self):
        """页面、图注与数据里不出现写作或绘图工具的名字。"""
        names = re.compile(r'claude|openai|codex|chatgpt|(?<!phil)anthropic|qwen|通义千问', re.I)
        shown = [ROOT / 'index.html', ROOT / 'PUBLIC_ABOUT.html', ROOT / 'PUBLICATION.json']
        shown += [*(ROOT / 'js').glob('*.js'), *(ROOT / 'css').glob('*.css'), *(ROOT / 'data/people').rglob('*.json')]
        for path in shown:
            with self.subTest(path=path.name):
                self.assertIsNone(names.search(path.read_text()))

    def test_every_work_has_an_appreciation_and_quotes_the_text(self):
        from scripts.enrich_people import simplified
        plain = simplified()
        count = 0
        for p in self.data['people']:
            for work in (p.get('life_story') or {}).get('works', []):
                with self.subTest(work=p['name'] + work['title']):
                    self.assertGreaterEqual(len(work['appreciation']), 40)
                    body = plain(work['full_text'] + work['quote'] + work['title'])
                    for phrase in re.findall('「([^」]+)」', work['appreciation']):
                        self.assertIn(plain(phrase), body)
                    count += 1
        info = json.loads((ROOT / 'PUBLICATION.json').read_text())['catalog']
        self.assertEqual(info['appreciations'], count)

    def test_enrichment_is_reproducible(self):
        from scripts.enrich_people import CATALOG, Editor
        editor = Editor()
        editor.apply()
        self.assertEqual(json.dumps(editor.data, ensure_ascii=False, separators=(',', ':')), CATALOG.read_text())

    def test_reading_paths_and_reproduction_files(self):
        info = json.loads((ROOT / 'PUBLICATION.json').read_text())['catalog']
        people = self.data['people']
        scenes = self.data['read_together']
        self.assertEqual(info['read_together_years'], len(scenes))
        self.assertEqual(info['read_together_entries'], sum(len(v['entries']) for v in scenes.values()))
        self.assertEqual(info['calendar_notes'], len(self.data['calendar_notes']))
        self.assertEqual(info['itineraries'], sum(bool(p.get('itinerary')) for p in people))
        self.assertEqual(info['itinerary_stops'], sum(len(p.get('itinerary', [])) for p in people))
        self.assertEqual(info['historical_portraits'], sum(bool(p.get('historical_portrait')) for p in people))
        catalog = json.loads((ROOT / 'data/people/folio-sources.json').read_text())
        self.assertEqual(info['folios'], len(catalog))
        self.assertGreaterEqual(len(catalog), 29)
        appeared = set()
        for p in people:
            life = p.get('life_story', {})
            for entry in life.get('works', []) + life.get('chapters', []):
                for plate in entry.get('folios', []):
                    row = catalog[plate['id']]
                    appeared.add(plate['id'])
                    self.assertEqual({k: row[k] for k in plate if k != 'id'},
                                     {k: v for k, v in plate.items() if k != 'id'})
        self.assertEqual(appeared, set(catalog))
        for key, row in catalog.items():
            with self.subTest(plate=key):
                self.assertIn(row['license'], {'Public domain', 'CC0', 'CC0 1.0'})
                self.assertTrue(row['source_url'].startswith('https://'))
                for field in ('file', 'preview'):
                    path = ROOT / row[field]
                    self.assertEqual(path.parent, ROOT / 'assets/people-folios')
                    self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),
                                     row[field + '_sha256'])

    def test_all_reviewed_portraits_reach_their_reader_cards(self):
        by_id = {p['id']: p for p in self.data['people']}
        portraits = json.loads((ROOT / 'data/people/portrait-sources.json').read_text())['portraits']
        self.assertEqual(set(portraits), {key for key, p in by_id.items() if p.get('historical_portrait')})
        self.assertGreaterEqual(len(portraits), 451)
        for key, info in portraits.items():
            with self.subTest(person=key):
                self.assertEqual(by_id[key]['historical_portrait'], info)
                self.assertEqual(by_id[key]['portrait'], info['file'])
                self.assertEqual(hashlib.sha256((ROOT / info['file']).read_bytes()).hexdigest(), info['sha256'])
                self.assertTrue(info['artist'] and info['license'] and info['source_url'].startswith('https://'))
                self.assertEqual(info['review_status'], 'approved_source_and_visual_review')

    def test_sources_and_images_are_usable(self):
        for person in self.data['people']:
            with self.subTest(person=person['id']):
                self.assertTrue(person['sources'])
                for source in person['sources']:
                    self.assertTrue(source['url'].startswith('https://'))
                    self.assertTrue(source['cached_text'].startswith('https://'))
                if person['portrait_available']:
                    self.assertTrue((ROOT / person['portrait']).is_file())
                    preview = ROOT / person['portrait_preview']
                    self.assertEqual(preview.parent, ROOT / 'assets/people-previews')
                    self.assertEqual(preview.read_bytes()[8:12], b'WEBP')
                    self.assertLess(preview.stat().st_size,64*1024)
                if person.get('life_story'):
                    source_ids = {s['id'] for s in person['sources']}
                    for chapter in person['life_story']['chapters']:
                        self.assertLessEqual(set(chapter['source_ids']), source_ids)
                    scene = person['life_story'].get('scene')
                    if scene:
                        self.assertTrue((ROOT / scene['file']).is_file())

    def test_restricted_geometry_is_absent_and_references_are_valid(self):
        for filename in ['atlas_boot.js', 'atlas_snapshots.js', *sorted((ROOT/'js/snapshots').glob('*.js'))]:
            text = (ROOT / 'js' / filename).read_text()
            data = json.JSONDecoder().raw_decode(text.split('const D = ', 1)[1])[0]
            for snapshot in data['d'].values():
                if isinstance(snapshot, dict):
                    self.assertEqual(snapshot.get('prefectures'), [])
                    self.assertNotIn('prefRef', snapshot)
                    indices = snapshot.get('polities', []) + snapshot.get('regions', [])
                else:
                    indices = snapshot
                self.assertTrue(all(0 <= i < len(data['f']) for i in indices))
            for feature in data['f']:
                shape = feature.get('shape', {})
                indices = list(shape.get('_p', []))
                for polygon in shape.get('_m', []):
                    indices.extend(polygon)
                self.assertTrue(all(0 <= i < len(data['r']) for i in indices))
        self.assertFalse((ROOT / 'data/atlas').exists())

    def test_no_local_configuration_or_upstream_telemetry(self):
        self.assertNotIn('atlas_track.js', (ROOT / 'index.html').read_text())
        self.assertFalse((ROOT / 'js/atlas_track.js').exists())
        self.assertNotIn('feedback.deanchen.me', (ROOT / 'js/atlas_feedback.js').read_text())
        for path in ROOT.rglob('*'):
            if '.git' in path.parts or '.local' in path.parts:
                continue
            if path.is_file() and path.suffix in ('.html', '.js', '.py', '.json', '.md'):
                # Construct the scan term without making the test itself match it.
                text = path.read_text()
                for home in ('Users', 'home'):
                    self.assertNotIn('/' + home + '/', text, str(path))

    def test_workbench_and_reader_modes(self):
        self.assertIn('window.JIANGSHAN_PUBLIC=true;', (ROOT / 'index.html').read_text())
        code, body = self.request('/')
        self.assertEqual(code, 200)
        self.assertIn(b'window.JIANGSHAN_PUBLIC=false;', body)
        code, body = self.request('/health')
        self.assertEqual(json.loads(body)['people'], len(self.data['people']))
        self.assertEqual(self.request('/data/people/people.json')[0], 200)

    def test_zoomed_map_keeps_the_terrain_index(self):
        from scripts.build_pages import included, validate_terrain

        self.assertTrue(included(Path('assets/terrain/index.json')))
        self.assertFalse(included(Path('assets/terrain/other.json')))
        self.assertFalse(included(Path('assets/people/generated/index.json')))
        validate_terrain(ROOT)

    def test_map_downloads_only_published_era_files_and_keeps_a_fallback(self):
        html = (ROOT / 'index.html').read_text()
        from scripts.pack_map import pack
        from scripts.build_pages import included
        self.assertNotIn('src="js/atlas_snapshots.js', html)
        self.assertLess(html.index('id="reader-map-routes"'), html.index('id="atlas-app-script"'))
        count, phases = pack(ROOT, check=True)
        self.assertEqual(count, 18)
        self.assertGreaterEqual(phases, 200)
        for path in (ROOT/'js/snapshots').glob('*.js'):
            self.assertTrue(included(path.relative_to(ROOT)))
            self.assertNotIn('ATLAS_FULL_SNAPSHOTS_LOADED = true', path.read_text())
        self.assertFalse(included(Path('js/snapshots/other.json')))
        self.assertIn('ATLAS_FULL_SNAPSHOTS_LOADED = true', (ROOT / 'js/atlas_snapshots.js').read_text())

    def test_private_paths_and_untrusted_model_requests_are_blocked(self):
        for path in ('/.git/config', '/.local/interactive-jobs/test.json', '/serve_people.py', '/scripts/local/generate_portraits.py'):
            self.assertEqual(self.request(path)[0], 404)
        self.assertEqual(self.request('/api/portraits', 'POST', '{}')[0], 403)
        trusted_host = {'Host': f'127.0.0.1:{serve_people.PORT}', 'Content-Type': 'application/json'}
        code, _ = self.request('/api/portraits', 'POST', '{"person":"missing","prompt":"test"}', trusted_host)
        self.assertEqual(code, 400)
        self.assertEqual(len(serve_people.jobs), 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
