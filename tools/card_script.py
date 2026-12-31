"""원작(rAthena pre-re) 카드 Script -> TextRAG 카드 필드 변환.

convert(script) -> (fields, left)
  fields : source/item-effects.js 가 실제로 소비하는 필드만 담는다.
  left   : 아직 게임에 대응 기능이 없는 문장(사람이 읽을 한국어 이름). 카드의 `notWorking`이 된다.
convert(script, gear=True)는 장비용이다(tools/build_equip_effects.py). 무기 속성·상태 내성처럼 장비에만 연 규칙이 더 있다.
값은 원작 Script에서만 가져온다. 해석하지 못한 문장은 추측하지 않고 left로 보낸다.
"""
import re

RACE = {'Brute': '동물', 'Demon': '악마', 'DemiHuman': '인간형', 'Insect': '곤충', 'Plant': '식물',
        'Undead': '언데드', 'Fish': '어류', 'Dragon': '드래곤', 'Angel': '천사', 'Formless': '무형'}
# 플레이어 전용 종족(PvP)은 몬스터 사냥 게임에 대상이 없다.
PLAYER_RACE = {'Player_Human', 'Player_Doram'}
ELE = {'Neutral': '무속성', 'Water': '수속성', 'Earth': '지속성', 'Fire': '화속성', 'Wind': '풍속성',
       'Poison': '독속성', 'Holy': '성속성', 'Dark': '암속성', 'Ghost': '염속성', 'Undead': '불사속성'}
SIZE = {'Small': '소형', 'Medium': '중형', 'Large': '대형'}
STATUS = {'Poison': 'poison', 'Stun': 'stun', 'Freeze': 'freeze', 'Stone': 'stone', 'Curse': 'curse',
          'Blind': 'blind', 'Silence': 'silence', 'Sleep': 'sleep', 'Bleeding': 'bleeding', 'Confusion': 'chaos'}
STATUS_KO = {'Poison': '독', 'Stun': '스턴', 'Freeze': '동빙', 'Stone': '석화', 'Curse': '저주', 'Blind': '암흑',
             'Silence': '침묵', 'Sleep': '수면', 'Bleeding': '출혈', 'Confusion': '혼란'}
# 몬스터에게 걸었을 때 실제로 작동하는 상태. 값은 초(원작 NPC_* Duration2). 저항 계산은 source/item-effects.js applyMobStatus
MOB_STATUS = {'Stun': ('stun', 5), 'Freeze': ('freeze', 12), 'Sleep': ('sleep', 30), 'Stone': ('stoneCurse', 20),
              'Poison': ('poison', 60), 'Curse': ('curse', 30), 'Silence': ('silence', 30), 'Confusion': ('chaos', 30),
              'Blind': ('blind', 30), 'Bleeding': ('bleeding', 120)}
GROUP = {'Goblin': '고블린', 'Kobold': '코볼트', 'Orc': '오크', 'Golem': '골렘', '3': '오크'}
SKILL = {
 'TF_DOUBLE': '더블 어택', 'TF_POISON': '인베넘', 'TF_DETOXIFY': '해독', 'TF_HIDING': '하이딩', 'TF_STEAL': '스틸',
 'TF_PICKSTONE': '돌 줍기', 'TF_THROWSTONE': '돌 던지기', 'AS_CLOAKING': '클로킹', 'AS_SONICBLOW': '소닉 블로우',
 'AL_HEAL': '힐', 'AL_CURE': '큐어', 'AL_TELEPORT': '텔레포트', 'AL_INCAGI': '민첩성 증가', 'AL_DECAGI': '민첩성 감소',
 'AL_BLESSING': '블레싱', 'AL_CRUCIS': '시그넘 크루시스', 'MG_SIGHT': '사이트', 'MG_STONECURSE': '스톤 커스',
 'MG_FIREBOLT': '화이어 볼트', 'MG_COLDBOLT': '콜드 볼트', 'MG_LIGHTNINGBOLT': '라이트닝 볼트', 'MG_FIREBALL': '화이어 볼',
 'MG_FIREWALL': '화이어 월', 'MG_FROSTDIVER': '프로스트 다이버', 'MG_NAPALMBEAT': '네이팜 비트',
 'MG_SOULSTRIKE': '소울 스트라이크', 'MG_THUNDERSTORM': '썬더 스톰', 'WZ_METEOR': '메테오 스톰', 'WZ_JUPITEL': '유피텔 썬더',
 'WZ_VERMILION': '로드 오브 버밀리온', 'WZ_STORMGUST': '스톰 가스트', 'WZ_FROSTNOVA': '프로스트 노바',
 'WZ_EARTHSPIKE': '어스 스파이크', 'WZ_HEAVENDRIVE': '헤븐즈 드라이브', 'WZ_QUAGMIRE': '콰그마이어', 'WZ_WATERBALL': '워터 볼',
 'WZ_SIGHTRASHER': '사이트래셔', 'HW_NAPALMVULCAN': '네이팜 발칸', 'SA_DISPELL': '디스펠', 'SA_CASTCANCEL': '캐스트 캔슬',
 'SA_SPELLBREAKER': '스펠 브레이커', 'SA_LANDPROTECTOR': '랜드 프로텍터', 'SM_BASH': '배쉬', 'SM_MAGNUM': '매그넘 브레이크',
 'SM_ENDURE': '인듀어', 'SM_PROVOKE': '프로보크', 'CR_GRANDCROSS': '그랜드 크로스', 'CR_AUTOGUARD': '오토 가드',
 'CR_SHIELDCHARGE': '쉴드 차지', 'PR_GLORIA': '글로리아', 'PR_KYRIE': '기리에 엘레이손', 'PR_IMPOSITIO': '임포시티오 마누스',
 'PR_LEXAETERNA': '렉스 에테르나', 'PR_LEXDIVINA': '렉스 디비나', 'AC_CONCENTRATION': '집중력 향상', 'MC_DISCOUNT': '디스카운트',
 'MC_MAMMONITE': '매머나이트', 'RG_STRIPWEAPON': '스트립 웨폰', 'RG_STRIPARMOR': '스트립 아머', 'RG_INTIMIDATE': '인티미데이트',
 'BA_FROSTJOKER': '썰렁한 농담', 'DC_WINKCHARM': '매혹의 윙크', 'BD_LULLABY': '자장가', 'HT_ANKLESNARE': '앵클 스네어',
 'WS_CARTTERMINATION': None, 'SA_VOLCANO': '볼케이노', 'NPC_EARTHQUAKE': None, 'LK_BERSERK': None, 'AL_PNEUMA': None,
 'MO_CALLSPIRITS': '축기', 'PF_SPIDERWEB': None, 'HP_ASSUMPTIO': None, 'AC_DOUBLE': '더블 스트레이핑',
 'CR_SHIELDBOOMERANG': '쉴드 부메랑', 'AC_SHOWER': '애로우 샤워', 'BA_MUSICALSTRIKE': '뮤지컬 스트라이크',
 'DC_THROWARROW': '화살 감아 던지기', 'KN_BOWLINGBASH': '볼링 배쉬',
 'BS_MAXIMIZE': '맥시마이즈 파워', 'WS_MELTDOWN': None, 'AS_ENCHANTPOISON': '인챈트 포이즌', 'BA_PANGVOICE': '팽 보이스',
}
# 장비(gear=True)에서만 쓰는 스킬 이름
GEAR_SKILL = {'SA_FROSTWEAPON': '프로스트 웨폰', 'SA_LIGHTNINGLOADER': '라이트닝 로더', 'SA_SEISMICWEAPON': '사이즈믹 웨폰',
              'SA_FLAMELAUNCHER': '프레임 런쳐', 'KN_PIERCE': '피어스', 'HT_FLASHER': '플래셔', 'AC_CHARGEARROW': '차지 애로우',
              'BS_HAMMERFALL': '해머폴', 'RG_RAID': '기습'}
