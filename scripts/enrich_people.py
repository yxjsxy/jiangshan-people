"""把 data/people/history/ 中的编辑稿并入 people.json。

可重复运行：每次先移除上次并入的内容，再从文本稿重建。只用标准库与 OpenCC 词表
（js/zh_hant.js 同源），不联网。运行后请再执行 node scripts/pack_people.cjs。
"""
import json
from pathlib import Path
import re
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
NOTES = ROOT / 'data/people/history'
CATALOG = ROOT / 'data/people/people.json'
# 补写以前的短条目。留在仓库里，重跑时先恢复原状。
ORIGINALS = NOTES / 'enriched-originals.json'
ADDED = '2026-12-24'
VOICES_ADDED = '2026-12-25'
PUNCT = re.compile(r'[\s，。、？！；：“”‘’「」『』《》〈〉·（）()\-—…\[\]〔〕]')
VARIANTS = str.maketrans('逺絶裏裡鬂鬢徧髪郷㸃爲牀羣峯滙覔慇懃擧睂銷迴谿髙巳㡬㕓濶呑囬栢甞隂凴歛着並乾疎決託閒間於鬆閑韆絃鞦儘',
                         '远绝里里鬓鬓遍发乡点为床群峰汇觅殷勤举眉销回溪高已几廛阔吞回柏尝阴凭敛著并干疏决托闲间于松闲千弦秋尽')


def rows(name):
    for line in (NOTES / name).read_text().splitlines():
        if line and not line.startswith('#'):
            yield line.split('|')


def simplified():
    """用站内繁简字表归一化，供逐字核对引文。"""
    text = (ROOT / 'js/zh_hant.js').read_text()
    part = {k: re.search(rf'const {k} = "([^"]+)"', text)[1] for k in ('S_CHARS', 'T_CHARS', 'EXTRA_T', 'EXTRA_S')}
    table = dict(zip(part['T_CHARS'], part['S_CHARS'])) | dict(zip(part['EXTRA_T'], part['EXTRA_S']))
    table = str.maketrans(table)
    return lambda s: PUNCT.sub('', s.translate(VARIANTS).translate(table).translate(VARIANTS))


def number(value):
    return int(value) if value else None


