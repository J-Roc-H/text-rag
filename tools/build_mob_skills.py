# -*- coding: utf-8 -*-
"""몬스터가 쓰는 기술(db-monsters.json의 inflict)과 도감에 없는 부하(db-slaves.json)를 원작 기준 자료로 다시 만든다.

기준: source/reference/rathena-pre-re/mob-skills.json (rAthena pre-re mob_skill_db·skill_db @ e985006)
배율·확률 공식은 같은 커밋의 battle.cpp·skill.cpp·skills/*.cpp·status.cpp에서 옮겼다.
사용: python -X utf8 tools/build_mob_skills.py [--check | --skipped]
  --check는 쓰지 않고 다르면 1을 돌려준다. --skipped는 게임에 옮기지 않은 줄을 센다.

inflict 한 줄: {skill, kind, rate(%), delay(초)} + 있을 때만
  kind: hit=무기 공격(맞아야 걸림) / magic=마법 피해 / misc=방어와 회피를 보지 않는 피해 / only=피해 없이 상태만 / self=자신이나 동료를 강화·회복
  피해: mul 공격력(마법은 마법 공격력) 배율, hits 타수, elem 속성('무작위' 가능), hitPct 명중률 추가 %, sure 반드시 명중, noDef 방어 무시,
        base 공격력을 쓰는 마법('atk') 또는 둘을 더하는 기술('both'), flat 고정 피해, plus 덧붙는 고정 피해, hpPct 대상의 지금 HP 비율,
        boom 자기 남은 HP만큼 터지고 죽음, drain 준 피해만큼 회복, intDmg 지능 비례 추가 피해, fail 헛나갈 확률(%)
  상태이상: se, chance(%), secs, wait 석화가 굳기까지 초, sp 깎는 SP, spPct 깎는 SP(최대의 %), oneOf 여럿 중 하나, toggle 이미 걸렸으면 풀림,
        break 부서지는 부위, breakChance(%), breaker 무기를 부수는 태세
  약화: mark 플레이어 약화 이름(v 값, secs, chance), dispel 강화 해제, coma HP를 1로
  강화: buff 이름(v 값, secs), heal 힐 레벨, healPct 회복 %, potion 포션 피처 레벨
  부하: summon 부르는 몬스터 키 목록, n 마릿수, left 살아 있는 부하가 이 수 이하일 때만, free 주인 없는 몬스터로 나옴, recall 부하를 곁으로 부름
  조건: hp [하한,상한]% 몬스터 HP, ally 동료 HP가 이 % 아래, crowd 나를 노리는 상대 수, when 맞은 뒤에만('far' 원거리, 'cast' 시전 대상, 그 밖에는 스킬 이름) 또는 만날 때 이미('spawn' 나타날 때, 'idle' 평소),
        chase 거리가 있을 때, reach 그때 닿는 칸, angry 아직 맞지 않았을 때, cast 시전 초, cut 맞으면 끊김
"""
import collections, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, 'source', 'reference', 'rathena-pre-re', 'mob-skills.json')
DB = os.path.join(ROOT, 'source', 'data', 'db-monsters.json')
with open(os.path.join(os.path.dirname(REF), 'skill-sp.json'), encoding='utf-8') as f:
    SPELL_SP = dict(json.load(f)['skills'].values())
SLAVE_REF = os.path.join(os.path.dirname(REF), 'mob-slaves.json')
SLAVE_DB = os.path.join(ROOT, 'source', 'data', 'db-slaves.json')
ORIG = {}                                                     # 원작 번호 -> 게임 몬스터 키(도감에 없는 부하는 's번호')
SE = {'Stun': 'stun', 'Curse': 'curse', 'Blind': 'blind', 'Poison': 'poison', 'Silence': 'silence', 'Sleep': 'sleep',
      'StoneWait': 'stone', 'Bleeding': 'bleeding', 'Freeze': 'freeze', 'Confusion': 'chaos'}
ELEM = {'Water': '수속성', 'Fire': '화속성', 'Wind': '풍속성', 'Earth': '지속성', 'Dark': '암속성', 'Holy': '성속성', 'Ghost': '염속성',
        'Poison': '독속성', 'Undead': '불사속성', 'Random': '무작위'}