SKILL_KO = {'NPC_SLOWCAST': '슬로우 캐스트', 'NPC_WIDEBLEEDING': '와이드 블리딩',
            'WZ_FIREPILLAR': '파이어 필라', 'AL_HOLYLIGHT': '홀리 라이트', 'NPC_EARTHQUAKE': '어스퀘이크', 'LK_BERSERK': '버서크',
            'AL_PNEUMA': '뉴마', 'HP_ASSUMPTIO': '아숨프티오'}
# 원작 아이템 번호 -> 게임 아이템 이름(실존 여부는 build_card_effects.py가 확인)
ITEMS = {'909': '젤로피', '7126': '라지 젤로피', '603': '오래된파란상자', '644': '선물상자', '715': '옐로우 젬스톤', '716': '레드 젬스톤',
         '717': '블루 젬스톤', '990': '레드 블러드', '991': '크리스탈 블루', '992': '윈드 오브 버듀어', '993': '그린 라이브',
         '756': '오리데오콘 원석', '757': '에르늄 원석', '517': '고기', '531': '사과 주스', '532': '바나나 주스', '534': '당근 주스', '529': '사탕',
         '507': '빨간 허브', '508': '옐로 허브', '509': '하얀허브', '513': '바나나', '536': '아이스크림', '12118': '레지스트 파이어 포션',
         '12119': '레지스트 콜드 포션', '12120': '레지스트 어스 포션', '12121': '레지스트 썬더 포션'}
# 게임에 아이템 자체가 없어 드롭을 연결할 수 없는 것(표시용 이름)
ITEM_KO = {'12027': '낄낄 웃는 상자', '12028': '벼락의 상자', '12029': '우울한 상자', '12030': '원한의 상자', '12031': '졸린 상자',
           '12032': '폭우의 상자', '12033': '햇빛의 상자', '12034': '헐떡이는 상자', '12043': '봄버 스테이크', '12048': '허브꿀차',
           '12053': '조개탕', '12058': '촉수 치즈 그라탕', '12063': '후르츠 믹스', '12068': '맛탕', '528': '괴물의 먹이', '530': '막대사탕', '12130': '쿠키 주머니',
           '544': '회', '551': '초밥'}
JOB = {'Job_Swordman': '검사', 'Job_Merchant': '상인', 'Job_Thief': '도둑', 'Job_Mage': '마법사', 'Job_Archer': '궁수',
       'Job_Acolyte': '복사'}
