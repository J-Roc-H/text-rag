# -*- coding: utf-8 -*-
"""몬스터가 플레이어에게 거는 상태이상(db-monsters.json의 inflict)을 원작 기준 자료로 다시 만든다.

기준: source/reference/rathena-pre-re/mob-status-skills.json (rAthena pre-re mob_skill_db·skill_db @ b8c1634)
확률 공식은 같은 커밋 skill.cpp의 skill_additional_effect·castend 처리에서 옮겼다.
사용: python -X utf8 tools/build_mob_inflict.py [--check]   (--check는 쓰지 않고 다르면 1을 돌려준다)

inflict 한 줄: {skill, kind, se, chance(%), secs, rate(%), delay(초)} + 있을 때만
  kind: hit=무기 공격(맞아야 걸림) / magic=마법 피해를 주며 걸림 / only=피해 없이 상태만
  elem 마법 속성, wait 석화가 굳기까지 초, sp 함께 깎는 SP, oneOf 여럿 중 하나, toggle 이미 걸렸으면 풀림,
  break 맞으면 부서지는 장비 부위, breakChance 그 확률(%), breaker 걸면 secs초 동안 chance%로 무기를 부수는 강화,
  mul 공격력 배율, hitPct 명중률 추가 %, ranged 원거리 판정, hpPct 대상의 지금 HP 비율 피해, fail 헛나갈 확률(%),
  hp [하한,상한]% 몬스터 HP 조건, chase 거리가 있을 때 쓰는 스킬
"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, 'source', 'reference', 'rathena-pre-re', 'mob-status-skills.json')
DB = os.path.join(ROOT, 'source', 'data', 'db-monsters.json')
SE = {'Stun': 'stun', 'Curse': 'curse', 'Blind': 'blind', 'Poison': 'poison', 'Silence': 'silence', 'Sleep': 'sleep',
      'StoneWait': 'stone', 'Bleeding': 'bleeding', 'Freeze': 'freeze', 'Confusion': 'chaos'}
ELEM = {'Water': '수속성', 'Fire': '화속성', 'Wind': '풍속성', 'Earth': '지속성', 'Dark': '암속성', 'Holy': '성속성', 'Ghost': '염속성'}
full = lambda lv: 100
npc = lambda lv: 20 * lv
# 스킬: (한글 이름, kind, 확률 공식 %)
SKILL = {
    'NPC_STUNATTACK': ('스턴 어택', 'hit', npc), 'NPC_CURSEATTACK': ('커스 어택', 'hit', npc), 'NPC_BLINDATTACK': ('블라인드 어택', 'hit', npc),
    'NPC_POISON': ('포이즌 어택', 'hit', npc), 'NPC_SILENCEATTACK': ('사일런스 어택', 'hit', npc), 'NPC_SLEEPATTACK': ('슬립 어택', 'hit', npc),
    'NPC_PETRIFYATTACK': ('페트리파이 어택', 'hit', npc), 'NPC_BLEEDING': ('블리딩 어택', 'hit', npc), 'NPC_LICK': ('핥기', 'only', npc),
    'NPC_HELLJUDGEMENT': ('헬 저지먼트', 'hit', full), 'NPC_GRANDDARKNESS': ('그랜드 다크니스', 'magic', full),
    'NPC_DARKCROSS': ('다크 크로스', 'hit', lambda lv: 3 * lv), 'CR_HOLYCROSS': ('홀리 크로스', 'hit', lambda lv: 3 * lv),
    'NPC_EVILLAND': ('이블 랜드', 'magic', lambda lv: 5 * lv), 'NPC_DRAGONFEAR': ('드래곤 피어', 'only', full),
    'NPC_WIDESILENCE': ('와이드 사일런스', 'only', full), 'NPC_WIDEBLEEDING': ('와이드 블리딩', 'only', full), 'NPC_WIDECURSE': ('와이드 커스', 'only', full),
    'NPC_WIDESLEEP': ('와이드 슬립', 'only', full), 'NPC_WIDESTONE': ('와이드 스톤', 'only', full), 'NPC_WIDEFREEZE': ('와이드 프리즈', 'only', full),
    'MG_FROSTDIVER': ('프로스트 다이버', 'magic', lambda lv: min(3 * lv + 35, lv + 60)), 'WZ_FROSTNOVA': ('프로스트 노바', 'magic', lambda lv: 3 * lv + 35),
    'WZ_STORMGUST': ('스톰 가스트', 'magic', lambda lv: 150), 'WZ_METEOR': ('메테오 스톰', 'magic', lambda lv: 3 * lv),
    'WZ_VERMILION': ('로드 오브 버밀리온', 'magic', lambda lv: min(4 * lv, 40)), 'AS_SONICBLOW': ('소닉 블로우', 'hit', lambda lv: 2 * lv + 10),
    'CR_SHIELDCHARGE': ('쉴드 차지', 'hit', lambda lv: 15 + 5 * lv), 'PR_LEXDIVINA': ('렉스 디비나', 'only', full),
    'BS_HAMMERFALL': ('해머폴', 'only', lambda lv: min(20 + 10 * lv, 50 + 5 * lv)), 'TF_SPRINKLESAND': ('모래 뿌리기', 'hit', lambda lv: 15),
    'TF_THROWSTONE': ('돌 던지기', 'only', lambda lv: 5), 'TF_POISON': ('인베넘', 'hit', lambda lv: 4 * lv + 10),
    'MG_STONECURSE': ('스톤 커스', 'only', lambda lv: 4 * lv + 20), 'AS_VENOMDUST': ('베놈 더스트', 'only', full),
    'HW_NAPALMVULCAN': ('네이팜 발칸', 'magic', lambda lv: 5 * lv), 'AM_ACIDTERROR': ('애시드 테러', 'hit', lambda lv: 3 * lv),
    'NPC_ARMORBRAKE': ('갑옷 파괴 공격', 'hit', None), 'NPC_HELMBRAKE': ('투구 파괴 공격', 'hit', None), 'NPC_SHIELDBRAKE': ('방패 파괴 공격', 'hit', None),
    'NPC_WEAPONBRAKER': ('무기 파괴 태세', 'only', lambda lv: 2 * lv), 'AM_DEMONSTRATION': ('데몬스트레이션', 'hit', None),
}
# 장비 파괴(skill_break_equip 호출부): 스킬 -> (부위, 확률 %)
BREAK = {'NPC_ARMORBRAKE': ('갑옷', lambda lv: 1.5 * lv), 'NPC_HELMBRAKE': ('투구', lambda lv: 1.5 * lv), 'NPC_SHIELDBRAKE': ('방패', lambda lv: 1.5 * lv),
         'AM_DEMONSTRATION': ('무기', lambda lv: lv), 'AM_ACIDTERROR': ('갑옷', lambda lv: (3, 7, 10, 12, 13)[lv - 1])}
# 브레스(드래곤만): 화속성·암속성 브레스는 공격력의 100×레벨 %와 명중 2배, 다크 브레스는 절반이 헛나가고 지금 HP의 일부를 깎는다
BREATH = {'NPC_FIREBREATH': ('파이어 브레스', 'hit'), 'NPC_DARKNESSBREATH': ('다크니스 브레스', 'hit'), 'NPC_DARKBREATH': ('다크 브레스', 'magic')}
SKILL.update({k: (*v, None) for k, v in BREATH.items()})
COND = {'always', 'myhpltmaxrate', 'myhpinrate'}


def at(v, lv, d=0):
    if v is None: return d
    return v[min(lv, len(v)) - 1] if isinstance(v, list) else v


def num(x): return int(x) if float(x) == int(x) else round(x, 2)


def entry(row, defs):
    name, lv, state, rate, delay, _target, cond, cv, v1 = row
    if name not in SKILL or cond not in COND or state not in ('attack', 'chase', 'any', 'anytarget'): return None
    ko, kind, chance = SKILL[name]; d = defs[name]
    chase = state == 'chase'
    if chase and max(abs(at(d['range'], lv)), at(d['splash'], lv) - 1 if d['target'] == 'Self' else 0) < 4: return None  # 붙어야 쓰는 스킬
    secs = at(d['duration2'], lv) / 1000
    if name == 'PR_LEXDIVINA': secs = 30                      # 몬스터는 침묵 기본 시간
    if name == 'TF_THROWSTONE': secs = at(d['duration1'], lv) / 1000
    e = {'skill': ko, 'kind': kind}
    if name == 'NPC_DRAGONFEAR':
        e['oneOf'] = [{'se': s, 'secs': num(t / 1000)} for s, t in zip(('stun', 'silence', 'chaos', 'bleeding'), d['duration2'])]
    elif name == 'NPC_WEAPONBRAKER':
        e['breaker'] = True; secs = at(d['duration1'], lv) / 1000
    elif chance:
        e['se'] = SE[d['status']]
    if chance: e['chance'] = chance(lv)
    if name in BREAK: e['break'] = BREAK[name][0]; e['breakChance'] = num(BREAK[name][1](lv))
    if 'se' in e or 'breaker' in e: e['secs'] = num(secs)
    e['rate'] = num(rate / 100); e['delay'] = num(delay / 1000)
    if kind == 'magic': e['elem'] = ELEM[d['element']]
    if name in BREATH and kind == 'hit': e['elem'] = ELEM[d['element']]; e['mul'] = lv; e['hitPct'] = 100; e['ranged'] = True
    if name == 'NPC_DARKBREATH': e['hpPct'] = 100 // (2 * (6 - lv)); e['fail'] = 50
    if name == 'MG_STONECURSE': e['wait'] = num(d['duration1'] / 1000)
    if name == 'NPC_LICK': e['sp'] = 100
    if name == 'PR_LEXDIVINA': e['toggle'] = True
    if cond == 'myhpltmaxrate': e['hp'] = [0, int(cv)]
    if cond == 'myhpinrate': e['hp'] = [int(cv), int(v1)]
    if chase: e['chase'] = True
    return e


def expected():
    ref = json.load(open(REF, encoding='utf-8')); out = {}
    for mid, (orig, _aegis, _basis) in ref['pairs'].items():
        rows = [e for e in (entry(r, ref['skills']) for r in ref['mobs'][str(orig)]) if e]
        if rows: out[mid] = rows
    return out


def main():
    exp = expected(); old = open(DB, encoding='utf-8', newline='').read()
    new = re.sub(r'"inflict": \[.*?\], (?="drops":)', '', old)
    for mid, rows in exp.items():                             # 몬스터마다 drops 바로 앞에 넣는다
        head = re.search(r'^  "%s": \{' % mid, new, re.M); at_ = head.end() + re.search(r'"drops": ?\{', new[head.end():]).start()
        nxt = re.search(r'^  "\d+": \{', new[head.end():], re.M)
        assert not nxt or at_ < head.end() + nxt.start(), mid
        new = new[:at_] + '"inflict": ' + json.dumps(rows, ensure_ascii=False) + ', ' + new[at_:]
    got = json.loads(new)
    assert {k: v['inflict'] for k, v in got.items() if 'inflict' in v} == exp
    if '--check' in sys.argv:
        print('일치' if new == old else '다름'); sys.exit(new != old)
    open(DB, 'w', encoding='utf-8', newline='').write(new)
    print('몬스터 %d종, 스킬 %d줄' % (len(exp), sum(map(len, exp.values()))))


if __name__ == '__main__': main()
