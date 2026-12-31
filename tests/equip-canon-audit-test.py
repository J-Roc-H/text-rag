"""장비 효과가 원작 Script 변환 결과와 같은지, 새 효과 필드가 가리키는 이름이 모두 실재하는지 검사한다."""
import json, os, re, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import build_equip_effects as b

items, ref, plan = b.plan()
assert len(ref) == 137, len(ref)
diff = [k for k, (f, left) in plan.items() if b.current(items[k]) != f or items[k].get('notWorking', []) != left]
assert not diff, ('원작과 다름', diff[:10])
print('OK - 장비', len(plan), '종의 효과가 원작 Script 변환 결과와 일치')

for k, (f, left) in plan.items():
    d = items[k]['desc']
    assert f or left, ('조용히 아무 효과도 없음', k)
    assert not re.search(r'\bbonus\d?\b|autobonus|getrefine|Eff_|Ele_|RC_', d), ('설명에 원작 코드가 남음', k)
    assert bool(left) == ('아직 작동 안 함' in d), k
raw = [k for k, v in items.items() if v['type'] != '카드' and re.search(r'\bbonus\d? b|autobonus', v.get('desc', ''))]
assert not raw, ('원작 코드가 설명에 남은 아이템', raw)
print('OK - 설명에 원작 코드가 남은 아이템 0종')

html = open(os.path.join(ROOT, 'source', 'template.html'), encoding='utf-8').read()
mons = json.load(open(os.path.join(ROOT, 'source', 'data', 'db-monsters.json'), encoding='utf-8')).values()
races, elems = {m.get('race') for m in mons}, {m['element'] for m in mons} | {'염속성'}
used = set()
def walk(f):
    for key in ('hitSpell', 'hurtSpell', 'skillSpell'): used.update(e['skill'] for e in f.get(key, []))
    for key in ('skillStatus', 'skillSpell'): used.update(e['on'] for e in f.get(key, []))
    used.update(f.get('grantSkill', {})); used.update(f.get('skillDmg', {}))
    for key in ('raceAtk', 'raceDmgReduce', 'critRace', 'expRace', 'defIgnoreRace'): assert set(f.get(key, {})) <= races, (key, f)
    for key in ('elemAtk', 'elemReduce'): assert set(f.get(key, {})) <= elems, (key, f)
    if 'element' in f: assert f['element'] in elems, f
    for e in f.get('autoBuff', []): walk(e['give'])
    for c in f.get('cond', []): walk(c)
for f, _ in plan.values(): walk(f)
missing = [s for s in used if not re.search(r'"' + re.escape(s) + r'"\s*:\s*\{\s*rank', html)]
assert not missing, missing
print('OK - 장비가 가리키는 스킬', len(used), '종·종족·속성이 모두 실재')
