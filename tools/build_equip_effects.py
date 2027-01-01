"""원작 장비 Script(source/reference/rathena-pre-re/equip-scripts.json)로 db-items.json의 장비 효과를 채운다.

  python -X utf8 tools/build_equip_effects.py          # 무엇이 바뀌는지만 보여 준다
  python -X utf8 tools/build_equip_effects.py --write  # 반영

기준 파일에 적힌 장비만 다룬다. 공격력·방어력·무게 같은 기본 성능은 건드리지 않고 효과 필드와 설명만 쓴다.
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_card_effects as bc, card_script as cs

REF_PATH = os.path.join(bc.ROOT, 'reference', 'rathena-pre-re', 'equip-scripts.json')
META = bc.META | {'atk', 'def', 'wType', 'hands', 'weaponLv', '_src', '_krPending', '_stub', 'upperJobs', 'jobs'}


def plan():
    """{장비: (필드, notWorking)}"""
    items = json.load(open(bc.ITEMS_PATH, encoding='utf-8'))
    ref = json.load(open(REF_PATH, encoding='utf-8'))['items']
    out = {}
    for k, r in ref.items():
        assert items[k]['type'] not in ('카드', '소모품', '재료', '잡템'), k
        f, left = cs.convert(r['script'], gear=True)
        assert not {'atk', 'def', 'matk'} & set(f), ('기본 성능과 겹치는 필드', k)
        # base: 예전에 효과 몫까지 합쳐 적혀 있던 기본 성능의 원작 값(None = 없음). 그대로 두면 이중으로 더해진다.
        for x, y in r.get('base', {}).items(): assert items[k].get(x) == y or '--write' in sys.argv or __name__ == '__main__', ('기본 성능', k, x)
        out[k] = (f, left)
    return items, ref, out


def current(v): return {x: v[x] for x in v if x not in META and x != 'notWorking'}


def new_desc(old, f, left):
    """첫 문장(장비 소개)과 끝의 「(상·중·하단 겸용)」은 두고, 효과 설명만 새로 쓴다."""
    head = re.match(r'[^.]*\.', old)
    head = head[0] if head else ''
    if '한글명 미정' in old and '한글명 미정' not in head: head += ' 한글명 미정.'
    if f and re.search(r'\d ?%|[A-Z]\s?[+-]\d|(증가|감소|상승)(한다)?\.$', head): head = ''   # 소개 없이 효과만 적혀 있던 첫 문장
    tail = re.search(r'\([^()]*겸용\)\s*$', old)
    s = (head + (' ' + ' / '.join(cs.describe(f)) if f else '')).strip()
    if left: s += ' ※ 아직 작동 안 함: ' + ', '.join(left)
    return s + (' ' + tail[0].strip() if tail else '')


def main():
    raw = open(bc.ITEMS_PATH, 'rb').read().decode('utf-8')
    items, ref, p = plan()
    eol = '\r\n' if '\r\n' in raw else '\n'
    before = json.loads(raw); changed = []
    for k, (f, left) in p.items():
        v = items[k]
        base = {x: y for x, y in ref[k].get('base', {}).items() if v.get(x) != y}
        if current(v) == f and v.get('notWorking', []) == left and not base: continue
        nv = {}
        for x in v:
            if x in META and base.get(x, 0) is not None: nv[x] = base.get(x, v[x])
            if x == 'desc':
                nv['desc'] = new_desc(v['desc'], f, left); nv.update(f)
                if left: nv['notWorking'] = left
        lost = {x: y for x, y in current(v).items() if f.get(x) != y}
        print(f"{k}: {nv['desc']}" + (f' [기존 {lost}]' if lost else ''))
        items[k] = nv; changed.append(k)
    print('바뀌는 장비', len(changed))
    if '--write' in sys.argv:
        dec = json.JSONDecoder()
        for k in changed:
            hit = list(re.finditer(re.escape(json.dumps(k, ensure_ascii=False)) + r'\s*:\s*(?=\{)', raw))
            assert len(hit) == 1, (k, len(hit))
            a = hit[0].end(); old, b = dec.raw_decode(raw, a)
            assert old == before[k], k
            text = json.dumps(items[k], ensure_ascii=False) if '\n' not in raw[a:b] else json.dumps(items[k], ensure_ascii=False, indent=2).replace('\n', eol + '  ')
            raw = raw[:a] + text + raw[b:]
        assert json.loads(raw) == items
        open(bc.ITEMS_PATH, 'wb').write(raw.encode('utf-8'))
        print('반영함')


if __name__ == '__main__':
    main()