JOB_EXACT = {'Job_Priest', 'Job_Novice', 'Job_SuperNovice', 'Job_Rogue', 'Job_Sage', 'Job_Assassin', 'Job_Dancer'}
SIMPLE = {'bStr': 'str', 'bAgi': 'agi', 'bVit': 'vit', 'bInt': 'int', 'bDex': 'dex', 'bLuk': 'luk', 'bBaseAtk': 'atk',
          'bAtk': 'atk', 'bDef': 'def', 'bMdef': 'mdef', 'bHit': 'hit', 'bFlee': 'flee', 'bFlee2': 'perfectFlee',
          'bCritical': 'crit', 'bMaxHP': 'maxHp', 'bMaxSP': 'maxSp', 'bMaxHPrate': 'maxHpPct', 'bMaxSPrate': 'maxSpPct',
          'bHPrecovRate': 'hpRegenPct', 'bSPrecovRate': 'spRegenPct', 'bMatkRate': 'matkPct', 'bUseSPrate': 'spCostRatePct',
          'bAspdRate': 'aspdRatePct', 'bAspd': 'aspd', 'bLongAtkRate': 'rangedAtkPct', 'bCritAtkRate': 'critDmgPct', 'bCriticalLong': 'rangedCrit',
          'bMatk': 'matk', 'bLongAtkDef': 'rangedDmgReduce', 'bShortWeaponDamageReturn': 'meleeReflectPct',
          'bMagicDamageReturn': 'magicReflectPct'}
BOOL = {'bNoSizeFix': 'noSizePenalty'}
NOT_KO = {
 'bNoGemStone': '젬스톤 소모 없음', 'bSpeedRate': '이동 속도 증가', 'bNoWalkDelay': '피격 경직 없음', 'bNoCastCancel': '캐스팅 중단 없음',
 'bUnbreakableWeapon': '무기 파괴 방지', 'bUnbreakableArmor': '갑옷 파괴 방지', 'bIntravision': '숨은 몬스터 감지', 'bBreakWeaponRate': '무기 파괴',
 'bBreakArmorRate': '방어구 파괴', 'bSPVanishRate': '적 SP 감소', 'bClassChange': '몬스터 변환', 'bComaClass': '즉사(코마)', 'bHealPower': '힐 효율 증가',
 'bGetZenyNum': '처치 시 제니 획득', 'bIgnoreMdefClassRate': 'MDEF 무시', 'bAddItemGroupHealRate': '음식 회복량 증가', 'bAddItemHealRate': '음식 회복량 증가',
 'bAddMonsterDropItemGroup': '처치 시 무작위 아이템 획득', 'bAddDamageClass': '특정 몬스터 추가 피해', 'bAddDefMonster': '특정 몬스터 피해 변화',
 'bAddSkillBlow': '넉백', 'bHPRegenRate': '주기적 HP 회복', 'bSPRegenRate': '주기적 SP 회복', 'bSPRegenRate': '주기적 SP 회복', 'bRestartFullRecover': '부활 시 완전 회복',
 'bUnbreakableHelm': '투구 파괴 방지', 'bSplashRange': '스플래시', 'bWeaponComaRace': '즉사(코마)', 'bPerfectHitRate': '필중', 'bNoKnockback': '넉백 없음', 'bAddEff2': '자신에게 상태이상',
}


def _split(src):
    """최상위 문장 단위로 자른다. if 블록은 ('if', 조건, 본문, else본문)."""
    src = src.strip()
    out = []
    while src:
        src = src.lstrip(' ;\n\t')
        if not src:
            break
        if re.match(r'if\s*\(', src):
            i = src.index('('); d = 0
            for j in range(i, len(src)):
                d += {'(': 1, ')': -1}.get(src[j], 0)
                if d == 0:
                    break
            cond = src[i + 1:j]; body, src = _block(src[j + 1:])
            els = None
            m = re.match(r'\s*else\b', src)
            if m:
                els, src = _block(src[m.end():])
            out.append(('if', cond, body, els))
        else:
            k = _end(src)
            out.append(('st', src[:k].strip())); src = src[k + 1:]
    return out


def _end(s):
    q = False
    for i, c in enumerate(s):
        if c == '"' and s[i - 1:i] != '\\': q = not q
        elif c == ';' and not q: return i
    return len(s)


def _block(s):
    s = s.lstrip()
    if s.startswith('{'):
        d = 0
        for i, c in enumerate(s):
            d += {'{': 1, '}': -1}.get(c, 0)
            if d == 0:
                return s[1:i], s[i + 1:]
    k = _end(s)
    return s[:k + 1], s[k + 1:]


def _args(s):
    out, cur, d, q = [], '', 0, False
    for i, c in enumerate(s):
        if c == '"' and s[i - 1:i] != '\\': q = not q
        if c == ',' and d == 0 and not q: out.append(cur.strip()); cur = ''
        else:
            d += {'(': 1, ')': -1}.get(c, 0); cur += c
    out.append(cur.strip())
    return [a.strip('"') for a in out]


def _cond(c):
    c = c.strip()
    ops = {'<': ('refineMax', -1), '<=': ('refineMax', 0), '>': ('refineMin', 1), '>=': ('refineMin', 0)}
    m = re.fullmatch(r'getrefine\(\)\s*(<=|>=|<|>)\s*(\d+)', c)
    if m: return {ops[m[1]][0]: int(m[2]) + ops[m[1]][1]}
    m = re.fullmatch(r'readparam\(b(\w+)\)\s*>=\s*(\d+)', c)
    if m: return {'baseMin': {m[1].lower(): int(m[2])}}
    parts = [x.strip() for x in c.split('||')]
    if all(re.fullmatch(r'BaseClass\s*==\s*Job_\w+', x) for x in parts):
        return {'jobLine': [JOB[re.search(r'Job_\w+', x)[0]] for x in parts]}
    if all(re.fullmatch(r'BaseJob\s*==\s*Job_\w+', x) for x in parts):
        return {'job': [re.search(r'Job_\w+', x)[0] for x in parts]}
    return None


