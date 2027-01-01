"""카드 자료가 원작 Script에서 다시 만든 결과와 같은지, 새 효과 필드가 모두 소비처에 연결됐는지 검사한다."""
import json, os, re, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import build_card_effects as b, card_script as cs

items, ref, plan = b.plan()
cards = {k: v for k, v in items.items() if v.get('type') == '카드'}
assert len(ref) == 450, len(ref)  # 같은 카드 두 이름 43장을 합침(2026-12-31)
diff = [k for k, (f, left) in plan.items() if b.current(items[k]) != f or items[k].get('notWorking', []) != left]
assert not diff, ('원작과 다름', diff[:10])
print('OK - 카드', len(plan), '장의 효과가 원작 Script 변환 결과와 일치')

# 원작 짝이 있는데 효과도 미작동 표시도 없는 카드 = 조용히 아무 일도 안 하는 카드
silent = [k for k in ref if not b.current(items[k]) and not items[k].get('notWorking')]
assert not silent, silent
for k, v in cards.items():
    if v.get('notWorking') and '조건부 효과' not in v['notWorking']: assert '아직 작동 안 함' in v['desc'], k
print('OK - 짝이 있는 카드 중 조용히 아무 효과도 없는 카드 0장')

fx_js = open(os.path.join(ROOT, 'source', 'item-effects.js'), encoding='utf-8').read()
spells = set(re.findall(r"^  '([^']+)': function\(p", fx_js.split('var CARD_SPELLS')[1].split('\n};')[0], re.M))
groups = {g: re.findall(r"\['([^']+)',\d+\]", body) for g, body in re.findall(r"^  '([^']+)': \[(\[.*?\])\],", fx_js.split('var CARD_DROP_GROUPS')[1].split('\n};')[0], re.M | re.S)}
assert {g: len(v) for g, v in groups.items()} == {'회복': 14, '음식': 22}, groups
assert not [x for v in groups.values() for x in v if x not in items]
skills = open(os.path.join(ROOT, 'source', 'template.html'), encoding='utf-8').read()
used, mons = set(), json.load(open(os.path.join(ROOT, 'source', 'data', 'db-monsters.json'), encoding='utf-8'))
def walk(f):
    for e in f.get('hitSpell', []) + f.get('hurtSpell', []): used.add(e['skill'])
    used.update(f.get('skillCast', {}))
    used.update(f.get('grantSkill', {})); used.update(f.get('skillDmg', {}))
    for e in f.get('killDrop', []): assert e['item'] in items, e
    for x in f.get('itemHeal', {}): assert items[x]['type'] == '소모품', x
    for r in ('mobAtk', 'mobDmgReduce'):
        for x in f.get(r, {}): assert any(m['name'] == x for m in mons.values()), x
    for e in f.get('killGroup', []): assert e['group'] in groups, e
    for c in f.get('cond', []): walk(c)
for v in cards.values(): walk(v)
missing = [s for s in used - spells if not re.search(r'"' + re.escape(s) + r'"\s*:\s*\{\s*rank', skills)]
assert not missing, missing
races, elems, sizes = ({m.get(x) for m in mons.values()} for x in ('race', 'element', 'size'))
norm = {'염속성': '유령속성'}
def keys(f):
    for r in ('raceAtk', 'magicRaceAtk', 'raceDmgReduce', 'critRace', 'expRace'):
        for x in f.get(r, {}): assert x in races, (r, x)
    for x in f.get('elemAtk', {}): assert x in elems or norm.get(x) in elems, x
    for r in ('sizeAtk', 'sizeDmgReduce'):
        for x in f.get(r, {}): assert x in sizes, x
    for x in f.get('groupAtk', {}): assert any(m.get('group') == x for m in mons.values()), x
    for c in f.get('cond', []): keys(c)
for v in cards.values(): keys(v)
print('OK - 카드가 가리키는 스킬', len(used), '종·아이템·종족·속성·크기·무리가 모두 실재')
