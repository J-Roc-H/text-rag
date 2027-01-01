"""장비 효과가 원작 Script 변환 결과와 같은지, 새 효과 필드가 가리키는 이름이 모두 실재하는지 검사한다."""
import json, os, re, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import build_equip_effects as b

items, ref, plan = b.plan()
assert len(ref) == 1070, len(ref)
diff = [k for k, (f, left) in plan.items() if b.current(items[k]) != f or items[k].get('notWorking', []) != left]
assert not diff, ('원작과 다름', diff[:10])
for k, r in ref.items():   # 예전에 효과 몫까지 합쳐 적혀 있던 기본 성능
    for x, y in r.get('base', {}).items(): assert items[k].get(x) == y, ('기본 성능', k, x, items[k].get(x))
print('OK - 장비', len(plan), '종의 효과가 원작 Script 변환 결과와 일치')

for k, (f, left) in plan.items():
    d = items[k]['desc']
    assert f or left or not ref[k]['script'], ('조용히 아무 효과도 없음', k)
    assert not re.search(r'\bbonus\d?\b|autobonus|getrefine|Eff_|Ele_|RC_', d), ('설명에 원작 코드가 남음', k)
    assert bool(left) == ('아직 작동 안 함' in d), k
raw = [k for k, v in items.items() if v['type'] != '카드' and re.search(r'\bbonus\d? b|autobonus', v.get('desc', ''))]
assert not raw, ('원작 코드가 설명에 남은 아이템', raw)
print('OK - 설명에 원작 코드가 남은 아이템 0종')

html = open(os.path.join(ROOT, 'source', 'template.html'), encoding='utf-8').read()
names = json.load(open(os.path.join(ROOT, 'source', 'data', 'db-monsters.json'), encoding='utf-8')).values()
names = {m['name'] for m in names}
mons = json.load(open(os.path.join(ROOT, 'source', 'data', 'db-monsters.json'), encoding='utf-8')).values()
races, elems = {m.get('race') for m in mons}, {m['element'] for m in mons} | {'염속성'}
used = set()
def walk(f):
    for key in ('hitSpell', 'hurtSpell', 'skillSpell'): used.update(e['skill'] for e in f.get(key, []))
    for key in ('skillStatus', 'skillSpell'): used.update(e['on'] for e in f.get(key, []))
    used.update(f.get('grantSkill', {})); used.update(f.get('skillDmg', {}))
    used.update(e['on'] for key in ('skillGain', 'autoBuff') for e in f.get(key, []) if 'on' in e); used.update(f.get('skillHeal', {}))
    used.update(p.split('.')[1] for p in f.get('calc', {}) if p.startswith('skillDmg.'))
    assert all(n == '*' or n in items for n in f.get('itemHeal', {})) and all(e['item'] in items for e in f.get('killDrop', [])), f
    assert set(f.get('mobAtk', {})) | {e['mob'] for e in f.get('killDrop', []) if 'mob' in e} <= names, f
    assert {e['race'] for x in ('hitSp', 'comaRace') for e in f.get(x, [])} <= races, f
    for key in ('raceAtk', 'raceDmgReduce', 'critRace', 'expRace', 'defIgnoreRace', 'defIgnoreRacePct'): assert set(f.get(key, {})) <= races, (key, f)
    for key in ('elemAtk', 'elemReduce'): assert set(f.get(key, {})) <= elems, (key, f)
    if 'element' in f: assert f['element'] in elems, f
    for e in f.get('autoBuff', []): walk(e['give'])
    for c in f.get('cond', []): walk(c)
for f, _ in plan.values(): walk(f)
fx_js = open(os.path.join(ROOT, 'source', 'item-effects.js'), encoding='utf-8').read()
used -= set(re.findall(r"^  '([^']+)': function\(p", fx_js.split('var CARD_SPELLS')[1].split('\n};')[0], re.M))   # 배우는 스킬이 아닌 전용 스킬
missing = [s for s in used if not re.search(r'"' + re.escape(s) + r'"\s*:\s*\{\s*rank', html)]
assert not missing, missing
print('OK - 장비가 가리키는 스킬', len(used), '종·종족·속성이 모두 실재')

# 원작 문장이 변환 결과에도 미작동 목록에도 없이 조용히 사라지지 않는지(아스프리카의 물리 피해 -30%가 빠졌던 일의 재발 방지)
import re
lost = []
for k, r in ref.items():
    for st in re.findall(r'(?:bonus\d? |skill |autobonus2? )[^;{}]*;', r['script']):
        if '.@' in st or 'RC_Player_' in st or 'bDefRate' in st or 'bDef2Rate' in st: continue   # 변수·플레이어 종족·짝으로만 뜻이 있는 문장
        if not any(b.cs.convert(st, gear=True)): lost.append((k, st))
assert not lost, lost
print('OK - 조용히 사라진 원작 문장 없음')