def _negate(w):
    if 'refineMax' in w: return {'refineMin': w['refineMax'] + 1}
    if 'refineMin' in w: return {'refineMax': w['refineMin'] - 1}
    if 'baseMin' in w: return {'baseBelow': w['baseMin']}
    raise ValueError(w)


def _num(x):
    return int(x) if re.fullmatch(r'[+-]?\d+', x) else None


def _level(x):
    """'3+7*(getskilllv("X") == 10)' -> (3, 10)"""
    if _num(x) is not None: return int(x), None
    m = re.fullmatch(r'(\d+)\+(\d+)\*\(getskilllv\("?\w+"?\)\s*==\s*(\d+)\)', x)
    return (int(m[1]), int(m[1]) + int(m[2])) if m else (None, None)


def _rate(x):
    """확률 식 -> [(조건 또는 None, 값)]"""
    x = x.strip()
    if _num(x) is not None: return [(None, int(x))]
    x = re.sub(r'^\((.*)\)$', r'\1', x)
    m = re.fullmatch(r'(\d+)\+(\d+)\*\((.+)\)', x)
    if m:
        c = m[3].strip(); c = re.sub(r'^\((.*)\)$', r'\1', c)
        w = _cond(c)
        a, b = int(m[1]), int(m[1]) + int(m[2])
        if w and 'baseMin' in w: return [(_negate(w), a), (w, b)]
        if w: return [({k + 'Not': v for k, v in w.items()}, a), (w, b)]
    return None


def _add(f, key, sub, v):
    d = f.setdefault(key, {}); d[sub] = d.get(sub, 0) + v
    if not d[sub]: del d[sub]


def _refine_rate(x):
    """'2000+(getrefine()*200)' -> (2000, 200)"""
    if _num(x) is not None: return int(x), 0
    m = re.fullmatch(r'(\d+)\+\((?:getrefine\(\)\*(\d+)|(\d+)\*getrefine\(\))\)', x.replace(' ', ''))
    return (int(m[1]), int(m[2] or m[3])) if m else None


def _gear(f, kind, b, a, no):
    """장비에만 연 규칙. 처리했으면 True."""
    strip = lambda x: re.sub(r'^(RC2?|Ele|Eff|Size|Class)_', '', x)
    n = _num(a[-1]) if a else None
    skill = lambda x: GEAR_SKILL.get(x) or SKILL.get(x)
    if b == 'bAtkEle': f['element'] = ELE[strip(a[0])]
    elif b == 'bResEff' and _refine_rate(a[1]) and _refine_rate(a[1])[0] < 10000:
        v, per = _refine_rate(a[1]); k = STATUS[strip(a[0])]
        _add(f, 'statusResist', k, v / 100)
        if per: _add(f, 'refineResist', k, per / 100)
    elif b == 'bIgnoreDefRace':
        r = strip(a[0])
        if r not in PLAYER_RACE: f.setdefault('defIgnoreRace', []).append(RACE[r])
    elif b == 'bIgnoreDefClass' and a[0] == 'Class_Boss' and f.get('defIgnore') == 'normal': f['defIgnore'] = True
    elif b in ('bHPLossRate', 'bSPLossRate') and len(a) == 2 and int(a[0]) * 10000 % int(a[1]) == 0:
        f['hpDrainSelf' if b[1] == 'H' else 'spDrainSelf'] = int(a[0]) * 10000 // int(a[1])
    elif b == 'bNoRegen': f.setdefault('noRegen', []).append({1: 'hp', 2: 'sp'}[n])
    elif b in ('bMagicHPGainValue', 'bMagicSPGainValue'): f.setdefault('killGain', []).append({b[6:8].lower(): n, 'by': 'magic'})
    elif b == 'bHealPower' and n is not None: f['healPower'] = n
    elif b == 'bHealPower' and a[0] == '(getrefine()*3/2)': f.setdefault('refineStat', {})['healPower'] = 1.5
    elif b == 'bDelayRate' and n is not None: f['delayReduction'] = -n / 100
    elif b == 'bFlee' and a[0] == '-(readparam(bAgi)+BaseLevel)': f.setdefault('statPer', {})['flee'] = {'from': ['agi', 'lv'], 'per': -1}
    elif b in ('bAddEle', 'bSubEle') and strip(a[0]) == 'All':
        for e in ELE.values(): _add(f, 'elemAtk' if b == 'bAddEle' else 'elemReduce', e, n)
    elif b == 'bAddDamageClass' and a[0] == '1188': no('봉건(게임에 없는 몬스터)에게 주는 피해 증가')
    elif b == 'bAddEffOnSkill':
        e = strip(a[1]); r = _refine_rate(a[2]); ko = skill(a[0])
        if not ko or e not in MOB_STATUS or r is None: no(f'{SKILL_KO.get(a[0], a[0])} 사용 시 {STATUS_KO[e]}'); return True
        x = {'on': ko, 'se': MOB_STATUS[e][0], 'chance': r[0] / 10000, 'turns': MOB_STATUS[e][1]}
        if r[1]: x['perRefine'] = r[1] / 10000
        f.setdefault('skillStatus', []).append(x)
    elif b == 'bAutoSpellOnSkill' and skill(a[0]) and skill(a[1]) and _num(a[2]) and _num(a[3]):
        f.setdefault('skillSpell', []).append({'on': skill(a[0]), 'skill': skill(a[1]), 'lv': int(a[2]), 'rate': int(a[3]) / 1000})
    elif b == 'bAutoSpell' and a[0] in GEAR_SKILL and _num(a[1]) and _num(a[2]):
        f.setdefault('hitSpell', []).append({'skill': GEAR_SKILL[a[0]], 'lv': int(a[1]), 'rate': int(a[2]) / 1000})
    else: return False
    return True


