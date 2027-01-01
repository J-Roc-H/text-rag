"""원작 카드 Script(source/reference/rathena-pre-re/card-scripts.json)로 db-items.json의 카드 효과를 채운다.

  python -X utf8 tools/build_card_effects.py          # 무엇이 바뀌는지만 보여 준다
  python -X utf8 tools/build_card_effects.py --write  # 반영

- 효과 필드와 설명만 바꾼다. 카드 이름·부위·접두어·가격은 건드리지 않는다.
- 원작 Script를 못 옮기는 조건이 있는 카드(「조건부 효과」)는 기존 필드를 그대로 두고 notWorking만 적는다.
- 이미 원작과 같은 효과를 내는 카드는 표기가 달라도 그대로 둔다(KEEP).
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import card_script as cs

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'source')
ITEMS_PATH = os.path.join(ROOT, 'data', 'db-items.json')
REF_PATH = os.path.join(ROOT, 'reference', 'rathena-pre-re', 'card-scripts.json')
# 효과가 아닌 필드(보존 대상)
META = {'type', 'emoji', 'target', 'prefix', 'suffix', 'desc', 'buy', 'sell', 'weight', 'weightSrc', 'slots', 'price', '_aegis', 'stack', 'reqLv', 'slot', 'icon'}
# 이미 원작과 같은 효과이거나 사용자가 지정한 카드(v9.24·v9.31, 별도 시험 있음)
KEEP = {'드라큐라 카드', '터틀 제네럴 카드', '바포메트 카드', '타나토스의기억 카드', '드레이크 카드', '세이렌 윈저 카드'}


def plan():
    """{카드: (필드, notWorking, 새 설명 또는 None)}"""
    items = json.load(open(ITEMS_PATH, encoding='utf-8'))
    ref = json.load(open(REF_PATH, encoding='utf-8'))['cards']
    for v in list(cs.ITEMS.values()) + list(cs.CARD_ITEMS.values()): assert v in items, '게임에 없는 드롭 아이템: ' + v
    out = {}
    for k, r in ref.items():
        v = items[k]
        assert v['type'] == '카드', k
        if k in KEEP: continue
        f, left = cs.convert(r['script'], gear=True, card=True)
        if '조건부 효과' in left:
            f = {x: v[x] for x in v if x not in META and x != 'notWorking'}
        out[k] = (f, left)
    return items, ref, out


def new_desc(old, f, left):
    combo = [p for p in re.split(r' / ', old) if '카드 착용 시' in p or '카드 세트' in p]
    # 세트 설명은 여러 조각으로 이어질 수 있다: 첫 세트 조각부터 끝까지 보존
    if combo: combo = [old[old.index(combo[0]):].split(' ※ 아직 작동 안 함')[0]]
    parts = cs.describe(f) + combo
    s = ' / '.join(parts)
    if left: s += (' ' if s else '') + '※ 아직 작동 안 함: ' + ', '.join(left)
    return s


def current(v):
    f = {x: v[x] for x in v if x not in META and x != 'notWorking'}
    return f


def main():
    raw = open(ITEMS_PATH, 'rb').read().decode('utf-8')
    items, ref, p = plan()
    eol = '\r\n' if '\r\n' in raw else '\n'
    before = json.loads(raw); changed = []
    stat = {'새로 채움': 0, '값 변경': 0, '그대로': 0}
    for k, (f, left) in p.items():
        v = items[k]; cur = current(v)
        if cur == f and v.get('notWorking', []) == left: stat['그대로'] += 1; continue
        kind = '새로 채움' if not cur or cur.get('_pendingVerification') or (isinstance(cur.get('effect'), dict) and cur['effect'].get('_pendingVerification')) else '값 변경'
        if cur == f and not left: kind = '그대로'
        stat[kind] += 1
        if kind == '값 변경' and cur != f: print(f'{k}: {json.dumps(cur, ensure_ascii=False)} -> {json.dumps(f, ensure_ascii=False)}')
        nv = {}
        for x in v:
            if x in META:
                nv[x] = new_desc(v['desc'], f, left) if x == 'desc' and '조건부 효과' not in left else v[x]
                if x == 'desc':
                    nv.update(f)
                    if left: nv['notWorking'] = left
        assert nv['desc'].strip(), k
        items[k] = nv; changed.append(k)
    print(stat)
    if '--write' in sys.argv:
        # 파일에 한 줄/여러 줄 표기가 섞여 있어 바뀌는 카드 블록만 갈아 끼운다
        dec = json.JSONDecoder()
        for k in changed:
            hit = [m for m in re.finditer(re.escape(json.dumps(k, ensure_ascii=False)) + r'\s*:\s*(?=\{)', raw)]
            assert len(hit) == 1, (k, len(hit))
            a = hit[0].end(); old, b = dec.raw_decode(raw, a)
            assert old == before[k], k
            text = json.dumps(items[k], ensure_ascii=False) if '\n' not in raw[a:b] else json.dumps(items[k], ensure_ascii=False, indent=2).replace('\n', eol + '  ')
            raw = raw[:a] + text + raw[b:]
        assert json.loads(raw) == items
        open(ITEMS_PATH, 'wb').write(raw.encode('utf-8'))
        print('반영함')


if __name__ == '__main__':
    main()