class Editor:
    def __init__(self):
        self.data = json.loads(CATALOG.read_text())
        self.plain = simplified()
        self.passages = json.loads((NOTES / 'passages-added.json').read_text())
        self.people = self.data['people']
        self.reset()
        self.by_id = {p['id']: p for p in self.people}

    def reset(self):
        """撤下以前并入的条目，保证重跑不会叠加。"""
        added = {p['id'] for p in self.people if p.get('added_on')}
        originals = json.loads(ORIGINALS.read_text()) if ORIGINALS.exists() else {}
        self.people[:] = [p for p in self.people if p['id'] not in added]
        for p in self.people:
            p.pop('brief', None)
            p.pop('facts', None)
            before = originals.get(p['id'])
            if before is not None:
                for key in ('bio', 'achievement', 'life_story', 'profile_level'):
                    if key in before:
                        p[key] = before[key]
                    else:
                        p.pop(key, None)
            life = p.get('life_story')
            if life:
                life['works'] = [w for w in life['works'] if not w.get('added_on')]
                for work in life['works']:
                    work.pop('appreciation', None)
                for chapter in life['chapters']:
                    if chapter.get('passage', {}).get('added_on'):
                        del chapter['passage']
                life['appraisals'] = [a for a in life.get('appraisals', []) if not a.get('added_on')]
            p['sources'] = [s for s in p['sources'] if not s['id'].startswith('book_added_')]
            if p.get('connections'):
                p['connections'] = [c for c in p['connections'] if not c.get('added_on')]
                if not p['connections']:
                    del p['connections']

    def cite(self, person, ref):
        """给人物登记一处出处，返回来源编号。"""
        entry = self.passages[ref]
        for s in person['sources']:
            if s['id'].startswith('book_added_') and s['url'] == entry['url'] and s['locator'] == entry['locator']:
                return s['id']
        n = sum(s['id'].startswith('book_added_') for s in person['sources']) + 1
        direct = '/wiki/' in entry['url']
        person['sources'].append({
            'id': f'book_added_{n}', 'title': entry['title'], 'url': entry['url'],
            'type': '古籍原文 · ' + ('维基文库同卷' if direct else '维基文库检索'),
            'locator': entry['locator'],
            'note': f'{"页内" if direct else "站内"}检索「{entry["locator"]}」。引文据古籍电子文本核对，异体字与标点可能与所链版本不同。',
            'checked_on': entry.get('checked', ADDED), 'cached_text': entry['url'],
        })
        return f'book_added_{n}'

    def passage(self, person, ref):
        entry = self.passages[ref]
        row = {'source_id': self.cite(person, ref), 'locator': entry['locator'], 'text': entry['text']}
        if entry.get('reading'):
            row['reading'] = entry['reading']
        return row

    def voice(self, person, author, text, ref):
        """一条署名评价，附所据原文。"""
        p = self.passage(person, ref)
        row = {'author': author, 'text': text, 'source_id': p['source_id'], 'locator': p['locator'], 'passage': p['text']}
        if 'reading' in p:
            row['reading'] = p['reading']
        return row

    def work(self, person, fields, ref=None):
        title, page, year, quotation, context, date_note, appreciation, text = fields
        text = text.replace('\\n', '\n')
        self.check(person['name'], title, appreciation, text)
        n = sum(s['id'].startswith('book_added_') for s in person['sources']) + 1
        locator = PUNCT.split(quotation)[0]
        # 「@页名」直接指到那一页，其余用站内检索。
        direct = page.startswith('@')
        page = page.removeprefix('@')
        source = {
            'id': f'book_added_{n}', 'title': title,
            'url': 'https://zh.wikisource.org/wiki/' + quote(page.replace(' ', '_'), safe='/()') if direct else
                   'https://zh.wikisource.org/w/index.php?search=' + quote('"' + locator + '"'),
            'type': '古籍原文 · ' + ('维基文库同卷' if direct else '维基文库检索'), 'locator': locator,
            'note': f'{"页" if direct else "站"}内检索「{locator}」。通行文本，版本间或有异字。',
            'checked_on': ADDED,
        }
        source['cached_text'] = source['url']
        person['sources'].append(source)
        year = number(year)
        chapters = person['life_story']['chapters']
        after = len(chapters) - 1
        key = self.plain(re.split('[·（]', title)[-1 if title.startswith('红楼梦') else 0])
        named = [i for i, c in enumerate(chapters) if key and key in self.plain(c['title'] + c['text'])]
        if year is not None:
            dated = [i for i, c in enumerate(chapters) if c['year'] is not None and c['year'] <= year]
            after = dated[-1] if dated else 0
        elif named:
            after = named[0]
        return {'title': title, 'page': page, 'after_chapter': after + 1, 'year': year, 'quote': quotation,
                'source': source, 'full_text': text, 'context': context, 'date_note': date_note,
                'appreciation': appreciation, 'added_on': ADDED}

    def check(self, name, title, appreciation, text):
        body = self.plain(text + title)
        for phrase in re.findall('「([^」]+)」', appreciation):
            if self.plain(phrase) not in body:
                raise ValueError(f'{name}《{title}》赏析引文与原文不符：{phrase}')

    # 文本稿 ---------------------------------------------------------------
    def lives(self):
        person, links = None, []
        self.originals = {}
        for f in rows('lives-added.txt'):
            kind = f[0]
            if kind == 'P':
                person = self.create(f)
            elif kind == 'E':
                person = self.by_id[f[1]]
                assert person['name'] == f[2], f
                self.originals[person['id']] = {
                    k: person[k] for k in ('bio', 'achievement', 'life_story', 'profile_level') if k in person}
                person['life_story'] = {'chapters': [], 'works': [], 'appraisals': []}
                person['profile_level'] = 'curated_biography'
            elif kind == 'B':
                person['brief'] = f[1]
            elif kind == 'T':
                life = person['life_story']
                life.update(title=f[1], intro=f[2], legacy=f[3], culture=f[4])
                person.update(bio=f[2], achievement=f[3])
            elif kind == 'C':
                refs = f[6].split(';')
                chapters = person['life_story']['chapters']
                chapter = {'year': number(f[3]), 'time_label': f[4], 'place': f[5], 'title': f[1], 'text': f[2],
                           'source_ids': [self.cite(person, r) for r in refs]}
                quoted = {c['passage']['text'] for c in chapters if 'passage' in c}
                if self.passages[refs[0]]['text'] not in quoted:
                    chapter['passage'] = self.passage(person, refs[0])
                chapters.append(chapter)
            elif kind == 'V':
                person['life_story']['appraisals'].append(self.voice(person, *f[1:4]))
            elif kind == 'W':
                person['life_story']['works'].append(self.work(person, f[1:9]))
            elif kind == 'R':
                links.append((person, f))
            else:
                raise ValueError(f)
        self.connect(links)
        for p in self.people:
            if p.get('added_on'):
                p['events'] = [{'year': c['year'], 'text': c['title'], 'source_ids': c['source_ids']}
                               for c in p['life_story']['chapters'] if c['year'] is not None]
                p['source_ids'] = [p['sources'][0]['id']]

    def create(self, f):
        birth, death = number(f[7]), number(f[8])
        start = number(f[11]) if len(f) > 11 else None
        end = number(f[12]) if len(f) > 12 else None
        assert f[1] not in self.by_id, f[1]
        person = {
            'id': f[1], 'name': f[2], 'aliases': [a for a in f[3].split(',') if a],
            'roles': [r for r in f[4].split(',') if r], 'dynasty': f[5].split(',')[0], 'periods': f[5].split(','),
            'birth': birth, 'death': death, 'filter_start': start or birth, 'filter_end': end or death,
            'approximate_dates': f[9] == '1', 'date_note': f[10], 'date_basis': '本传与通行系年',
            'bio': '', 'events': [], 'achievement': '', 'spirit': '', 'source_ids': [], 'sources': [],
            'faction': f[6], 'route_available': False, 'portrait_available': False, 'portrait_kind': 'none',
            'portrait': f'assets/people/{f[1]}.png',
            'portrait_brief': f'{f[6]}{f[2]}，依据时代气质作水墨淡彩半身绘画，朴素服饰，单人，不作真实相貌复原',
            'portrait_description': f'{f[2]}，{f[6]}历史人物，水墨淡彩半身画，米色纸底，单人，不要题字或印章。',
            'portrait_note': '艺术想象画像，非真实相貌',
            'evidence_status': '已按本传核对引文；编辑整理，非学术审定', 'profile_level': 'curated_biography',
            'added_on': ADDED, 'life_story': {'chapters': [], 'works': [], 'appraisals': []},
        }
        self.people.append(person)
        self.by_id[person['id']] = person
        return person

    def find(self, name, near):
        """按名字与年代找到唯一的人物。"""
        found = [p for p in self.people if p['name'] == name] or \
            [p for p in self.people if name in [p.get('personal_name'), *p['aliases']]]
        if len(found) > 1 and near is not None:
            found = [p for p in found if (p['filter_start'] or -9999) - 60 <= near <= (p['filter_end'] or 9999) + 60]
        if len(found) != 1:
            raise ValueError(f'人物不唯一：{name} {[p["id"] for p in found]}')
        return found[0]

    def connect(self, links):
        seen = {frozenset((p['id'], c['id'])) for p in self.people for c in p.get('connections', [])}
        for person, f in links:
            year = number(f[3])
            near = year if year is not None else person['filter_end']
            other = self.find(f[1], near)
            pair = frozenset((person['id'], other['id']))
            if pair in seen:
                continue
            seen.add(pair)
            for a, b in ((person, other), (other, person)):
                a.setdefault('connections', []).append({
                    'id': b['id'], 'name': b['name'], 'kind': f[2], 'year': year, 'text': f[4],
                    'source_ids': [self.cite(a, f[5])], 'added_on': ADDED})

    def extra_works(self):
        for f in rows('works-added.txt'):
            person = self.find(f[0], None)
            life = person['life_story']
            assert f[1] not in [w['title'] for w in life['works']], f[1]
            life['works'].append(self.work(person, f[1:9]))
            # 书画没有全文可读，展开的是画史、题跋或碑文，按钮照实写。
            if len(f) > 9 and f[9]:
                life['works'][-1]['reading_label'] = f[9]
            # 作年不详又该放在某一章旁边的，写明章题。
            if len(f) > 10:
                life['works'][-1]['after_chapter'] = [c['title'] for c in life['chapters']].index(f[10]) + 1
        # 补过作品的人，按所在章节重排。同一章里原有的在前。
        for p in self.people:
            works = (p.get('life_story') or {}).get('works', [])
            if any(w.get('added_on') for w in works):
                works.sort(key=lambda w: w['after_chapter'])

    def plates(self):
        """书画作品附上原作图像的链接。"""
        for name, title, label, file in rows('plates.txt'):
            work = next(w for w in self.find(name, None)['life_story']['works'] if w['title'] == title)
            work['facsimile'] = 'https://commons.wikimedia.org/wiki/File:' + quote(file.replace(' ', '_'), safe="(),-'")
            work['facsimile_label'] = label + ' · 维基共享'

    def second_voices(self):
        """原来只有一条评价的人物，补上另一位评者的看法。"""
        for pid, name, author, text, ref in rows('appraisals-added.txt'):
            person = self.by_id[pid]
            assert person['name'] == name, (pid, name)
            life = person['life_story']
            words = self.plain(self.passages[ref]['text'])
            shown = [a.get('passage', '') for a in life['appraisals']]
            shown += [c['passage']['text'] for c in life['chapters'] if c.get('passage')]
            if any(words in self.plain(t) for t in shown):
                raise ValueError(f'{name}的这段评语页内已经引过：{ref}')
            life['appraisals'].append({**self.voice(person, author, text, ref), 'added_on': VOICES_ADDED})

    def chapter_passages(self):
        """给只列了出处的章节附上原文。取自该章已引的同一卷。"""
        for pid, name, title, source, locator, text in rows('chapter-passages.txt'):
            person = self.by_id[pid]
            assert person['name'] == name, (pid, name)
            chapter = next(c for c in person['life_story']['chapters'] if c['title'] == title)
            assert source in chapter['source_ids'] and 'passage' not in chapter and locator in text, (name, title)
            chapter['passage'] = {'source_id': source, 'locator': locator, 'text': text, 'added_on': VOICES_ADDED}

    def briefs(self):
        for pid, name, text in rows('briefs.txt'):
            person = self.by_id[pid]
            assert person['name'] == name, (pid, name)
            person['brief'] = person.get('brief') or text
        missing = [p['name'] for p in self.people if not p.get('brief')]
        assert not missing, missing

    def facts(self):
        """名片上的字、号、籍贯。只取编辑稿与所引资料已经写明的。"""
        for p in self.people:
            facts = dict((p.get('supplement') or {}).get('wikipedia', {}).get('facts') or {})
            text = p['brief']
            clause = re.split('[，；]', text)
            for part in clause[:4]:
                m = re.fullmatch(r'字([\u4e00-\u9fff]{1,3})', part)
                if m:
                    facts.setdefault('字', m[1])
                m = re.fullmatch(r'号“?([\u4e00-\u9fff]{2,6})”?', part)
                if m:
                    facts.setdefault('号', m[1])
            for part in clause[:4]:
                m = re.fullmatch(r'([\u4e00-\u9fff]{2,7})人', part)
                if m and not re.search('[代朝国族氏氐羯胡部道]$|沙陀|商|夫|诗|词|美|名|后|前|传|之|时|为|军|号|诛|创|匈奴|鲜卑|契丹|女真|党项', m[1]):
                    facts.setdefault('籍贯', m[1])
            keep = {k: facts[k] for k in ('字', '号', '籍贯', '谥号', '庙号', '陵墓') if facts.get(k)}
            if keep:
                p['facts'] = keep

    def appreciations(self):
        works = {(p['name'], w['title']): w for p in self.people for w in p.get('life_story', {}).get('works', [])}
        for name, title, *rest in rows('appreciations.txt'):
            work, text = works[(name, title)], '|'.join(rest)
            self.check(name, title, text, work['full_text'] + work['quote'])
            work['appreciation'] = text
        missing = [k for k, w in works.items() if not w.get('appreciation')]
        assert not missing, missing

    def eras(self):
        eras = []
        for f in rows('eras.txt'):
            if f[0] == 'E':
                eras.append({'id': f[1], 'name': f[2], 'from': int(f[3]), 'to': int(f[4]), 'headline': f[5],
                             'summary': f[6], 'society': f[7], 'culture': f[8], 'turns': []})
                continue
            year = int(f[1])
            era = eras[-1]
            assert era['from'] <= year <= era['to'], f
            people = []
            for name in f[4].split():
                try:
                    p = self.find(name, year)
                except ValueError:
                    continue
                people.append({'id': p['id'], 'name': p['name']})
            entry = self.passages[f[5]]
            era['turns'].append({'year': year, 'title': f[2], 'text': f[3], 'people': people,
                                 'source': {'title': entry['title'], 'url': entry['url'], 'locator': entry['locator']}})
        for a, b in zip(eras, eras[1:]):
            # 隋与陈、南宋与蒙古曾经并立，其余各段首尾相接（公元没有 0 年）。
            assert b['from'] in (a['to'] + 1, a['to'] + 2, a['to']) or b['id'] in ('sui', 'yuan'), (a['id'], b['id'])
        self.data['eras'] = eras

    def landscape(self):
        """河道、湖泊与海岸改变的年份，说明各附出处。"""
        items = []
        for kind, year, *f in rows('landscape.txt'):
            if kind == 'M':
                # 底图没有的水道与地点：坐标成对，或指向图上已有的运河与湖。
                assert items[-1]['year'] == int(year) and f[0] in ('canal', 'old', 'route', 'place', 'quake', 'lake'), f
                at = [[float(n) for n in pair.split(',')] for pair in f[2].split()] if ',' in f[2] else None
                mark = {'kind': f[0]} | ({'label': f[1]} if f[1] else {}) | ({'at': at} if at else {'key': f[2]})
                items[-1].setdefault('marks', []).append(mark)
                continue
            title, text, refs = f
            entries = [self.passages[ref] for ref in refs.split(';')]
            items.append({'year': int(year), 'title': title, 'text': text, 'sources': [
                {k: e[k] for k in ('title', 'url', 'locator')} for e in entries]})
        assert [i['year'] for i in items] == sorted({i['year'] for i in items})
        self.data['landscape'] = items

    def fortunes(self):
        """人生起落。每一点对应传记的一章，依据就是那一章的正文与出处。"""
        life = None
        for p in self.people:
            (p.get('life_story') or {}).pop('fortunes', None)
        for f in rows('fortunes.txt'):
            if f[0] == 'P':
                person = self.by_id[f[1]]
                assert person['name'] == f[2], f
                life = person['life_story']
                life['fortunes'] = []
                continue
            index, level, label, title = int(f[0]) - 1, int(f[1]), f[2], f[3]
            # 章节次序若有变动，标题对不上就停下来，不让起落挂错地方。
            assert life['chapters'][index]['title'] == title, f
            assert -3 <= level <= 3 and 1 < len(label) < 7, f
            life['fortunes'].append([index, level, label])
        for p in self.people:
            points = (p.get('life_story') or {}).get('fortunes')
            if points is not None:
                assert [i for i, *_ in points] == list(range(len(p['life_story']['chapters']))), p['name']

    def reigns(self):
        """在位年份。纪年表没有的部分另列一份，同时期人物据此把帝王排在前面。"""
        dated = {r['person_id'] for r in self.data['era_registry']}
        thrones = []
        for pid, name, start, end, line, title in rows('reigns.txt'):
            person = self.by_id[pid]
            start, end = int(start), int(end)
            assert person['name'] == name and start <= end and line in '主别' and title, (pid, name)
            assert person.get('death') is None or end <= person['death'], name
            thrones.append([pid, start, end, int(line == '主'), title])
        for p in self.people:
            period = p.get('witness_period')
            if period and p['id'] not in dated and '商王' in p.get('roles', []):
                thrones.append([p['id'], period['start'], period['end'], 1, '商王'])
        self.data['thrones'] = thrones

    def publication(self):
        path = ROOT / 'PUBLICATION.json'
        info = json.loads(path.read_text())
        c = info['catalog']
        lives = [p['life_story'] for p in self.people if p.get('life_story')]
        links = [r for p in self.people for r in p.get('connections', [])]
        shelf = self.data['read_together'].values()
        c.update(chronicle_pick_years=len(self.data['chronicle_picks']), read_together_years=len(shelf),
                 read_together_entries=sum(len(v['entries']) for v in shelf))
        c.update(people=len(self.people), relationships=len(links) // 2, focused_lives=len(lives),
                 works=sum(len(v['works']) for v in lives), chapters=sum(len(v['chapters']) for v in lives),
                 appraisals=sum(len(v.get('appraisals', [])) for v in lives),
                 appraisal_passages=sum(bool(a.get('passage')) for v in lives for a in v.get('appraisals', [])),
                 chapter_passages=sum(bool(ch.get('passage')) for v in lives for ch in v['chapters']),
                 people_with_passages=sum(any(ch.get('passage') for ch in v['chapters']) for v in lives),
                 dated_chapters=sum(ch['year'] is not None for v in lives for ch in v['chapters']),
                 briefs=sum(bool(p.get('brief')) for p in self.people),
                 appreciations=sum(bool(w.get('appreciation')) for v in lives for w in v['works']),
                 fortune_lives=sum(bool(v.get('fortunes')) for v in lives), landscape=len(self.data['landscape']),
                 eras=len(self.data['eras']), era_turns=sum(len(e['turns']) for e in self.data['eras']))
        path.write_text(json.dumps(info, ensure_ascii=False, indent=2) + '\n')
        return c

    def shared_years(self):
        """史志选读与同年互读。选读按编号存，互读的每一条都指到那一年的一章。"""
        picks = self.data['chronicle_picks']
        for year, names in rows('chronicle-picks.txt'):
            picks[year] = [self.find(name, int(year))['id'] for name in names.split()]
        self.data['chronicle_picks'] = dict(sorted(picks.items(), key=lambda row: int(row[0])))
        shelf = self.data['read_together']
        for f in rows('reading-years-added.txt'):
            if f[0] == 'S':
                kept = shelf.get(f[1], {}).get('entries', [])
                shelf[f[1]] = {'title': f[2], 'note': f[3], 'entries': kept}
                continue
            person = self.find(f[2], int(f[1]))
            titles = [c['title'] for c in person['life_story']['chapters']]
            entries = shelf[f[1]]['entries']
            entry = {'id': person['id'], 'chapter': titles.index(f[3]) + 1, 'label': f[3]}
            same = [i for i, e in enumerate(entries) if e['id'] == person['id']]
            if same:
                entries[same[0]] = entry
            else:
                entries.append(entry)
        self.data['read_together'] = dict(sorted(shelf.items(), key=lambda row: int(row[0])))

    def apply(self):
        self.lives()
        self.extra_works()
        self.plates()
        self.chapter_passages()
        self.second_voices()
        self.briefs()
        self.facts()
        self.appreciations()
        self.eras()
        self.landscape()
        self.fortunes()
        self.reigns()
        self.shared_years()

    def run(self):
        self.apply()
        ORIGINALS.write_text(json.dumps(self.originals, ensure_ascii=False, indent=1) + '\n')
        CATALOG.write_text(json.dumps(self.data, ensure_ascii=False, separators=(',', ':')))
        return self.publication()


if __name__ == '__main__':
    print(json.dumps(Editor().run(), ensure_ascii=False))