def convert(script, items=None, gear=False):
    f, left, conds = {}, [], []
    def no(x):
        if x not in left: left.append(x)
    def when(w, sub):
        for c in conds:
            if c['if'] == w:
                for k, v in sub.items():
                    if isinstance(v, list): c.setdefault(k, []).extend(v)
                    elif isinstance(v, dict): c.setdefault(k, {}).update(v)
                    else: c[k] = c.get(k, 0) + v
                return
        conds.append(dict({'if': w}, **sub))
    for st in _split(script or ''):
        if st[0] == 'if':
            _, c, body, els = st
            if re.fullmatch(r'!isequipped\([\d,\s]+\)', c.strip()):   # 네 장 세트를 다 꽂으면 꺼지는 조건: 세트는 콤보 엔진 소관
                f2, l2 = convert(body, items, gear); f.update(f2); [no(x) for x in l2]; continue
            if gear and 'vip_status' in c: no('VIP 서버 전용 추가 효과'); continue
            w = _cond(c)
            for ww, b in ((w, body), (_negate(w) if w and els else None, els)):
                if not b: continue
                if ww is None: no('조건부 효과'); continue
                f2, l2 = convert(b, items, gear); [no(x) for x in l2]
                if f2: when(ww, f2)
            continue
        s = st[1]
        if not s: continue
        m = re.match(r'(bonus[2-5]?|skill|autobonus2?)\s+(.*)$', s, re.S)
        if not m: no('특수 효과'); continue
        kind, a = m[1], _args(m[2])
        if kind.startswith('autobonus'):
            f2, l2 = convert(a[0].replace('\\"', '"').strip().strip('{}'), items, gear) if gear and kind == 'autobonus' else ({}, [1])
            if f2 and not l2 and 'WEAPON' in a[3]: f.setdefault('autoBuff', []).append({'rate': int(a[1]) / 1000, 'turns': int(a[2]) // 1000, 'give': f2})
            else: no('일시 강화 발동')
            continue
        if kind == 'skill':
            ko = SKILL.get(a[0]) or SKILL.get(a[0].strip('"')) or (gear and GEAR_SKILL.get(a[0]))
            if ko: _add(f, 'grantSkill', ko, int(a[1]))
            else: no((SKILL_KO.get(a[0], a[0])) + ' 스킬 사용')
            continue
        b, a = a[0], a[1:]
        if gear and b == 'bMaxHPRate': b = 'bMaxHPrate'
        if gear and _gear(f, kind, b, a, no): continue
        strip = lambda x: re.sub(r'^(RC2?|Ele|Eff|Size|Class)_', '', x)
        n = _num(a[-1]) if a else None
        if kind == 'bonus' and b in SIMPLE:
            k = SIMPLE[b]
            if n is not None:
                f[k] = f.get(k, 0) + n; continue
            m = re.fullmatch(r'\(?readparam\(b(\w+)\)/(\d+)\)?', a[0])
            if m: f.setdefault('statPer', {})[k] = {'from': m[1].lower(), 'per': int(m[2])}; continue
            m = re.fullmatch(r'\(JobLevel/(\d+)\)', a[0])
            if m: f.setdefault('statPer', {})[k] = {'from': 'jobLv', 'per': int(m[1])}; continue
            m = re.fullmatch(r'getrefine\(\)(?:\*(-?\d+))?([+-]\d+)?', a[0])
            if m:
                f.setdefault('refineStat', {})[k] = int(m[1] or 1)
                if m[2]: f[k] = f.get(k, 0) + int(m[2])
                continue
            no('조건부 효과'); continue
        if b == 'bAllStats' and n is not None:
            for k in ('str', 'agi', 'vit', 'int', 'dex', 'luk'): f[k] = f.get(k, 0) + n
        elif b == 'bCastrate' and len(a) == 1:
            if n is not None: f['castReduction'] = round(f.get('castReduction', 0) - n / 100, 4)
            elif a[0] == 'getrefine()*-1': f.setdefault('refineStat', {})['castReduction'] = 0.01
            else: no('조건부 효과')
        elif b == 'bDelayRate' and n is not None and n < 0: f['delayReduction'] = -n / 100
        elif b in BOOL: f[BOOL[b]] = True
        elif b == 'bNoMagicDamage' and n == 100: f['magicImmune'] = True
        elif b == 'bIgnoreDefClass' and a[0] == 'Class_Normal': f['defIgnore'] = 'normal'
        elif b == 'bHPLossRate' and a[1] == '10000': f['hpDrainSelf'] = int(a[0])
        elif b == 'bDefRatioAtkClass': f['defRatioAttack'] = 1
        elif b == 'bSPDrainValue' and n is not None: f['attackSpCost'] = f.get('attackSpCost', 0) - n
        elif b == 'bSplashRange': f['splashRange'] = n
        elif b == 'bDefEle': f['armorElement'] = ELE[strip(a[0])]
        elif b in ('bSPGainValue', 'bHPGainValue'): f.setdefault('killGain', []).append({b[1:3].lower(): n})
        elif b == 'bSPGainRace':
            if strip(a[0]) in RACE: f.setdefault('killGain', []).append({'race': RACE[strip(a[0])], 'sp': n})
        elif b in ('bAddRace', 'bSubRace', 'bMagicAddRace', 'bCriticalAddRace', 'bExpAddRace') and len(a) == 2:
            r = strip(a[0]); key = {'bAddRace': 'raceAtk', 'bSubRace': 'raceDmgReduce', 'bMagicAddRace': 'magicRaceAtk',
                                    'bCriticalAddRace': 'critRace', 'bExpAddRace': 'expRace'}[b]
            if r in PLAYER_RACE: continue
            if r in RACE: _add(f, key, RACE[r], n)
            elif r == 'All' and b == 'bSubRace': f['dmgReduceAll'] = f.get('dmgReduceAll', 0) + n
            else: no('종족 효과(' + r + ')')
        elif b in ('bAddEle', 'bSubEle') and len(a) == 2:
            _add(f, 'elemAtk' if b == 'bAddEle' else 'elemReduce', ELE[strip(a[0])], n)
        elif b in ('bAddSize', 'bSubSize'):
            z = strip(a[0]); key = 'sizeAtk' if b == 'bAddSize' else 'sizeDmgReduce'
            for q in (SIZE.values() if z == 'All' else [SIZE[z]]): _add(f, key, q, n)
        elif b == 'bAddClass' and strip(a[0]) in ('All', 'Boss'):
            k = {'All': 'physicalDamagePct', 'Boss': 'bossAtk'}[strip(a[0])]; f[k] = f.get(k, 0) + n
        elif b == 'bSubClass' and strip(a[0]) in ('Normal', 'Boss'): _add(f, 'classDmgReduce', {'Normal': '일반', 'Boss': '보스'}[strip(a[0])], n)
        elif b == 'bAddRace2' and strip(a[0]) in GROUP: _add(f, 'groupAtk', GROUP[strip(a[0])], n)
        elif b == 'bSkillAtk':
            ko = SKILL.get(a[0])
            if ko and ko != '화이어 월': _add(f, 'skillDmg', ko, n)   # 화이어 월은 턴마다 따로 피해를 준다
            else: no((SKILL_KO.get(a[0]) or ko or a[0]) + ' 피해 증가')
        elif b == 'bCastrate' and len(a) == 2: no(f"{SKILL.get(a[0], a[0])} 캐스팅 변화")
        elif b == 'bResEff':
            if n >= 10000:
                im = f.setdefault('immune', [])
                if STATUS[strip(a[0])] not in im: im.append(STATUS[strip(a[0])])
            else: no(f'{STATUS_KO[strip(a[0])]} 내성 {n // 100}%')
        elif b in ('bHPDrainRate', 'bSPDrainRate') and len(a) == 2:
            f['hpDrain' if b == 'bHPDrainRate' else 'spDrain'] = {'rate': int(a[0]) / 1000, 'pct': int(a[1]) / 100}
        elif b in ('bAddEff', 'bAddEffWhenHit'):
            e = strip(a[0]); r = _rate(a[1])
            tag = '피격 시 ' if b == 'bAddEffWhenHit' else '공격 시 '
            if len(a) > 2 and 'ATF_SELF' in a[2]: no(tag + STATUS_KO[e] + '(자신에게도)')
            if e not in MOB_STATUS or r is None: no(tag + STATUS_KO[e]); continue
            se, turns = MOB_STATUS[e]
            for w, v in r:
                sub = {'hitStatus' if b == 'bAddEff' else 'hurtStatus': [{'se': se, 'chance': v / 10000, 'turns': turns}]}
                if w: when(w, sub)
                else:
                    for k, v2 in sub.items(): f.setdefault(k, []).extend(v2)
        elif b in ('bAutoSpell', 'bAutoSpellWhenHit'):
            ko = SKILL.get(a[0]); lv, top = _level(a[1]); r = _rate(a[2])
            hurt = b == 'bAutoSpellWhenHit'
            if not ko or lv is None or r is None or (hurt and a[0] == 'AL_TELEPORT'):   # 텔레포트는 몬스터 턴 중간에 전투를 비워 버린다
                no(('피격 시 ' if hurt else '공격 시 ') + (ko or SKILL_KO.get(a[0], a[0])) + ' 자동 시전'); continue
            for w, v in r:
                e = {'skill': ko, 'lv': lv, 'rate': v / 1000}
                if top: e['masterLv'] = top
                if len(a) > 3 and 'BF_MAGIC' in a[3]: e['by'] = 'all' if 'BF_WEAPON' in a[3] else 'magic'
                sub = {'hurtSpell' if hurt else 'hitSpell': [e]}
                if w: when(w, sub)
                else:
                    for k, v2 in sub.items(): f.setdefault(k, []).extend(v2)
        elif b == 'bAddMonsterDropItem':
            race = strip(a[1]) if len(a) == 3 else None
            nm = (ITEMS if items is None else items).get(a[0])
            if not nm: no('처치 시 ' + ITEM_KO.get(a[0], '아이템 ' + a[0]) + ' 획득'); continue
            e = {'item': nm, 'rate': n / 100}
            if race: e['race'] = RACE[race]
            f.setdefault('killDrop', []).append(e)
        else: no(NOT_KO.get(b, b))
    if conds: f['cond'] = conds
    f = {k: v for k, v in f.items() if v not in (0, {}, [], None)}
    return f, left


# ── 설명 문구 ──────────────────────────────────────────────
STAT_KO = {'str': 'STR', 'agi': 'AGI', 'vit': 'VIT', 'int': 'INT', 'dex': 'DEX', 'luk': 'LUK', 'atk': 'ATK', 'def': 'DEF',
           'mdef': 'MDEF', 'matk': 'MATK', 'hit': '명중률', 'flee': '회피율', 'perfectFlee': '완전회피', 'crit': '크리티컬', 'maxHp': 'Max HP',
           'maxSp': 'Max SP', 'aspd': '공격속도', 'rangedCrit': '원거리 무기 크리티컬'}
PCT_KO = {'maxHpPct': 'Max HP', 'maxSpPct': 'Max SP', 'hpRegenPct': 'HP 자연 회복력', 'spRegenPct': 'SP 자연 회복력', 'matkPct': 'MATK',
          'spCostRatePct': '스킬 SP 소모', 'aspdRatePct': '공격속도', 'rangedAtkPct': '원거리 무기 공격 피해', 'critDmgPct': '크리티컬 피해',
          'physicalDamagePct': '물리 피해', 'bossAtk': '보스형 몬스터에게 주는 피해'}
MOB_KO = {se: STATUS_KO[k] for k, (se, _) in MOB_STATUS.items()}
IMM_KO = {v: STATUS_KO[k] for k, v in STATUS.items()}
JOB_KO = {'Job_Priest': '프리스트', 'Job_Novice': '노비스', 'Job_SuperNovice': '슈퍼노비스', 'Job_Rogue': '로그', 'Job_Sage': '세이지',
          'Job_Assassin': '어쌔신', 'Job_Dancer': '댄서'}


def _sg(n): return f'{n:+g}'
def _pc(x): return f'{round(x * 100, 2):g}%'


def _grp(d, fmt):
    by = {}
    if set(d) == set(ELE.values()) and len(set(d.values())) == 1: return [fmt('모든 속성', d['무속성'])]
    for k, v in d.items(): by.setdefault(v, []).append(k)
    return [fmt('·'.join(k), v) for v, k in by.items()]


def _rn(names): return '·'.join(n if n.endswith('형') else n + '형' for n in names.split('·'))


def _when(w):
    if 'refineMax' in w: return f"제련도 {w['refineMax']}이하"
    if 'refineMin' in w: return f"제련도 {w['refineMin']}이상"
    for k, t in (('baseMin', '이상'), ('baseBelow', '미만')):
        if k in w: return '·'.join(f'순수 {a.upper()} {b}{t}' for a, b in w[k].items())
    if 'jobLine' in w: return '·'.join(w['jobLine']) + '계열'
    if 'job' in w: return '·'.join(JOB_KO[j] for j in w['job'])
    if 'jobNot' in w: return '·'.join(JOB_KO[j] for j in w['jobNot']) + ' 외'
    if 'jobLineNot' in w: return '·'.join(w['jobLineNot']) + '계열 외'


def describe(f):
    """필드만 보고 만드는 한국어 설명 조각 목록."""
    o = []
    if 'element' in f: o.append(f"무기 속성: {f['element']}")
    allst = {f.get(k) for k in ('str', 'agi', 'vit', 'int', 'dex', 'luk')}
    if len(allst) == 1 and None not in allst: o.append(f'모든 능력치 {_sg(allst.pop())}'); skip = {'str', 'agi', 'vit', 'int', 'dex', 'luk'}
    else: skip = set()
    for k, t in STAT_KO.items():
        if k in f and k not in skip: o.append(f'{t} {_sg(f[k])}')
    for k, t in PCT_KO.items():
        if k in f: o.append(f'{t} {_sg(f[k])}%')
    for k, v in f.get('refineStat', {}).items():
        o.append(f"제련도 1당 {'변동 캐스팅 ' + _sg(-v * 100) + '%' if k == 'castReduction' else '마법 반사 확률 +' + str(v) + '%' if k == 'magicReflectPct' else '힐 회복량 ' + _sg(v) + '%' if k == 'healPower' else STAT_KO[k] + ' ' + _sg(v)}")
    for k, v in f.get('statPer', {}).items():
        if v['from'] == ['agi', 'lv']: o.append(f'{STAT_KO[k]}이 순수 AGI와 레벨의 합만큼 감소'); continue
        o.append((f"Job 레벨 {v['per']}당" if v['from'] == 'jobLv' else f"순수 {v['from'].upper()} {v['per']}당") + f" {STAT_KO.get(k) or PCT_KO[k]} +1{'' if k in STAT_KO else '%'}")
    if 'castReduction' in f: o.append(f"변동 캐스팅 {_sg(-f['castReduction'] * 100)}%")
    if 'delayReduction' in f: o.append(f"스킬 후딜레이 {_sg(round(-f['delayReduction'] * 100, 2))}%")
    if f.get('noSizePenalty'): o.append('몬스터 크기에 상관없이 무기 피해 100%')
    if f.get('defIgnore'): o.append('모든 몬스터의 방어력 무시' if f['defIgnore'] is True else '일반 몬스터의 방어력 무시')
    if f.get('defIgnoreRace'): o.append(f"{_rn('·'.join(f['defIgnoreRace']))} 몬스터의 방어력 무시")
    if 'healPower' in f: o.append(f"힐 회복량 {_sg(f['healPower'])}%")
    if f.get('defRatioAttack'): o.append('적 방어력에 비례한 물리 피해')
    if f.get('splashRange'): o.append(f"일반 공격 스플래시(거리 {f['splashRange']})")
    c = f.get('attackSpCost')
    if c: o.append(f"공격 명중 시 SP {_sg(-c)}")
    if 'hpDrainSelf' in f: o.append(f"10초마다 HP -{f['hpDrainSelf']}")
    if 'spDrainSelf' in f: o.append(f"10초마다 SP -{f['spDrainSelf']}")
    if 'noRegen' in f: o.append('·'.join(x.upper() for x in f['noRegen']) + ' 자연 회복 없음')
    for k in ('raceAtk', 'elemAtk', 'sizeAtk', 'groupAtk'):
        nm = {'raceAtk': _rn, 'groupAtk': lambda n: n + ' 무리'}.get(k, str)
        o += _grp(f.get(k, {}), lambda n, v: f'{nm(n)} 몬스터에게 주는 물리 피해 {_sg(v)}%')
    o += _grp(f.get('magicRaceAtk', {}), lambda n, v: f'{_rn(n)} 몬스터에게 주는 마법 피해 {_sg(v)}%')
    o += _grp(f.get('critRace', {}), lambda n, v: f'{_rn(n)} 몬스터에게 크리티컬 {_sg(v)}')
    o += _grp(f.get('skillDmg', {}), lambda n, v: f'{n} 피해 {_sg(v)}%')
    if 'dmgReduceAll' in f: o.append(f"받는 피해 {_sg(-f['dmgReduceAll'])}%")
    for k, sfx in (('raceDmgReduce', '에게'), ('sizeDmgReduce', '에게'), ('classDmgReduce', ' 몬스터에게'), ('elemReduce', ' 공격에')):
        o += _grp(f.get(k, {}), lambda n, v: f"{_rn(n) if k == 'raceDmgReduce' else n}{sfx} 받는 피해 {_sg(-v)}%")
    if 'rangedDmgReduce' in f: o.append(f"원거리 물리 공격에 받는 피해 {_sg(-f['rangedDmgReduce'])}%")
    if 'armorElement' in f: o.append(f"갑옷을 {f['armorElement']}으로 변경")
    if f.get('magicImmune'): o.append('마법 공격 피해 무효')
    if 'magicReflectPct' in f: o.append(f"마법 공격을 {f['magicReflectPct']}% 확률로 반사")
    if 'meleeReflectPct' in f: o.append(f"근접 물리 피해의 {f['meleeReflectPct']}% 반사")
    if f.get('immune'): o.append('·'.join(IMM_KO[x] for x in f['immune']) + ' 면역')
    o += _grp({STATUS_KO[k]: f['statusResist'][v] for k, v in STATUS.items() if v in f.get('statusResist', {})}, lambda n, v: f'{n} 내성 {_sg(v)}%')
    o += _grp({STATUS_KO[k]: f['refineResist'][v] for k, v in STATUS.items() if v in f.get('refineResist', {})}, lambda n, v: f'제련도 1당 {n} 내성 {_sg(v)}%')
    for k, t in (('hitStatus', '물리 공격 시'), ('hurtStatus', '물리 피격 시')):
        for e in f.get(k, []): o.append(f"{t} {_pc(e['chance'])} 확률로 적에게 {MOB_KO[e['se']]}")
    for e in f.get('skillStatus', []):
        o.append(f"{e['on']} 명중 시 {_pc(e['chance'])} 확률로 적에게 {MOB_KO[e['se']]}" + (f"(제련도 1당 +{_pc(e['perRefine'])})" if 'perRefine' in e else ''))
    for e in f.get('skillSpell', []): o.append(f"{e['on']} 명중 시 {_pc(e['rate'])} 확률로 {e['skill']} Lv.{e['lv']} 자동 시전")
    for e in f.get('autoBuff', []): o.append(f"물리 공격 시 {_pc(e['rate'])} 확률로 {e['turns']}초 동안 {', '.join(describe(e['give']))}")
    for k, t in (('hpDrain', 'HP'), ('spDrain', 'SP')):
        if k in f: o.append(f"일반 공격 시 {_pc(f[k]['rate'])} 확률로 피해량의 {_pc(f[k]['pct'])}를 {t}로 흡수")
    for k, t in (('hitSpell', '일반 공격 시'), ('hurtSpell', '피격 시')):
        for e in f.get(k, []):
            t2 = {'magic': '마법 ', 'all': '물리·마법 '}.get(e.get('by'), '물리 ' if k == 'hurtSpell' else '') + t
            top = f"(Lv.{e['masterLv']} 습득 시 Lv.{e['masterLv']})" if 'masterLv' in e else ''
            o.append(f"{t2} {_pc(e['rate'])} 확률로 {e['skill']} Lv.{e['lv']}{top} 자동 시전")
    for e in f.get('killGain', []):
        o.append(f"{'마법으로' if e.get('by') == 'magic' else '근접 물리로'} {_rn(e['race']) + ' ' if 'race' in e else ''}처치 시 " + '·'.join(f'{k.upper()} +{e[k]}' for k in ('hp', 'sp') if k in e))
    by = {}
    for e in f.get('killDrop', []): by.setdefault((e.get('race'), e['rate']), []).append(e['item'])
    for (r, n), it in by.items(): o.append(f"{_rn(r) + ' ' if r else ''}처치 시 {n:g}% 확률로 {'·'.join(it)} 획득")
    o += _grp(f.get('expRace', {}), lambda n, v: f'{_rn(n)} 처치 경험치 {_sg(v)}%')
    for k, v in f.get('grantSkill', {}).items(): o.append(f'{k} Lv.{v} 사용 가능')
    for c in f.get('cond', []): o.append(_when(c['if']) + ': ' + ', '.join(describe({k: v for k, v in c.items() if k != 'if'})))
    return o
