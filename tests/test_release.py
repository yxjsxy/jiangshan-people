"""Portable publication gates; these tests do not submit any model jobs."""
import http.client
import json
from pathlib import Path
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
        self.assertEqual(len(people), 936)
        self.assertEqual(len({p['id'] for p in people}), len(people))
        focused = [p for p in people if p.get('life_story')]
        self.assertEqual(len(focused), 133)
        self.assertGreaterEqual(sum('suitang' in p['periods'] and '诗人' in p['roles'] for p in focused), 20)
        self.assertGreaterEqual(sum('song' in p['periods'] and '词人' in p['roles'] for p in focused), 20)
        self.assertGreaterEqual(sum('ming' in p['periods'] for p in focused), 10)
        self.assertEqual(sum(len(p['life_story']['chapters']) for p in focused), 551)
        self.assertEqual(sum(bool(w.get('full_text')) for p in focused for w in p['life_story']['works']), 72)
        profiles = [p['atlas'] for p in people if p.get('atlas')]
        self.assertEqual(len(profiles), 193)
        self.assertEqual(sum(len(p['entries']) for p in profiles), 999)
        self.assertEqual(sum(p.get('date_status') == 'reference' for p in people), 219)
        self.assertEqual(sum(bool(p.get('personal_name')) for p in people), 232)
        ids = {p['id'] for p in people}
        self.assertEqual(len(self.data['era_registry']), 567)
        self.assertTrue(all(row['person_id'] in ids for row in self.data['era_registry']))

    def test_reading_edition_and_dynasty_entry(self):
        people = self.data['people']
        index = {p['id']:p for p in people}
        links = [r for p in people for r in p.get('connections', [])]
        self.assertEqual(len(links), 2 * 424)
        self.assertEqual(sum(bool(r['year']) for r in links), 2 * 240)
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
        self.assertEqual(info['works'], 72)
        self.assertEqual(info['chapters'], 551)
        xu = index['xu_guangqi']['life_story']['works'][0]
        self.assertIn('由顯入微', xu['full_text'])
        self.assertTrue(xu['full_text'].endswith('吳淞徐光啟書。'))
        self.assertNotIn('凡三易稿', xu['full_text'])
        for p in people:
            for work in p.get('life_story',{}).get('works',[]):
                self.assertNotIn('返回頂部', work['full_text'])
                self.assertNotIn('参阅维基百科中的', work['full_text'])

    def test_sources_and_images_are_usable(self):
        for person in self.data['people']:
            with self.subTest(person=person['id']):
                self.assertTrue(person['sources'])
                for source in person['sources']:
                    self.assertTrue(source['url'].startswith('https://'))
                    self.assertTrue(source['cached_text'].startswith('https://'))
                if person['portrait_available']:
                    self.assertTrue((ROOT / person['portrait']).is_file())
                if person.get('life_story'):
                    self.assertTrue(person['portrait_available'])
                    source_ids = {s['id'] for s in person['sources']}
                    for chapter in person['life_story']['chapters']:
                        self.assertLessEqual(set(chapter['source_ids']), source_ids)
                    scene = person['life_story'].get('scene')
                    if scene:
                        self.assertTrue((ROOT / scene['file']).is_file())

    def test_restricted_geometry_is_absent_and_references_are_valid(self):
        for filename in ('atlas_boot.js', 'atlas_snapshots.js'):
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
                self.assertNotIn('/' + 'Users' + '/' + 'karlyang', path.read_text(), str(path))

    def test_workbench_and_reader_modes(self):
        self.assertIn('window.JIANGSHAN_PUBLIC=true;', (ROOT / 'index.html').read_text())
        code, body = self.request('/')
        self.assertEqual(code, 200)
        self.assertIn(b'window.JIANGSHAN_PUBLIC=false;', body)
        code, body = self.request('/health')
        self.assertEqual(json.loads(body)['people'], 936)
        self.assertEqual(self.request('/data/people/people.json')[0], 200)

    def test_full_map_bundle_loads_before_the_application(self):
        html = (ROOT / 'index.html').read_text()
        self.assertLess(html.index('src="js/atlas_snapshots.js'), html.index('id="atlas-app-script"'))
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