full = lambda lv: 100
npc = lambda lv: 20 * lv
one = lambda lv: 1                                            # 공격력 그대로
by_lv = lambda lv: lv                                         # 레벨 × 100%
# 상태이상을 거는 기술: (한글 이름, kind, 확률 공식 %, 배율(없으면 평타와 같은 피해))
SKILL = {
    'NPC_STUNATTACK': ('스턴 어택', 'hit', npc), 'NPC_CURSEATTACK': ('커스 어택', 'hit', npc, one), 'NPC_BLINDATTACK': ('블라인드 어택', 'hit', npc),
    'NPC_POISON': ('포이즌 어택', 'hit', npc), 'NPC_SILENCEATTACK': ('사일런스 어택', 'hit', npc), 'NPC_SLEEPATTACK': ('슬립 어택', 'hit', npc),
    'NPC_PETRIFYATTACK': ('페트리파이 어택', 'hit', npc), 'NPC_BLEEDING': ('블리딩 어택', 'hit', npc), 'NPC_LICK': ('핥기', 'only', npc),
    'NPC_HELLJUDGEMENT': ('헬 저지먼트', 'hit', full, by_lv), 'NPC_GRANDDARKNESS': ('그랜드 다크니스', 'magic', full, lambda lv: 1 + 0.4 * lv),
    'NPC_DARKCROSS': ('다크 크로스', 'hit', lambda lv: 3 * lv, lambda lv: 1 + 0.35 * lv), 'CR_HOLYCROSS': ('홀리 크로스', 'hit', lambda lv: 3 * lv, lambda lv: 1 + 0.35 * lv),
    'NPC_EVILLAND': ('이블 랜드', 'misc', lambda lv: 5 * lv), 'NPC_DRAGONFEAR': ('드래곤 피어', 'only', full), 'NPC_WIDESTUN': ('와이드 스턴', 'only', full),
    'NPC_WIDESILENCE': ('와이드 사일런스', 'only', full), 'NPC_WIDEBLEEDING': ('와이드 블리딩', 'only', full), 'NPC_WIDECURSE': ('와이드 커스', 'only', full),
    'NPC_WIDESLEEP': ('와이드 슬립', 'only', full), 'NPC_WIDESTONE': ('와이드 스톤', 'only', full), 'NPC_WIDEFREEZE': ('와이드 프리즈', 'only', full),
    'MG_FROSTDIVER': ('프로스트 다이버', 'magic', lambda lv: min(3 * lv + 35, lv + 60), lambda lv: 1 + 0.1 * lv),
    'WZ_FROSTNOVA': ('프로스트 노바', 'magic', lambda lv: 3 * lv + 35, lambda lv: (1 + 0.1 * lv) * 2 / 3),
    'WZ_STORMGUST': ('스톰 가스트', 'magic', lambda lv: 150, lambda lv: 1 + 0.4 * lv), 'WZ_METEOR': ('메테오 스톰', 'magic', lambda lv: 3 * lv, one),
    'WZ_VERMILION': ('로드 오브 버밀리온', 'magic', lambda lv: min(4 * lv, 40), lambda lv: 0.8 + 0.2 * lv),
    'AS_SONICBLOW': ('소닉 블로우', 'hit', lambda lv: 2 * lv + 10, lambda lv: 3 + 0.5 * lv),
    'CR_SHIELDCHARGE': ('쉴드 차지', 'hit', lambda lv: 15 + 5 * lv, lambda lv: 1 + 0.2 * lv), 'PR_LEXDIVINA': ('렉스 디비나', 'only', full),
    'BS_HAMMERFALL': ('해머폴', 'only', lambda lv: min(20 + 10 * lv, 50 + 5 * lv)), 'TF_SPRINKLESAND': ('모래 뿌리기', 'hit', lambda lv: 15, lambda lv: 1.3),
    'TF_THROWSTONE': ('돌 던지기', 'misc', lambda lv: 5), 'TF_POISON': ('인베넘', 'hit', lambda lv: 4 * lv + 10, one),
    'MG_STONECURSE': ('스톤 커스', 'only', lambda lv: 4 * lv + 20), 'AS_VENOMDUST': ('베놈 더스트', 'only', full),
    'HW_NAPALMVULCAN': ('네이팜 발칸', 'magic', lambda lv: 5 * lv, lambda lv: 1.25), 'AM_ACIDTERROR': ('애시드 테러', 'hit', lambda lv: 3 * lv, lambda lv: 0.5 + 0.5 * lv),
    'NPC_ARMORBRAKE': ('갑옷 파괴 공격', 'hit', None), 'NPC_HELMBRAKE': ('투구 파괴 공격', 'hit', None), 'NPC_SHIELDBRAKE': ('방패 파괴 공격', 'hit', None),
    'NPC_WEAPONBRAKER': ('무기 파괴 태세', 'only', lambda lv: 2 * lv), 'AM_DEMONSTRATION': ('데몬스트레이션', 'hit', None, lambda lv: 1 + 0.2 * lv),
    'NPC_ACIDBREATH': ('애시드 브레스', 'hit', lambda lv: 70, by_lv),
}
# 피해만 주는 기술: (한글 이름, kind, 배율)
STRIKE = {
    'NPC_COMBOATTACK': ('연속 공격', 'hit', lambda lv: 1 + 0.25 * lv), 'NPC_CRITICALSLASH': ('크리티컬 슬래쉬', 'hit', one), 'NPC_GUIDEDATTACK': ('가이디드 어택', 'hit', one),
    'NPC_PIERCINGATT': ('관통 공격', 'hit', lambda lv: 0.75), 'NPC_SPLASHATTACK': ('스플래쉬 어택', 'hit', one), 'NPC_RANGEATTACK': ('원거리 공격', 'hit', one),
    'NPC_RANDOMATTACK': ('랜덤 어택', 'hit', by_lv), 'NPC_PULSESTRIKE': ('펄스 스트라이크', 'hit', by_lv), 'NPC_BLOODDRAIN': ('블러드 드레인', 'hit', by_lv),
    'NPC_VAMPIRE_GIFT': ('뱀파이어 기프트', 'hit', lambda lv: 2 + (lv - 1) % 5), 'NPC_ENERGYDRAIN': ('에너지 드레인', 'magic', lambda lv: 1 + lv),
    'NPC_DARKSTRIKE': ('다크 스트라이크', 'magic', one), 'NPC_DARKTHUNDER': ('다크 썬더', 'magic', one), 'NPC_MAGICALATTACK': ('마법 공격', 'magic', one),
    'NPC_EARTHQUAKE': ('어스퀘이크', 'magic', lambda lv: 2 + lv + lv // 2 + (lv > 4)), 'NPC_SELFDESTRUCTION': ('자폭', 'misc', None),
    'NPC_MENTALBREAKER': ('멘탈 브레이커', 'hit', one), 'NPC_CRITICALWOUND': ('크리티컬 운즈', 'hit', one),
    'SM_BASH': ('배쉬', 'hit', lambda lv: 1 + 0.3 * lv), 'SM_MAGNUM': ('매그넘 브레이크', 'hit', lambda lv: 1 + 0.2 * lv), 'MC_MAMMONITE': ('매머나이트', 'hit', lambda lv: 1 + 0.5 * lv),
    'KN_PIERCE': ('피어스', 'hit', lambda lv: 1 + 0.1 * lv), 'KN_SPEARSTAB': ('스피어 스태브', 'hit', lambda lv: 1 + 0.2 * lv), 'KN_SPEARBOOMERANG': ('스피어 부메랑', 'hit', lambda lv: 1 + 0.5 * lv),
    'KN_BRANDISHSPEAR': ('브랜디쉬 스피어', 'hit', lambda lv: (100 + 20 * lv + sum((100 + 20 * lv) // d for d, n in ((2, 3), (4, 6), (8, 9)) if lv > n)) / 100),
    'LK_SPIRALPIERCE': ('스파이럴 피어스', 'hit', one), 'RG_INTIMIDATE': ('인티미데이트', 'hit', lambda lv: 1 + 0.3 * lv),
    'AS_GRIMTOOTH': ('그림투스', 'hit', lambda lv: 1 + 0.2 * lv), 'ASC_METEORASSAULT': ('메테오 어썰트', 'hit', lambda lv: 0.4 + 0.4 * lv), 'ASC_BREAKER': ('소울 브레이커', 'hit', by_lv),
    'AC_DOUBLE': ('더블 스트레이핑', 'hit', lambda lv: 0.9 + 0.1 * lv), 'AC_SHOWER': ('애로우 샤워', 'hit', lambda lv: 0.75 + 0.05 * lv), 'AC_CHARGEARROW': ('차지 애로우', 'hit', lambda lv: 1.5),
    'SN_SHARPSHOOTING': ('샤프 슈팅', 'hit', lambda lv: 2 + 0.5 * lv), 'CR_GRANDCROSS': ('그랜드 크로스', 'magic', lambda lv: 1 + 0.4 * lv),
    'MG_COLDBOLT': ('콜드 볼트', 'magic', one), 'MG_FIREBOLT': ('파이어 볼트', 'magic', one), 'MG_LIGHTNINGBOLT': ('라이트닝 볼트', 'magic', one), 'MG_SOULSTRIKE': ('소울 스트라이크', 'magic', one),
    'MG_FIREBALL': ('파이어 볼', 'magic', lambda lv: 0.7 + 0.1 * lv), 'MG_NAPALMBEAT': ('네이팜 비트', 'magic', lambda lv: 0.7 + 0.1 * lv), 'MG_THUNDERSTORM': ('썬더 스톰', 'magic', lambda lv: 0.8),
    'MG_FIREWALL': ('파이어 월', 'magic', lambda lv: 0.5), 'WZ_EARTHSPIKE': ('어스 스파이크', 'magic', one), 'WZ_HEAVENDRIVE': ('헤븐즈 드라이브', 'magic', one),
    'WZ_JUPITEL': ('유피텔 썬더', 'magic', one), 'WZ_WATERBALL': ('워터 볼', 'magic', lambda lv: 1 + 0.3 * lv), 'WZ_SIGHTRASHER': ('사이트래셔', 'magic', lambda lv: 1 + 0.2 * lv),
}
SKILL.update({k: (ko, kind, None, mul) for k, (ko, kind, mul) in STRIKE.items()})
pct5 = lambda lv: 20 * ((lv - 1) % 5 + 1)
AUTO_GUARD = (5, 10, 14, 18, 21, 24, 26, 28, 29, 30)
# 자신에게 거는 강화: (한글 이름, 강화 이름, 값 v)
# pre-re/mob_db.yml DamageMotion(ms), 인듀어 사용 몬스터
ENDURE_MOTION = {1060:192,1115:432,1243:192,1278:288,1306:192,1312:500,
                 1381:192,1640:288,1646:288,1734:432,1775:420,2024:540}
BUFF = {
    'MG_SAFETYWALL': ('세이프티 월', 'mobSafetyWall', lambda lv: lv + 1),
    'SM_ENDURE': ('인듀어', 'mobEndure', lambda lv: lv),
    'NPC_POWERUP': ('파워 업', 'mobPower', None), 'NPC_AGIUP': ('어질리티 업', 'mobAgile', None), 'NPC_KEEPING': ('키핑', 'mobKeep', None), 'NPC_BARRIER': ('배리어', 'mobBarrier', None),
    'NPC_DEFENDER': ('디펜더', 'mobDefender', None), 'NPC_STONESKIN': ('스톤 스킨', 'mobStoneSkin', pct5), 'CR_AUTOGUARD': ('오토 가드', 'mobGuard', lambda lv: AUTO_GUARD[lv - 1]),
    'CR_REFLECTSHIELD': ('리플렉트 쉴드', 'mobReflect', lambda lv: 10 + 3 * lv), 'HP_ASSUMPTIO': ('아숨프티오', 'mobAssumptio', None), 'AL_PNEUMA': ('뉴마', 'mobPneuma', lambda lv: None),
    'KN_TWOHANDQUICKEN': ('투핸드 퀵큰', 'mobQuicken', lambda lv: 30 + 2 * max(0, lv - 10)), 'BS_ADRENALINE': ('아드레날린 러쉬', 'mobAdrenaline', None),
    'BS_MAXIMIZE': ('맥시마이즈 파워', 'mobMaximize', None), 'AL_INCAGI': ('민첩성 증가', 'mobIncAgi', lambda lv: 2 + lv),
}
for k, e in (('WATER', '수속성'), ('FIRE', '화속성'), ('WIND', '풍속성'), ('GROUND', '지속성'), ('HOLY', '성속성'), ('DARKNESS', '암속성'), ('TELEKINESIS', '염속성')):
    BUFF['NPC_CHANGE' + k] = ('속성 변화', 'mobElement', lambda lv, e=e: e)
SUMMON = {'NPC_SUMMONSLAVE': '부하 소환', 'NPC_SUMMONMONSTER': '몬스터 소환'}
# 플레이어 약화: (한글 이름, 약화 이름, 확률 공식(없으면 전투에서 계산), 값 v, 초)
MARK = {
    'AL_DECAGI': ('민첩성 감소', 'decAgi', lambda lv: 50 + 3 * lv, lambda lv: 2 + lv, lambda lv, d: d / 2), 'WZ_QUAGMIRE': ('콰그마이어', 'quagmire', full, lambda lv: 5 * lv, None),
    'SM_PROVOKE': ('프로보크', 'provoked', lambda lv: 70 + 3 * lv, lambda lv: 100 if lv == 10 else 5 + 5 * lv, None), 'PR_LEXAETERNA': ('렉스 에테르나', 'lexDoom', full, None, None),
    'NPC_SLOWCAST': ('슬로우 캐스트', 'slowCast', full, pct5, None), 'NPC_CRITICALWOUND': ('크리티컬 운즈', 'critWound', full, pct5, None),
}
# 장비 파괴(skill_break_equip 호출부): 스킬 -> (부위, 확률 %)
BREAK = {'NPC_ARMORBRAKE': ('갑옷', lambda lv: 1.5 * lv), 'NPC_HELMBRAKE': ('투구', lambda lv: 1.5 * lv), 'NPC_SHIELDBRAKE': ('방패', lambda lv: 1.5 * lv),
         'AM_DEMONSTRATION': ('무기', lambda lv: lv), 'AM_ACIDTERROR': ('갑옷', lambda lv: (3, 7, 10, 12, 13)[lv - 1])}
# 드래곤 브레스: 공격력의 100×레벨 %와 명중 2배. 다크 브레스는 절반이 헛나가고 지금 HP의 일부를 깎는다
BREATH = {'NPC_FIREBREATH': ('파이어 브레스', 'hit'), 'NPC_DARKNESSBREATH': ('다크니스 브레스', 'hit'), 'NPC_DARKBREATH': ('다크 브레스', 'magic')}
SKILL.update({k: (ko, kind, None, by_lv if kind == 'hit' else None) for k, (ko, kind) in BREATH.items()})
for k, e in (('GROUND', '대지'), ('FIRE', '화염'), ('WATER', '물'), ('WIND', '바람'), ('POISON', '독'), ('HOLY', '신성'), ('DARKNESS', '암흑'), ('UNDEAD', '불사'), ('TELEKINESIS', '염')):
    SKILL['NPC_%sATTACK' % k] = (e + ' 속성 공격', 'hit', None, by_lv)
HIT20 = {'NPC_%sATTACK' % k for k in ('GROUND', 'FIRE', 'WATER', 'WIND', 'POISON', 'HOLY', 'DARKNESS', 'UNDEAD', 'TELEKINESIS')} | {'NPC_MENTALBREAKER'}
# 여러 번 나뉘어 들어오는 지면 마법은 한 번만 맞는 것으로 본다(원작은 걸어 나올 수 있다). 1초 안에 세 번 치는 기술은 세 번 다 맞는다
WAVES = {'NPC_EARTHQUAKE': 3, 'NPC_GRANDDARKNESS': 3, 'CR_GRANDCROSS': 3}
WATERBALLS = (1, 9, 9, 25)                                    # 몬스터는 물이 없어도 발밑 칸 수만큼 쏜다
# clif.hpp emotion_type · 전투 자료에 등장하는 감정만
EMOTES = {0:'깜짝',1:'물음표',3:'두근두근',6:'짜증',7:'분노',9:'말줄임표',
          15:'감사',16:'웃음',17:'미안',18:'미소',19:'식은땀',20:'긁적',23:'헉',
          27:'출발',28:'울음',29:'킥킥',30:'뽀뽀',32:'흥'}
USED_ON = {'28': '힐', '5': '배쉬', '18': '화이어 월', '42': '매머나이트', '46': '더블 스트레이핑', '52': '인베넘', '84': '유피텔 썬더', '89': '스톰 가스트'}


def at(v, lv, d=0):
    if v is None: return d
    return v[min(lv, len(v)) - 1] if isinstance(v, list) else v


def num(x): return int(round(x, 4)) if abs(x - round(x)) < 1e-9 else round(x, 3)


def hit_count(name, lv, d):
    if name in WAVES: return WAVES[name]
    if name == 'WZ_WATERBALL': return WATERBALLS[min(lv, 4) - 1]
    h = d['hits']
    if isinstance(h, list) and lv > len(h) and h[-1] > 1:     # 표보다 높은 레벨은 마지막 간격으로 늘린다(skill_db 읽기 규칙)
        return h[-1] + (h[-1] - h[-2]) * (lv - len(h)) if h[-1] - h[-2] == h[-2] - h[-3] else h[-1]
    return max(1, at(h, lv, 1))                               # 음수 타수는 피해를 나눠 보여 주는 것이라 한 번이다


def effect(name, lv, d):
    """기술 하나의 효과. 게임에 옮기지 않은 기술은 None"""
    if name in ('NPC_EMOTION','NPC_EMOTION_ON'):
        return dict(skill='감정 표현' if name=='NPC_EMOTION' else '감정 전환', kind='self')
    if name == 'MO_BODYRELOCATION': return dict(skill='궁신탄영', kind='self', relocate=True, reach=at(d['range'],lv))
    # ganbantein.cpp는 splash 값을 bool로 받아 실제 반경은 1칸이다.
    if name == 'HW_GANBANTEIN': return dict(skill='간반테인', kind='self', ground='clear', radius=1)
    if name == 'SA_LANDPROTECTOR': return dict(skill='랜드 프로텍터', kind='self', ground='land', radius=3+(lv-1)//2, secs=num(at(d['duration1'],lv)/1000))
    traps = {'HT_CLAYMORETRAP':'클레이모어 트랩', 'HT_FLASHER':'플래셔', 'HT_FREEZINGTRAP':'프리징 트랩',
             'HT_SANDMAN':'샌드맨', 'HT_SHOCKWAVE':'쇼크웨이브 트랩', 'HT_SKIDTRAP':'스키드 트랩'}
    if name in traps:
        return dict(skill=traps[name], kind='only', trap=True, v=lv, reach=at(d['range'],lv),
                    secs=num(at(d['duration1'],lv)/1000), statusSecs=num(at(d['duration2'],lv)/1000) if d['duration2'] else 0)
    if name == 'MG_SIGHT': return dict(skill='사이트', kind='self', buff='mobSight', v=at(d['splash'],lv), secs=num(at(d['duration1'],lv)/1000))
    if name == 'KN_AUTOCOUNTER': return dict(skill='오토 카운터', kind='self', buff='mobCounter', v=lv, secs=num(at(d['duration1'],lv)/1000))
    if name == 'PF_SPIDERWEB': return dict(skill='스파이더 웹', kind='only', web=True, groundCast='target', reach=at(d['range'],lv), secs=num(at(d['duration2'],lv)/1000))
    if name == 'NPC_PROVOCATION': return dict(skill='도발', kind='self', releaseTarget=True)
    if name in ('RG_STRIPARMOR', 'RG_STRIPWEAPON', 'ST_FULLSTRIP'):
        skill, part = {'RG_STRIPARMOR': ('스트립 아머', 'Armor'), 'RG_STRIPWEAPON': ('스트립 웨폰', 'Weapon'),
                       'ST_FULLSTRIP': ('풀 스트립', 'Full')}[name]
        return dict(skill=skill, kind='only', strip=part, v=lv, secs=num(at(d['duration1'],lv)/1000), reach=at(d['range'],lv))
    if name == 'AL_TELEPORT': return dict(skill='텔레포테이션', kind='self', warp=True)
    if name == 'SA_REVERSEORCISH': return dict(skill='리버스 오키쉬', kind='only', se='orcish', secs=num(at(d['duration1'],lv)/1000))
    if name == 'NPC_HALLUCINATION': return dict(skill='환각', kind='only', se='hallucination', chance=lv*20, secs=num(at(d['duration2'],lv)/1000))
    if name == 'NPC_STOP': return dict(skill='스톱', kind='only', stop=num(at(d['duration1'],lv)/1000))
    if name in ('TF_HIDING', 'AS_CLOAKING', 'NPC_INVISIBLE'):
        # 클로킹 duration1은 SP 소모 간격이다. 몬스터는 다음 공격 직전에 모습을 드러낸다.
        label = {'TF_HIDING': '하이딩', 'AS_CLOAKING': '클로킹', 'NPC_INVISIBLE': '투명화'}[name]
        e = {'skill': label, 'kind': 'self', 'conceal': True}
        if name != 'AS_CLOAKING': e['secs'] = num(at(d['duration1'], lv) / 1000)
        return e
    if name == 'NPC_RUN': return dict(skill='도주', kind='self', escape=lv if lv > 1 else 7)
    if name == 'NPC_METAMORPHOSIS': return dict(skill='변신', kind='self', extra=lv-1)
    if name == 'NPC_MAGICMIRROR':
        return dict(skill='매직 미러', kind='self', buff='mobMirror', v=20*((lv-1)%5+1), secs=num(at(d['duration1'],lv)/1000))
    if name == 'NPC_EXPULSION':
        return dict(skill='강제 추방', kind='only', expel=True, reach=abs(at(d['range'],lv)))
    if name == 'NPC_HELLPOWER':
        return dict(skill='헬 파워', kind='only', hellPower=True, reach=abs(at(d['range'],lv)),
                    chance=20*lv, secs=num(at(d['duration2'],lv)/1000))
    if name == 'NPC_ATTRICHANGE':
        return dict(skill='속성 변화', kind='self', buff='mobElement', v='무작위', lv=lv, secs=num(at(d['duration1'],lv)/1000))
    if name == 'NPC_CHANGEUNDEAD':
        return dict(skill='불사 속성 전환', kind='hit', elem='불사속성', mul=1, hitPct=20,
                    undead=True, reach=abs(at(d['range'],lv)), chance=10*lv, secs=num(at(d['duration2'],lv)/1000))
    if name in BUFF:
        ko, key, v = BUFF[name]; secs = at(d['duration1'], lv) / 1000
        if key == 'mobPneuma': secs = 10
        if key == 'mobMaximize': secs = 30 * lv               # 원작은 켜 두는 기술이라 시간이 없다
        e = {'skill': ko, 'kind': 'self', 'buff': key, 'secs': num(secs)}
        if key == 'mobElement': e['lv'] = lv
        if v and v(lv) is not None: e['v'] = v(lv)
        return e
    if name == 'AL_HEAL': return {'skill': '힐', 'kind': 'self', 'heal': lv}
    if name == 'NPC_ALLHEAL': return {'skill': '완전 회복', 'kind': 'self', 'healPct': 100}
    if name == 'AM_POTIONPITCHER': return {'skill': '포션 피처', 'kind': 'self', 'potion': lv}
    if name in SUMMON: return dict(skill=SUMMON[name], kind='self', n=lv)
    if name == 'NPC_CALLSLAVE': return {'skill': '부하 부르기', 'kind': 'self', 'recall': True}
    if name == 'SA_DISPELL': return {'skill': '디스펠', 'kind': 'only', 'dispel': True, 'chance': 50 + 10 * lv}
    if name == 'NPC_DARKBLESSING': return {'skill': '다크 블레싱', 'kind': 'only', 'coma': True, 'chance': 50 + 5 * lv}
    if name == 'NPC_WIDESOULDRAIN': return {'skill': '와이드 소울 드레인', 'kind': 'only', 'spPct': pct5(lv)}
    if name in MARK and name not in SKILL: return dict(skill=MARK[name][0], kind='only', **mark(name, lv, d))
    if name not in SKILL: return None
    ko, kind, chance, *mul = SKILL[name]; mul = mul[0] if mul else None
    secs = at(d['duration2'], lv) / 1000
    if name == 'PR_LEXDIVINA': secs = 30                      # 몬스터는 침묵 기본 시간
    if name == 'TF_THROWSTONE': secs = at(d['duration1'], lv) / 1000
    e = {'skill': ko, 'kind': kind}
    if name == 'NPC_DRAGONFEAR':
        e['oneOf'] = [{'se': s, 'secs': num(t / 1000)} for s, t in zip(('stun', 'silence', 'chaos', 'bleeding'), d['duration2'])]
    elif name == 'NPC_WEAPONBRAKER':
        e['breaker'] = True; secs = at(d['duration1'], lv) / 1000
    elif chance:
        e['se'] = SE[d['status']] if name != 'NPC_ACIDBREATH' else 'poison'
    if chance: e['chance'] = chance(lv)
    if name in BREAK: e['break'] = BREAK[name][0]; e['breakChance'] = num(BREAK[name][1](lv))
    if 'se' in e or 'breaker' in e: e['secs'] = num(secs)
    if kind in ('hit', 'magic', 'misc'):
        el = ELEM.get(d['element'])
        if el and name != 'NPC_EVILLAND': e['elem'] = el
        if mul: e['mul'] = num(mul(lv))
        hits = hit_count(name, lv, d)
        if hits > 1: e['hits'] = hits
        if 'IgnoreDefense' in d['flags'] and name != 'AM_ACIDTERROR' or name == 'NPC_EARTHQUAKE': e['noDef'] = True
        if name == 'AM_ACIDTERROR': e['noDef'] = True
        if kind == 'hit' and 'IgnoreFlee' in d['flags']: e['sure'] = True
    if name in HIT20: e['hitPct'] = 20
    if name in ('SM_BASH', 'KN_PIERCE'): e['hitPct'] = 5 * lv
    if name == 'SM_MAGNUM': e['hitPct'] = 10 * lv
    if name == 'KN_PIERCE': e['hits'] = 2                     # 플레이어는 중형이라 두 번
    if name in BREATH and kind == 'hit' or name == 'NPC_ACIDBREATH': e['hitPct'] = 100
    if name == 'NPC_DARKBREATH': e['hpPct'] = 50 if lv > 5 else 100 // (2 * (6 - lv)); e['fail'] = 50
    if name == 'NPC_EARTHQUAKE': e['base'] = 'atk'
    if name in ('NPC_GRANDDARKNESS', 'CR_GRANDCROSS'): e['base'] = 'both'
    if name == 'NPC_EVILLAND': e['flat'] = 666 if lv > 6 else 100 * lv
    if name == 'TF_THROWSTONE': e['flat'] = 30
    if name == 'TF_POISON': e['plus'] = 15 * lv
    if name == 'ASC_BREAKER': e['plus'] = 750; e['intDmg'] = 5 * lv   # 500~999의 가운데 + 5 × 레벨 × INT
    if name == 'NPC_SELFDESTRUCTION': e['boom'] = True
    if name in ('NPC_BLOODDRAIN', 'NPC_ENERGYDRAIN', 'NPC_VAMPIRE_GIFT'): e['drain'] = True
    if name == 'NPC_MENTALBREAKER': e['spPct'] = (12, 16, 25, 50, 100)[lv - 1]
    if name == 'NPC_CRITICALWOUND': e.update(mark(name, lv, d))
    if name == 'MG_STONECURSE': e['wait'] = num(d['duration1'] / 1000)
    if name == 'NPC_LICK': e['sp'] = 100
    if name == 'PR_LEXDIVINA': e['toggle'] = True
    return e


def mark(name, lv, d):
    _ko, key, chance, v, secs = MARK[name]; base = at(d['duration1'] or d['duration2'], lv) / 1000
    e = {'mark': key, 'chance': chance(lv), 'secs': num(secs(lv, base) if secs else base)}
    if v: e['v'] = v(lv)
    return e


def entry(row, defs, skipped=None):
    name, lv, state, rate, cast, delay, cut, target, cond, cv, v1 = row; d = defs[name]
    def skip(why):
        if skipped is not None: skipped[(name, why)] += 1
    e = effect(name, lv, d)
    if e is None: return skip('기술')
    if not rate: return skip('확률 0')
    rate = min(rate, 10000)
    if str(target).startswith('around'):
        if not e.get('trap'): return skip('대상')
        e['around'] = int(target[6:])
    when = {}
    if name in ('NPC_EMOTION','NPC_EMOTION_ON'):
        emote, mode = v1
        e['emote'] = EMOTES[emote]
        if mode:
            e['mode'] = mode
            if name == 'NPC_EMOTION_ON': e['addMode'] = True
        if cond == 'slavele': when['left'] = int(cv); cond = 'always'
    if name == 'NPC_METAMORPHOSIS':
        e['morph'] = [ORIG[i] for i in v1]
    if name in SUMMON:
        if not v1: return skip('부를 몬스터 없음')
        e['summon'] = [ORIG[i] for i in v1]; e.update({'free': True} if name == 'NPC_SUMMONMONSTER' else {})
        if cond == 'slavele': when['left'] = int(cv); cond = 'always'
        if cond == 'onspawn': when['when'] = 'spawn'; cond = 'always'
        elif state == 'idle': when['when'] = 'idle'
    if name == 'SA_LANDPROTECTOR': e['reach'] = at(d['range'],lv)
    if name in ('MG_FIREWALL','MG_SAFETYWALL','AL_PNEUMA','MG_THUNDERSTORM','AM_DEMONSTRATION','AS_VENOMDUST','NPC_EVILLAND','PR_SANCTUARY','WZ_FIREPILLAR','WZ_HEAVENDRIVE','WZ_METEOR','WZ_QUAGMIRE','WZ_STORMGUST','WZ_VERMILION'):
        e['groundCast'] = 'self' if target == 'self' else 'target'
    if name == 'AL_TELEPORT' and state in ('idle','walk'): e['field'] = state
    if cond == 'myhpltmaxrate': when['hp'] = [0, int(cv)]
    elif cond == 'myhpinrate': when['hp'] = [int(cv), int(v1)]
    elif cond == 'friendhpltmaxrate': when['ally'] = int(cv)
    elif cond == 'attackpcge': when['crowd'] = int(cv)
    elif cond == 'rudeattacked' and name == 'AL_TELEPORT': when['when'] = 'rude'
    elif cond == 'longrangeattacked': when['when'] = 'far'
    elif cond == 'casttargeted': when['when'] = 'cast'
    elif cond == 'skillused' and cv in USED_ON: when['when'] = USED_ON[cv]
    elif cond != 'always': return skip('조건 ' + cond)
    if target == 'friend' and 'ally' not in when: return skip('대상')
    chase = state in ('chase', 'follow')
    if chase and e['kind'] != 'self':
        reach = max(abs(at(d['range'], lv)), at(d['splash'], lv) if d['target'] == 'Self' else 0)
        if name == 'NPC_WIDESOULDRAIN': reach = at(d['splash'], lv)
        if reach < 2 and name != 'RG_STRIPARMOR': return skip('붙어야 쓰는 기술')
        when['chase'] = True; when['reach'] = reach
    elif chase: when['chase'] = True
    if state in ('angry', 'follow'): when['angry'] = True
    e['rate'] = num(rate / 100); e['delay'] = num(delay / 1000)
    if cast: e['cast'] = num(cast / 1000)
    if cast and cut: e['cut'] = True
    # 세이지 대응용. 별도 비용이 없는 몬스터 전용 주문은 회복 SP를 만들지 않는다.
    if e['kind'] == 'magic':
        e['spellSp'] = at(SPELL_SP.get(name), lv)
        if d['target'] == 'Attack' and not at(d['splash'], lv):
            e['singleMagic'] = True
    e.update(when)
    return e


def expected(skipped=None):
    ref = json.load(open(REF, encoding='utf-8')); out = {}
    slaves = json.load(open(SLAVE_REF, encoding='utf-8')); ORIG.update({int(i): 's' + i for i in slaves['slaves']})
    for mid, p in ref['pairs'].items(): ORIG.setdefault(p[0], mid)
    for mid, (orig, _aegis, _basis) in ref['pairs'].items():
        rows = [e for e in (entry(r, ref['skills'], skipped) for r in ref['mobs'][str(orig)]) if e]
        for e in rows:
            if e.get('buff') == 'mobEndure': e['motion'] = ENDURE_MOTION[orig]
        if rows: out[mid] = rows
    return out, ref['pairs'], slave_db(slaves, ref, skipped)


def slave_db(src, ref, skipped):
    """도감에 없는 부하. 카드 드롭은 게임 공통 0.04%"""
    out = {}
    for i, m in src['slaves'].items():
        r = {'name': m['name'], 'emoji': m['emoji'], **dict(zip(src['fields'], m['stats'])), 'walkMs': m['walkMs'], 'zeny': m['zeny']}
        if m['group']: r['group'] = m['group']
        if m['boss']: r['bossType'] = '보스형'
        if m['copy']: r['copy'] = True                        # 소환판: 처치 기록과 의뢰에 들지 않는다
        rows = [e for e in (entry(x, ref['skills'], skipped) for x in ref['mobs'].get(i, [])) if e]
        for e in rows:
            if e.get('buff') == 'mobEndure': e['motion'] = ENDURE_MOTION[int(i)]
        if rows: r['inflict'] = rows
        r['drops'] = {n: 0.04 if n.endswith(' 카드') else rate for n, (_a, rate) in m['drops'].items()}
        out['s' + i] = r
    return out


def main():
    skipped = collections.Counter(); exp, pairs, slaves = expected(skipped)
    text_s = '{\n' + ',\n'.join('  "%s": %s' % (k, json.dumps(v, ensure_ascii=False)) for k, v in slaves.items()) + '\n}\n'
    old_s = open(SLAVE_DB, encoding='utf-8', newline='').read() if os.path.exists(SLAVE_DB) else ''
    if '--skipped' in sys.argv:
        for (name, why), n in skipped.most_common(): print(n, name, why)
        return
    old = open(DB, encoding='utf-8', newline='').read()
    new = re.sub(r'"inflict": \[.*?\], (?="drops":)', '', old); new = new.replace('"ownSkill": true, ', '')
    game = json.loads(new)
    extra = {m: '"ownSkill": true, ' for m in game if m not in pairs}   # 원작에 짝이 없는 몬스터만 게임이 만든 기술을 쓴다
    extra.update({m: '"inflict": ' + json.dumps(rows, ensure_ascii=False) + ', ' for m, rows in exp.items()})
    for mid, text in extra.items():                           # 몬스터마다 drops 바로 앞에 넣는다
        head = re.search(r'^  "%s": \{' % mid, new, re.M); at_ = head.end() + re.search(r'"drops": ?\{', new[head.end():]).start()
        nxt = re.search(r'^  "\d+": \{', new[head.end():], re.M)
        assert not nxt or at_ < head.end() + nxt.start(), mid
        new = new[:at_] + text + new[at_:]
    got = json.loads(new)
    assert {k: v['inflict'] for k, v in got.items() if 'inflict' in v} == exp
    if '--check' in sys.argv:
        same = new == old and text_s == old_s
        print('일치' if same else '다름'); sys.exit(not same)
    open(DB, 'w', encoding='utf-8', newline='').write(new)
    open(SLAVE_DB, 'w', encoding='utf-8', newline='').write(text_s)
    print('몬스터 %d종, 기술 %d줄, 옮기지 않은 줄 %d, 게임 자체 기술 %d종' % (len(exp), sum(map(len, exp.values())), sum(skipped.values()), sum('ownSkill' in v for v in got.values())))


if __name__ == '__main__': main()
