"""원작(rAthena pre-re) 카드 Script -> TextRAG 카드 필드 변환.

convert(script) -> (fields, left)
  fields : source/item-effects.js 가 실제로 소비하는 필드만 담는다.
  left   : 아직 게임에 대응 기능이 없는 문장(사람이 읽을 한국어 이름). 카드의 `notWorking`이 된다.
convert(script, gear=True)는 장비용이다(tools/build_equip_effects.py). 무기 속성·상태 내성처럼 장비에만 연 규칙이 더 있다.
값은 원작 Script에서만 가져온다. 해석하지 못한 문장은 추측하지 않고 left로 보낸다.
"""
import ast, re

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
GEAR_SKILL = {'MO_TRIPLEATTACK': '육합권', 'MO_CHAINCOMBO': '연환전신장', 'MO_COMBOFINISH': '맹룡과강',
              'SA_FROSTWEAPON': '프로스트 웨폰', 'SA_LIGHTNINGLOADER': '라이트닝 로더', 'SA_SEISMICWEAPON': '사이즈믹 웨폰',
              'SA_FLAMELAUNCHER': '프레임 런쳐', 'KN_PIERCE': '피어스', 'HT_FLASHER': '플래셔', 'AC_CHARGEARROW': '차지 애로우',
              'BS_HAMMERFALL': '해머폴', 'RG_RAID': '기습', 'PR_TURNUNDEAD': '턴 언데드', 'PR_MAGNIFICAT': '마니피캇',
              'AL_ANGELUS': '안젤루스', 'SM_RECOVERY': 'HP 회복력 향상', 'MG_SRECOVERY': 'SP 회복력 향상', 'AC_OWL': '올빼미의 눈',
              'MC_OVERCHARGE': '오버챠지', 'WZ_ESTIMATION': '몬스터 정보', 'AL_RUWACH': '루아흐', 'MC_IDENTIFY': '아이템 감정',
              'MC_LOUD': '고성방가', 'DC_DONTFORGETME': '나를 잊지 말아요', 'DC_SCREAM': '비명지르기', 'SA_DELUGE': '델쥬르',
              'PR_ASPERSIO': '아스페르시오', 'BS_GREED': '탐욕', 'BS_WEAPONPERFECT': '웨폰 퍼펙션', 'PR_STRECOVERY': '리커버리',
              'NV_FIRSTAID': '응급치료', 'HW_MAGICPOWER': '마법력 증폭', 'RG_BACKSTAP': '백 스탭', 'AM_ACIDTERROR': '애시드 테러',
              'AM_DEMONSTRATION': '데몬스트레이션', 'MO_EXPLOSIONSPIRITS': '폭기', 'AS_SPLASHER': '베넘 스플래셔',
              'PR_MAGNUS': '마그누스 엑소르시스무스', 'MO_INVESTIGATE': '침투경', 'BS_ADRENALINE': '아드레날린 러쉬', 'MO_EXTREMITYFIST': '아수라 패황권',
              'CG_TAROTCARD': '타로카드 운명의 수레바퀴', 'ITM_TOMAHAWK': '토마호크 던지기', 'ST_FULLSTRIP': '풀 스트립', 'AS_KATAR': '카타르 수련',
              'AS_GRIMTOOTH': '그림투스', 'SA_DRAGONOLOGY': '드래고놀로지'}
# 장비 Script는 같은 이름을 대소문자 다르게 적은 곳이 있다(원작은 구분하지 않는다)
GEAR_ITEMS = {'1765': '오리데오콘 화살', '1753': '강철의 화살', '608': '이그드라실의 씨앗', '622': '무지개색 당근', '530': '막대사탕',
              '510': '파란허브', '605': '안티 페인멘트', '617': '오래된 보라색 상자', '579': '맛좋은 물고기', '12018': '폭죽', '501': '빨간포션',
              '502': '주홍포션', '503': '노란포션', '504': '하얀포션', '505': '파란포션', '547': '화이트 슬림 포션', '528': '괴물의 먹이',
              '12280': '성속성 스크롤', '12279': '불사속성 스크롤', '12354': '부쉬 드 노엘', '12130': '과자주머니', '6187': '백지 카드', '7618': '몬스터 크리스탈',
              '12065': '녹색의 샐러드', '12069': '고대어 요리', '12043': '봄버 스테이크', '6152': '빛나는 수정',
              '538': '잘 구운 쿠키', '905': '식물의 줄기', '7139': '코팅약'}
# 장비가 스스로 쓰는 스킬 가운데 배우는 스킬이 아닌 것(item-effects.js CARD_SPELLS)
GEAR_SPELL = {'NPC_CRITICALWOUND': '치명적인 상처', 'LK_JOINTBEAT': '조인트 비트', 'NPC_PULSESTRIKE': '펄스 스트라이크', 'GS_SPREADATTACK': '스프레드 어택',
              'NPC_VAMPIRE_GIFT': '뱀파이어 기프트', 'CG_ARROWVULCAN': '애로우 발칸', 'PA_PRESSURE': '프레셔', 'CH_SOULCOLLECT': '정신구 한꺼번에 모으기',
              'NPC_WIDEBLEEDING': '와이드 블리딩', 'NPC_DARKSTRIKE': '다크 스트라이크', 'NPC_MAGICMIRROR': '매직 미러', 'NPC_STONESKIN': '스톤 스킨',
              'NPC_ANTIMAGIC': '안티 매직', 'NPC_HELLJUDGEMENT': '헬 저지먼트', 'NPC_WIDECURSE': '와이드 커스',
              'NPC_DRAGONFEAR': '드래곤 피어'}
# 배운 레벨을 조건이나 계산식에 쓰는 스킬(베테랑 액스 · 베테랑 햄머)
LEARNED = {'BS_DAGGER': '단검 제작', 'BS_SWORD': '검 제작', 'BS_TWOHANDSWORD': '양손검 제작', 'BS_KNUCKLE': '너클 제작', 'BS_SPEAR': '창 제작',
           'BS_AXE': '도끼 제작', 'BS_MACE': '메이스 제작', 'AL_DP': '디바인 프로텍션', 'PR_MACEMASTERY': '메이스 수련'}
GEAR_SPELL_NO = {'NPC_CRITICALWOUND': '치명적인 상처의 회복량 감소(회복하는 몬스터가 없음)', 'NPC_PULSESTRIKE': '넉백'}   # 피해는 들어가지만 뺀 부분
HEAL_SKILL = {'AL_HEAL': '힐', 'PR_SANCTUARY': '생츄어리', 'AM_POTIONPITCHER': '포션 피쳐'}
GEAR_MOB = {'2047': '나가', '1188': '본건'}   # 원작 몬스터 번호 -> 게임 몬스터 이름
JOB_NOW = {'Job_Swordman': ['검사', '소드맨'], 'Job_Merchant': ['상인'], 'Job_Thief': ['도둑'], 'Job_Mage': ['마법사'], 'Job_Archer': ['궁수'],
           'Job_Acolyte': ['복사'], 'Job_Whitesmith': ['화이트스미스'], 'Job_Creator': ['크리에이터'], 'Job_Lord_Knight': ['로드나이트']}
NO_JOB = {'Job_Taekwon', 'Job_Ninja', 'Job_Gunslinger', 'Job_Soul_Linker'}   # 게임에 없는 직업
# PA_SACRIFICE는 게임의 「희생」(사망 1회 방지)과 이름만 같은 다른 스킬이라 잇지 않는다
SKILL_KO = {'NJ_HUUMA': '풍마수리검 던지기', 'KN_SPEARSTAB': '스피어 스탭', 'GS_TRACKING': '트래킹', 'NPC_WIDECONFUSE': '와이드 컨퓨즈', 'NPC_WIDESILENCE': '와이드 사일런스', 'PA_SACRIFICE': '세크리파이스', 'NPC_SLOWCAST': '슬로우 캐스트', 'NPC_WIDEBLEEDING': '와이드 블리딩',
            'WZ_FIREPILLAR': '파이어 필라', 'AL_HOLYLIGHT': '홀리 라이트', 'NPC_EARTHQUAKE': '어스퀘이크', 'LK_BERSERK': '버서크',
            'AL_PNEUMA': '뉴마', 'HP_ASSUMPTIO': '아숨프티오',
            'NPC_CRITICALWOUND': '치명적인 상처', 'NPC_ANTIMAGIC': '안티 매직', 'NPC_MAGICMIRROR': '매직 미러', 'NPC_STONESKIN': '스톤 스킨',
            'NPC_PULSESTRIKE': '펄스 스트라이크', 'NPC_DARKSTRIKE': '다크 스트라이크', 'NPC_HELLPOWER': '헬 파워', 'NPC_VAMPIRE_GIFT': '뱀파이어 기프트',
            'NPC_WIDESOULDRAIN': '와이드 소울 드레인', 'LK_JOINTBEAT': '조인트 비트', 'SN_SHARPSHOOTING': '샤프 슈팅', 'GS_SPREADATTACK': '스프레드 어택',
            'GS_GLITTERING': '플립 더 코인', 'ITM_TOMAHAWK': '토마호크 던지기', 'RG_GANGSTER': '갱스터 파라다이스', 'RG_GRAFFITI': '그래피티',
            'CR_FULLPROTECTION': '풀 케미컬 프로텍션', 'ST_FULLSTRIP': '풀 스트립', 'PA_SHIELDCHAIN': '쉴드 체인', 'PA_PRESSURE': '프레셔',
            'WS_CARTTERMINATION': '카트 터미네이션', 'CG_ARROWVULCAN': '애로우 발칸', 'CH_SOULCOLLECT': '정신구 한꺼번에 모으기',
            'TK_RUN': '달리기', 'TK_HIGHJUMP': '높이뛰기', 'TF_BACKSLIDING': '백 슬라이딩', 'ALL_WEWISH': '크리스마스 캐럴',
            'ASC_METEORASSAULT': '메테오 어썰트', 'WE_MALE': '부부 전용(남)', 'WE_FEMALE': '부부 전용(여)', 'WE_CALLPARTNER': '배우자 부르기'}
# 원작 아이템 번호 -> 게임 아이템 이름(실존 여부는 build_card_effects.py가 확인)
ITEMS = {'909': '젤로피', '7126': '라지 젤로피', '603': '오래된 파란 상자', '644': '선물상자', '715': '옐로우 젬스톤', '716': '레드 젬스톤',
         '717': '블루 젬스톤', '990': '레드 블러드', '991': '크리스탈 블루', '992': '윈드 오브 버듀어', '993': '그린 라이브',
         '756': '오리데오콘 원석', '757': '에르늄 원석', '517': '고기', '531': '사과 쥬스', '532': '바나나 쥬스', '534': '당근 쥬스', '529': '사탕',
         '507': '빨간허브', '508': '노란허브', '509': '하얀허브', '513': '바나나', '536': '아이스 크림', '12118': '레지스트 파이어포션',
         '12119': '레지스트 콜드포션', '12120': '레지스트 어스포션', '12121': '레지스트 썬더포션'}
# 게임에 아이템 자체가 없어 드롭을 연결할 수 없는 것(표시용 이름)
ITEM_KO = {'12027': '낄낄 웃는 상자', '12028': '벼락의 상자', '12029': '우울한 상자', '12030': '원한의 상자', '12031': '졸린 상자',
           '12032': '폭우의 상자', '12033': '햇빛의 상자', '12034': '헐떡이는 상자', '12043': '봄버 스테이크', '12048': '허브꿀차',
           '12053': '조개탕', '12058': '촉수 치즈 그라탕', '12063': '후르츠 믹스', '12068': '맛탕', '528': '괴물의 먹이', '530': '막대사탕', '12130': '쿠키 주머니',
           '544': '회', '551': '초밥', '12192': '호박 파이'}
# 카드에만 연 규칙(convert(card=True))이 쓰는 표
CARD_ITEMS = {'12027': '낄낄 웃는 상자', '12028': '벼락의 상자', '12029': '우울한 상자', '12030': '원한의 상자', '12031': '졸린 상자', '12032': '폭우의 상자',
              '12033': '햇빛의 상자', '12034': '헐떡이는 상자', '12043': '봄버 스테이크', '12048': '허브 꿀차', '12053': '조개탕', '12058': '촉수 치즈 그라탕',
              '12063': '후르츠 믹스', '12068': '맛탕', '544': '회', '551': '초밥', '12130': '과자주머니'}
CARD_MOB = {'1026': '무낙', '1073': '게', '1074': '조개', '1266': '에스터', '1899': '소드 가디언', '1900': '보우 가디언',
            '1196': '스켈 프리즈너', '1197': '좀비 프리즈너',
            '1285': None, '1286': None, '1287': None}   # None = 게임에 없는 몬스터(같은 이름의 짝을 확인하지 못함)
# 원작 item_group_db의 구성품(회복량 묶음은 구성품마다 풀어 적는다)
HEAL_GROUP = {'IG_Herb': ['507', '508', '509'], 'IG_Meat': ['517', '528'], 'IG_Fish': ['544', '551'], 'IG_Juice': ['531', '532', '534'], 'IG_Candy': ['529', '530']}
DROP_GROUP = {'IG_Recovery': '회복', 'IG_Food': '음식'}   # 구성품과 확률은 item-effects.js CARD_DROP_GROUPS
SKILL_ID = {'47': 'AC_SHOWER', '62': 'KN_BOWLINGBASH'}
CARD_SPELL = {'AL_TELEPORT': '텔레포트', 'AL_PNEUMA': '뉴마', 'HP_ASSUMPTIO': '아숨프티오', 'NPC_EARTHQUAKE': '어스퀘이크'}   # item-effects.js CARD_SPELLS
WEAPON_VIEW = {'W_STAFF': ['지팡이'], 'W_BOW': ['활'], 'W_1HSWORD': ['한손검'], 'W_2HSWORD': ['양손검']}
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
BOOL = {'bNoWalkDelay':'noWalkDelay', 'bNoCastCancel':'noCastCancel', 'bNoSizeFix': 'noSizePenalty', 'bNoGemStone': 'noGemstone', 'bUnbreakableWeapon': 'unbreakWeapon', 'bUnbreakableArmor': 'unbreakArmor',
        'bUnbreakableHelm': 'unbreakHelm', 'bUnbreakableShield': 'unbreakShield', 'bUnbreakableGarment': 'unbreakGarment', 'bUnbreakableShoes': 'unbreakShoes'}
UNBREAK_KO = {'unbreakWeapon': '무기가', 'unbreakArmor': '갑옷이', 'unbreakHelm': '투구가', 'unbreakShield': '방패가', 'unbreakGarment': '걸칠것이', 'unbreakShoes': '신발이'}
NOT_KO = {
 'bSpeedRate': '이동 속도 증가',
 'bBreakWeaponRate': '무기 파괴',
 'bBreakArmorRate': '방어구 파괴', 'bSPVanishRate': '적 SP 감소', 'bClassChange': '몬스터 변환', 'bComaClass': '즉사(코마)', 'bHealPower': '힐 효율 증가',
 'bGetZenyNum': '처치 시 제니 획득', 'bIgnoreMdefClassRate': 'MDEF 무시', 'bAddItemGroupHealRate': '음식 회복량 증가', 'bAddItemHealRate': '음식 회복량 증가',
 'bAddMonsterDropItemGroup': '처치 시 무작위 아이템 획득', 'bAddDamageClass': '특정 몬스터 추가 피해', 'bAddDefMonster': '특정 몬스터 피해 변화',
 'bAddSkillBlow': '넉백', 'bHPRegenRate': '주기적 HP 회복', 'bSPRegenRate': '주기적 SP 회복', 'bSPRegenRate': '주기적 SP 회복', 'bRestartFullRecover': '부활 시 완전 회복',
 'bSplashRange': '스플래시', 'bWeaponComaRace': '즉사(코마)', 'bPerfectHitRate': '필중', 'bNoKnockback': '넉백 없음', 'bAddEff2': '자신에게 상태이상',
 'bSpeedAddRate': '이동 속도 증가', 'bAddMonsterIdDropItem': '특정 몬스터 추가 획득',
}
CANON = {k.lower(): k for k in list(SIMPLE) + list(BOOL) + list(NOT_KO) + ['bAllStats', 'bCastrate', 'bAutoSpell', 'bAutoSpellWhenHit', 'bHitRate',
         'bHealPower2', 'bMaxHPrate', 'bMaxSPrate', 'bSubClass', 'bAddClass', 'bDelayRate']}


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
    if re.match(r'if\s*\(', s):   # else if가 이어지면 끝까지 한 덩어리로 넘긴다
        i = s.index('('); d = 0
        for j in range(i, len(s)):
            d += {'(': 1, ')': -1}.get(s[j], 0)
            if d == 0: break
        _, rest = _block(s[j + 1:])
        m = re.match(r'\s*else\b', rest)
        if m: _, rest = _block(rest[m.end():])
        return s[:len(s) - len(rest)], rest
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


def _gear_cond(c):
    """장비에만 연 조건. 게임에 없는 직업만 가리키면 'never'."""
    c = c.strip()
    m = re.fullmatch(r'(BaseLevel|JobLevel)\s*<\s*(\d+)', c)
    if m: return {'lvMax' if m[1] == 'BaseLevel' else 'jobLvMax': int(m[2]) - 1}
    m = re.fullmatch(r'getskilllv\("(\w+)"\)\s*(==|<|>)\s*(\d+)', c)
    if m:
        ko, n = GEAR_SKILL.get(m[1]) or SKILL.get(m[1]) or LEARNED.get(m[1]), int(m[3])
        if not ko: return 'never'
        return {'skillBelow': {ko: n}} if m[2] == '<' else {'skillMin': {ko: n + (m[2] == '>')}}
    m = re.fullmatch(r'gettime\(DT_MONTH\)\s*==\s*SEPTEMBER\s*&&\s*gettime\(DT_DAYOFMONTH\)>=(\d+)\s*&&\s*gettime\(DT_DAYOFMONTH\)<=(\d+)', c)
    if m: return {'date': ['09-%02d' % int(m[1]), '09-%02d' % int(m[2])]}
    c = re.sub(r'\|\|\s*\(BaseJob == Job_Taekwon && Class!=Job_Soul_Linker\)', '', c)
    parts = [x.strip() for x in c.split('||')]
    if len(parts) > 1 and all(x.startswith('readparam') for x in parts): return {'any': [_cond(x) for x in parts]}
    jobs = [re.fullmatch(r'(\w+)\s*==\s*(Job_\w+)', x) for x in parts]
    if not all(jobs): return None
    jobs = [(m[1].lower(), m[2]) for m in jobs if m[2] not in NO_JOB]
    if not jobs: return 'never'
    if all(k == 'baseclass' for k, _ in jobs): return {'jobLine': [JOB[j] for _, j in jobs]}
    if all(k == 'class' for k, _ in jobs): return {'jobNow': sum((JOB_NOW[j] for _, j in jobs), [])}
    if all(k == 'basejob' for k, _ in jobs): return {'job': [j for _, j in jobs]}
    return None


_OPS = {ast.Add: '+', ast.Sub: '-', ast.Mult: '*', ast.Div: '/', ast.Gt: '>'}


def _expr(x):
    """원작 계산식 -> 숫자 | 변수 이름 | [연산자, 왼쪽, 오른쪽]. 읽지 못하면 None. 나눗셈은 원작처럼 소수점을 버린다."""
    x = re.sub(r'getequiprefinerycnt\(EQI_HAND_R\)', 'weaponRefine', x.strip())
    x = re.sub(r'getrefine\(\)|getequiprefinerycnt\(EQI_(?:GARMENT|SHOES|ARMOR)\)', 'refine', x)
    x = re.sub(r'readparam\(b(\w+)\)', lambda m: m[1].lower(), x)
    x = re.sub(r'\bBaseLevel\b', 'lv', x); x = re.sub(r'\bJobLevel\b', 'jobLv', x)
    names = {'refine', 'weaponRefine', 'shieldRefine', 'garmentRefine', 'headRefine', 'lv', 'jobLv', 'str', 'agi', 'vit', 'int', 'dex', 'luk'}
    def go(n):
        if isinstance(n, ast.Constant) and isinstance(n.value, int): return n.value
        if isinstance(n, ast.Name) and n.id in names: return n.id
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub): return ['-', 0, go(n.operand)]
        if isinstance(n, ast.BinOp) and type(n.op) in _OPS: return [_OPS[type(n.op)], go(n.left), go(n.right)]
        if isinstance(n, ast.Call) and getattr(n.func, 'id', '') == 'getskilllv' and n.args[0].value in LEARNED: return ['skill', LEARNED[n.args[0].value]]
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == 'min' and len(n.args) == 2: return ['min', go(n.args[0]), go(n.args[1])]
        if isinstance(n, ast.Compare) and len(n.ops) == 1 and type(n.ops[0]) in _OPS: return ['>', go(n.left), go(n.comparators[0])]
        raise ValueError
    try: return go(ast.parse(x, mode='eval').body)
    except (SyntaxError, ValueError): return None


def _cond(c):
    c = c.strip()
    ops = {'<': ('refineMax', -1), '<=': ('refineMax', 0), '>': ('refineMin', 1), '>=': ('refineMin', 0)}
    m = re.fullmatch(r'getrefine\(\)\s*(<=|>=|<|>)\s*(\d+)', c)
    if m: return {ops[m[1]][0]: int(m[2]) + ops[m[1]][1]}
    m = re.fullmatch(r'readparam\(b(\w+)\)\s*(>=?)\s*(\d+)', c)
    if m: return {'baseMin': {m[1].lower(): int(m[3]) + (m[2] == '>')}}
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
    if 'jobLine' in w: return {'jobLineNot': w['jobLine']}
    if 'skillMin' in w: return {'skillBelow': w['skillMin']}
    if 'skillBelow' in w: return {'skillMin': w['skillBelow']}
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


def _spell_rate(e, x):
    """자동 시전 확률(1000분율). 제련도에 비례하면 perRefine(제련도 1당)을 함께 적는다."""
    m = re.fullmatch(r'\(?(?:(\d+)\+)?getrefine\(\)(?:\*(\d+))?\)?', x)
    if m: e['rate'] = int(m[1] or 0) / 1000; e['perRefine'] = int(m[2] or 1) / 1000
    else: e['rate'] = int(x) / 1000
    return e


def _refine_rate(x):
    """'2000+(getrefine()*200)' -> (2000, 200)"""
    if _num(x) is not None: return int(x), 0
    m = re.fullmatch(r'(\d+)\+\((?:getrefine\(\)\*(\d+)|(\d+)\*getrefine\(\))\)', x.replace(' ', ''))
    return (int(m[1]), int(m[2] or m[3])) if m else None


SELF_STATUS = {'Sleep', 'Curse', 'Blind', 'Silence', 'Poison', 'Bleeding'}   # 플레이어에게 걸었을 때 게임에서 실제로 작동하는 상태


def _gear(f, kind, b, a, no):
    """장비에만 연 규칙. 처리했으면 True."""
    strip = lambda x: re.sub(r'^(RC2?|Ele|Eff|Size|Class)_', '', x)
    n = _num(a[-1]) if a else None
    skill = lambda x: GEAR_SKILL.get(x) or SKILL.get(x)
    def calc(path, x):
        e = _expr(x)
        if e is None: return False
        assert path not in f.get('calc', {}), path
        f.setdefault('calc', {})[path] = e; return True
    if b == 'bAllStats' and n is None: return all([calc(k, a[0]) for k in ('str', 'agi', 'vit', 'int', 'dex', 'luk')])
    race = lambda x: strip(x)[:1].upper() + strip(x)[1:]
    if b == 'bAutoSpell' and a[0] == 'AL_INCAGI' and a[1] == 'getrefine()': f.setdefault('hitSpell', []).append({'skill': '민첩성 증가', 'lv': 1, 'rate': int(a[2]) / 1000, 'lvRefine': True})
    elif b == 'bAtkEle': f['element'] = ELE[strip(a[0])]
    elif b in ('bAutoSpell', 'bAutoSpellWhenHit') and a[0] in GEAR_SPELL:
        lv = _num(a[1]); e = _spell_rate({'skill': GEAR_SPELL[a[0]], 'lv': int(lv or 1)}, a[2])
        if lv is None:
            assert a[1] == 'getrefine()', a
            e['lvRefine'] = True   # 제련도가 곧 레벨
        if len(a) > 3 and 'BF_MAGIC' in a[3]: e['by'] = 'all' if 'BF_WEAPON' in a[3] else 'magic'
        f.setdefault('hitSpell' if b == 'bAutoSpell' else 'hurtSpell', []).append(e)
        if a[0] in GEAR_SPELL_NO: no(GEAR_SPELL_NO[a[0]])
    elif b == 'bPerfectHitRate': f['perfectHitPct'] = n
    elif b == 'bPerfectHitAddRate': f['perfectHitPct'] = f.get('perfectHitPct', 0) + n   # 원작은 bPerfectHitRate 위에 더한다
    elif b == 'bSubEle' and len(a) == 2 and n is None: return calc('elemReduce.' + ELE[strip(a[0])], a[1])
    elif b in ('bSkillHeal', 'bSkillHeal2') and a[0] in HEAL_SKILL: _add(f, 'skillHeal' if b == 'bSkillHeal' else 'skillHealRecv', HEAL_SKILL[a[0]], n)
    elif b == 'bAtkRate': pass   # 원작 pre-re는 지원하지 않는다(pc.cpp SP_ATK_RATE: "not supported in Pre-Renewal mode")
    elif b == 'bCastrate' and len(a) == 1 and n is None and a[0] != 'getrefine()*-1':   # 값은 감소 %(엔진이 100으로 나눈다)
        return calc('castReduction', (re.fullmatch(r'-([\w()]+/\d+)', a[0]) or [0, f'-({a[0]})'])[1])
    elif b == 'bDelayRate' and n is None: return calc('delayReduction', (re.fullmatch(r'-\((.+)\)', a[0]) or [0, f'-({a[0]})'])[1])   # 값은 감소 %
    elif b == 'bCastrate' and len(a) == 2 and a[0] == 'AL_HOLYLIGHT': no('홀리 라이트 캐스팅 시간 감소')
    elif b == 'bAddDefMonster' and a[0] == '2048': no('게임에 없는 몬스터에게 받는 피해 증가')
    elif b == 'bAddMonsterIdDropItem': f.setdefault('killDrop', []).append({'item': GEAR_ITEMS[a[0]], 'rate': n / 100, 'mob': GEAR_MOB[a[1]]})
    elif kind == 'bonus' and b in SIMPLE and n is None and not re.fullmatch(
            r'\(?readparam\(b\w+\)/\d+\)?|\(JobLevel/\d+\)|getrefine\(\)(?:\*-?\d+)?|-\(readparam\(bAgi\)\+BaseLevel\)', a[0]):
        return calc(SIMPLE[b], a[0])
    elif b in ('bAddRace', 'bSubRace') and len(a) == 2 and n is None and race(a[0]) in PLAYER_RACE: pass
    elif b in ('bAddRace', 'bSubRace') and len(a) == 2 and n is None and race(a[0]) in RACE:
        return calc(('raceAtk.' if b == 'bAddRace' else 'raceDmgReduce.') + RACE[race(a[0])], a[1])
    elif b == 'bSubSize' and n is None: return calc('sizeDmgReduce.' + SIZE[strip(a[0])], a[1])
    elif b == 'bSubSize' and a[0] in ('0', '1', '2'): _add(f, 'sizeDmgReduce', list(SIZE.values())[int(a[0])], n)
    elif b == 'bSkillAtk' and skill(a[0]) and n is None: return calc('skillDmg.' + skill(a[0]), a[1])
    elif b == 'bSkillAtk' and a[0] in GEAR_SKILL: _add(f, 'skillDmg', GEAR_SKILL[a[0]], n)
    elif b == 'bSubEle' and len(a) == 3 and strip(a[0]) == 'All' and a[2] == 'BF_WEAPON': f['physDmgReduce'] = _num(a[1])
    elif b in ('bAddEle', 'bSubEle') and len(a) == 2 and strip(a[0]).capitalize() in ELE:
        _add(f, 'elemAtk' if b == 'bAddEle' else 'elemReduce', ELE[strip(a[0]).capitalize()], n)
    elif b == 'bExpAddRace' and strip(a[0]) != race(a[0]): _add(f, 'expRace', RACE[race(a[0])], n)
    elif b == 'bExpAddClass' and strip(a[0]) == 'All': f['expPct'] = n
    elif b == 'bSubClass' and strip(a[0]) == 'All': f['dmgReduceAll'] = f.get('dmgReduceAll', 0) + n
    elif b in ('bAddRace2', 'bSubRace2') and strip(a[0]) == 'Ninja': no('닌자 무리(게임에 없는 몬스터)에게 주고받는 피해')
    elif b == 'bIgnoreDefRaceRate':
        if race(a[0]) not in PLAYER_RACE: _add(f, 'defIgnoreRacePct', RACE[race(a[0])], n)
    elif b == 'bIgnoreMdefClassRate' and n is None: return calc('mdefIgnorePct.' + {'Normal': '일반', 'Boss': '보스'}[strip(a[0])], a[1])
    elif b == 'bDefRate' and n is not None: f['defRatePct'] = n
    elif b == 'bDef2Rate' and n is not None:
        assert f.get('defRatePct') == n, '두 방어 비율이 다르다'
    elif b == 'bHitRate' and n is not None: f['hitPct'] = n
    elif b in ('bHPRegenRate', 'bSPRegenRate') and int(a[0]) * 10000 % int(a[1]) == 0:
        f['hpTick' if b[1] == 'H' else 'spTick'] = int(a[0]) * 10000 // int(a[1])
    elif b == 'bHealPower2' and n is not None: f['healRecvPct'] = n
    elif b == 'bAddItemHealRate': 
        if len(a) == 1: _add(f, 'itemHeal', '*', n)
        elif a[0] in GEAR_ITEMS: _add(f, 'itemHeal', GEAR_ITEMS[a[0]], n)
        else: return False
    elif b == 'bAddItemGroupHealRate' and a[0] == 'IG_Potion':   # 원작 묶음 POTION의 구성품
        for x in ('501', '502', '503', '504'): _add(f, 'itemHeal', GEAR_ITEMS[x], n)
    elif b == 'bSPDrainValueRace' and race(a[0]) in PLAYER_RACE: pass
    elif b == 'bSPDrainValueRace': f.setdefault('hitSp', []).append({'race': RACE[race(a[0])], 'sp': n})
    elif b == 'bComaRace':
        if race(a[0]) not in PLAYER_RACE: f.setdefault('comaRace', []).append({'race': RACE[race(a[0])], 'rate': n / 10000})
    elif b == 'bComaClass' and strip(a[0]) == 'Normal': f['coma'] = n / 10000
    elif b == 'bAddDamageClass' and a[0] in GEAR_MOB: _add(f, 'mobAtk', GEAR_MOB[a[0]], n)
    elif b == 'bAddDamageClass' and a[0] in ('1916', '1917'): no('사탄 모로크(게임에 없는 몬스터)에게 주는 피해 증가')
    elif b == 'bAddEff2' and strip(a[0]) in SELF_STATUS: f.setdefault('selfStatus', []).append({'se': STATUS[strip(a[0])], 'chance': n / 10000})
    elif b == 'bAddEff2': no('공격 시 자신에게 ' + STATUS_KO[strip(a[0])])
    elif b == 'bAddEff' and len(a) == 3 and 'ATF_SELF' in a[2] and strip(a[0]) in SELF_STATUS and strip(a[0]) in MOB_STATUS and _num(a[1]):
        e = strip(a[0]); se, turns = MOB_STATUS[e]; c = int(a[1]) / 10000
        if 'ATF_TARGET' in a[2]: f.setdefault('hitStatus', []).append({'se': se, 'chance': c, 'turns': turns})
        f.setdefault('selfStatus', []).append({'se': STATUS[e], 'chance': c})
    elif b == 'bAddMonsterDropItem' and a[0] in GEAR_ITEMS:
        e = {'item': GEAR_ITEMS[a[0]], 'rate': n / 100}
        if len(a) == 3: e['race'] = RACE[race(a[1])]
        f.setdefault('killDrop', []).append(e)
    elif b == 'bAutoSpellOnSkill' and a[0] == 'CH_PALMSTRIKE': no('맹호경파산 사용 시 침투경 자동 시전(맹호경파산이 게임에 없음)')
    elif b == 'bAutoSpellOnSkill' and skill(a[0]) and skill(a[1]) and a[2].startswith('max(getskilllv('):
        f.setdefault('skillSpell', []).append({'on': skill(a[0]), 'skill': skill(a[1]), 'lv': 1, 'known': True, 'rate': int(a[3]) / 1000})
    elif b == 'bAutoSpellWhenHit' and skill(a[0]) and _num(a[1]) and 'getrefine()' in a[2]:
        f.setdefault('hurtSpell', []).append(_spell_rate({'skill': skill(a[0]), 'lv': _num(a[1])}, a[2]))
    elif b in ('bAutoSpell', 'bAutoSpellWhenHit') and skill(a[0]) and _num(a[2]) and (a[0] in GEAR_SKILL or _num(a[1]) is None) \
            and (_num(a[1]) or re.fullmatch(r'getskilllv\("\w+"\)|max\((?:1,getskilllv\("\w+"\)|getskilllv\("\w+"\),1)\)', a[1])):
        e = {'skill': skill(a[0]), 'lv': _num(a[1]) or 1, 'rate': int(a[2]) / 1000}
        if _num(a[1]) is None: e['known'] = True
        if len(a) > 3 and 'BF_MAGIC' in a[3]: e['by'] = 'all' if 'BF_WEAPON' in a[3] else 'magic'
        f.setdefault('hitSpell' if b == 'bAutoSpell' else 'hurtSpell', []).append(e)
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
    elif b == 'bHealPower' and a[0].startswith('getskilllv'): return calc('healPower', a[0])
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


def _card_cond(c):
    parts = [re.fullmatch(r'getiteminfo\(getequipid\(EQI_HAND_R\), ITEMINFO_VIEW\) == (W_\w+)', x.strip()) for x in c.split('||')]
    return {'weapon': sum((WEAPON_VIEW[m[1]] for m in parts), [])} if all(parts) else None


def _card(f, b, a, no):
    """카드에만 연 규칙. 처리했으면 True."""
    strip = lambda x: re.sub(r'^(RC2?|Ele|Eff|Size|Class)_', '', x)
    names = {**GEAR_ITEMS, **ITEMS, **CARD_ITEMS}
    n = _num(a[-1]) if a else None
    if b in ('bAddDamageClass', 'bAddDefMonster') and a[0] in CARD_MOB:
        if CARD_MOB[a[0]]: _add(f, 'mobAtk' if b == 'bAddDamageClass' else 'mobDmgReduce', CARD_MOB[a[0]], n)
    elif b == 'bIgnoreMdefClassRate': _add(f, 'mdefIgnorePct', {'Normal': '일반', 'Boss': '보스'}[strip(a[0])], n)
    elif b == 'bAddItemGroupHealRate' and a[0] in HEAL_GROUP:
        for x in HEAL_GROUP[a[0]]: _add(f, 'itemHeal', names[x], n)
    elif b == 'bAddItemHealRate' and len(a) == 2 and a[0] in names: _add(f, 'itemHeal', names[a[0]], n)
    elif b == 'bAddMonsterDropItem' and a[0] in names:
        e = {'item': names[a[0]], 'rate': n / 100}
        if len(a) == 3: e['race'] = RACE[strip(a[1])]
        f.setdefault('killDrop', []).append(e)
    elif b == 'bAddMonsterDropItemGroup' and len(a) == 2 and n == 10000: f.setdefault('killGroup', []).append({'group': DROP_GROUP[a[0]]})
    elif b == 'bGetZenyNum': f.setdefault('killZeny', []).append({'max': int(a[0]), 'rate': n})
    elif b == 'bClassChange': f['classChange'] = n / 10000
    elif b == 'bIntravision': f['intravision'] = True
    elif b == 'bRestartFullRecover': f['fullRevive'] = True
    elif b == 'bSkillAtk' and (a[0] in SKILL_ID or a[0] == 'MG_FIREWALL'): _add(f, 'skillDmg', SKILL[SKILL_ID.get(a[0], a[0])], n)
    elif b == 'bCastrate' and a[0] == 'HW_MAGICPOWER': no('마법력 증폭 캐스팅 시간 감소(이 게임은 캐스팅 없이 바로 쓴다)')
    elif b == 'bCastrate' and len(a) == 2: _add(f, 'skillCast', SKILL.get(a[0]) or GEAR_SKILL[a[0]], n)
    elif b == 'bAutoSpellWhenHit' and a[0] in CARD_SPELL:
        e = {'skill': CARD_SPELL[a[0]], 'lv': int(a[1]), 'rate': int(a[2]) / 1000}
        if len(a) > 3 and 'BF_MAGIC' in a[3]: e['by'] = 'all'
        f.setdefault('hurtSpell', []).append(e)
    elif b == 'bAddEffWhenHit' and len(a) == 3 and 'ATF_SELF' in a[2]:
        e = strip(a[0]); se, turns = MOB_STATUS[e]
        if 'ATF_TARGET' in a[2]: f.setdefault('hurtStatus', []).append({'se': se, 'chance': int(a[1]) / 10000, 'turns': turns})
        f.setdefault('hurtSelf', []).append({'se': STATUS[e], 'chance': int(a[1]) / 10000})
    else: return False
    return True


def convert(script, items=None, gear=False, card=False):
    """gear=True: 장비 규칙까지, card=True: 카드에만 연 규칙까지(gear도 함께 켠다)."""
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
    if gear:
        script = re.sub(r'GetSkillLv\(', 'getskilllv(', script or '')
        # 크리슈나: 배웠으면 그 레벨, 아니면 1레벨 = max(습득 레벨, 1)
        script = re.sub(r'if \(getskilllv\("(\w+)"\)\)\s*\{\s*bonus3 bAutoSpell,"\1",getskilllv\("\1"\),(\d+);\s*\}\s*else\s*\{\s*bonus3 bAutoSpell,"\1",1,\2;\s*\}', r'bonus3 bAutoSpell,"\1",max(getskilllv("\1"),1),\2;', script)
        for m in re.finditer(r'(\.@\w+)\s*=\s*([^;]+);', script or ''): script = script.replace(m[0], '').replace(m[1], m[2].strip())
    for st in _split(script or ''):
        if st[0] == 'if':
            _, c, body, els = st
            if re.fullmatch(r'!isequipped\([\d,\s]+\)', c.strip()):   # 네 장 세트를 다 꽂으면 꺼지는 조건: 세트는 콤보 엔진 소관
                f2, l2 = convert(body, items, gear, card); f.update(f2); [no(x) for x in l2]; continue
            if gear and 'strcharinfo' in c: no('특정 지역에서만 받는 효과'); continue
            if gear and 'vip_status' in c: no('VIP 서버 전용 추가 효과'); continue
            w = (card and _card_cond(c)) or (_gear_cond(c) if gear else None)
            if w == 'never':
                no('게임에 없는 직업 전용 효과' if 'getskilllv' not in c else SKILL_KO[re.search(r'"(\w+)"', c)[1]] + ' 관련 효과')
                if els: f2, l2 = convert(els, items, gear); f.update(f2); [no(x) for x in l2]
                continue
            w = w or _cond(c)
            for ww, b in ((w, body), (_negate(w) if w and els else None, els)):
                if not b: continue
                if ww is None: no('조건부 효과'); continue
                f2, l2 = convert(b, items, gear, card); [no(x) for x in l2]
                if 'jobLineNot' in ww and set(f2) == {'cond'} and all({'jobLine', 'job'} & set(x['if']) for x in f2['cond']):
                    for x in f2['cond']: when(x['if'], {k: v for k, v in x.items() if k != 'if'})   # else if로 이어진 직업별 효과
                elif f2: when(ww, f2)
            continue
        s = st[1]
        if not s: continue
        if gear and re.match(r'sc_start SC_WINDWEAPON\b', s): f['weaponElement'] = '풍속성'; continue
        m = re.match(r'(bonus[2-5]?|skill|autobonus[23]?)\s+(.*)$', re.sub(r'^Skill\b', 'skill', s) if gear else s, re.S)
        if not m: no('특수 효과'); continue
        kind, a = m[1], _args(m[2])
        if gear and kind == 'autobonus' and len(a) == 3: a.append('BF_WEAPON')   # 붙이지 않으면 물리 공격
        if gear and kind.startswith('autobonus'):
            body = a[0].replace('\\"', '"').strip().strip('{}').strip(); f2, l2 = convert(body, items, True, card)
            rf = re.fullmatch(r'(\d+)\+\(getrefine\(\)\*(\d+)\)', a[1])   # 익시온의 날개: 제련도에 따라 오르는 확률
            e = {'rate': int(rf[1] if rf else a[1]) / 1000, **({'perRefine': int(rf[2]) / 1000} if rf else {}), 'turns': max(1, int(a[2]) // 1000), 'give': f2}
            sp = re.search(r'\bheal 0,(\d+);', a[4]) if len(a) > 4 else None
            if kind == 'autobonus3' and not body and sp: f.setdefault('skillGain', []).append({'on': SKILL[a[3]], 'rate': e['rate'], 'sp': int(sp[1])}); continue
            if not f2 or l2 or (kind == 'autobonus3' and a[3] not in SKILL and a[3] not in ('PR_SANCTUARY', 'AM_POTIONPITCHER')): no('일시 강화 발동'); continue
            if kind == 'autobonus2': e['hurt'] = True
            if card and 'BF_WEAPON|BF_MAGIC' in a[3]: e['by'] = 'all'
            elif kind == 'autobonus3': e['on'] = {'PR_SANCTUARY': '생츄어리', 'AM_POTIONPITCHER': '포션 피쳐'}.get(a[3]) or SKILL[a[3]]
            elif 'MAGIC' in a[3]: e['by'] = 'magic'
            f.setdefault('autoBuff', []).append(e); continue
        if kind.startswith('autobonus'):
            f2, l2 = convert(a[0].replace('\\"', '"').strip().strip('{}'), items, gear) if gear and kind == 'autobonus' else ({}, [1])
            if f2 and not l2 and 'WEAPON' in a[3]: f.setdefault('autoBuff', []).append({'rate': int(a[1]) / 1000, 'turns': int(a[2]) // 1000, 'give': f2})
            else: no('일시 강화 발동')
            continue
        if kind == 'skill':
            ko = (card and a[0] == 'LK_BERSERK' and '버서크') or SKILL.get(a[0]) or SKILL.get(a[0].strip('"')) or (gear and GEAR_SKILL.get(a[0]))
            if ko: _add(f, 'grantSkill', ko, int(a[1]))
            else: no((SKILL_KO.get(a[0], a[0])) + ' 스킬 사용')
            continue
        b, a = a[0], a[1:]
        if gear: b = CANON.get(b.lower(), b)
        if card and _card(f, b, a, no): continue
        # 제련도에 비례하는 카드(getrefine()-5 등)는 예전 표기(refineStat)를 그대로 쓴다
        if gear and not (card and a and re.fullmatch(r'getrefine\(\)(?:\*-?\d+)?[+-]\d+', a[0])) and _gear(f, kind, b, a, no): continue
        if gear and not card and _card(f, b, a, no): continue   # 카드에서 만든 규칙 가운데 장비 규칙이 다루지 않은 것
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
    if gear and not card:   # 장비의 atk·def는 기본 성능이라, 효과로 더하는 값은 이름을 나눈다
        for k in ('atk', 'def', 'matk'):
            if k in f: f['bonus' + k.capitalize()] = f.pop(k)
    f = {k: v for k, v in f.items() if v not in (0, {}, [], None)}
    return f, left


# ── 설명 문구 ──────────────────────────────────────────────
STAT_KO = {'str': 'STR', 'agi': 'AGI', 'vit': 'VIT', 'int': 'INT', 'dex': 'DEX', 'luk': 'LUK', 'atk': 'ATK', 'def': 'DEF',
           'mdef': 'MDEF', 'matk': 'MATK', 'hit': '명중률', 'flee': '회피율', 'perfectFlee': '완전회피', 'crit': '크리티컬', 'maxHp': 'Max HP',
           'maxSp': 'Max SP', 'aspd': '공격속도', 'rangedCrit': '화살 평타 크리티컬'}
PCT_KO = {'maxHpPct': 'Max HP', 'maxSpPct': 'Max SP', 'hpRegenPct': 'HP 자연 회복력', 'spRegenPct': 'SP 자연 회복력', 'matkPct': 'MATK',
          'spCostRatePct': '스킬 SP 소모', 'aspdRatePct': '공격속도', 'rangedAtkPct': '원거리 물리 공격 피해', 'critDmgPct': '크리티컬 피해',
          'physicalDamagePct': '물리 피해', 'bossAtk': '보스형 몬스터에게 주는 피해'}
MOB_KO = {se: STATUS_KO[k] for k, (se, _) in MOB_STATUS.items()}
IMM_KO = {v: STATUS_KO[k] for k, v in STATUS.items()}
JOB_KO = {'Job_Priest': '프리스트', 'Job_Novice': '노비스', 'Job_SuperNovice': '슈퍼노비스', 'Job_Rogue': '로그', 'Job_Sage': '세이지',
          'Job_Assassin': '어쌔신', 'Job_Dancer': '댄서', 'Job_Alchemist': '알케미스트'}


def _sg(n): return f'{n:+g}'
def _pc(x): return f'{round(x * 100, 2):g}%'


def _grp(d, fmt):
    by = {}
    if set(d) == set(ELE.values()) and len(set(d.values())) == 1: return [fmt('모든 속성', d['무속성'])]
    for k, v in d.items(): by.setdefault(v, []).append(k)
    return [fmt('·'.join(k), v) for v, k in by.items()]


def _rn(names): return '·'.join(n if n.endswith('형') else n + '형' for n in names.split('·'))


VAR_KO = {'shieldRefine': '방패 제련도', 'garmentRefine': '걸칠것 제련도', 'headRefine': '투구 제련도', 'refine': '제련도', 'weaponRefine': '무기 제련도', 'lv': '레벨', 'jobLv': 'Job 레벨'}


def _say(e, top=True):
    if isinstance(e, (int, str)): return VAR_KO.get(e) or (f'순수 {e.upper()}' if isinstance(e, str) else str(e))
    if e[0] == 'skill': return f'{e[1]} 레벨'
    op, a, b = e
    if op == '-' and a == 0: return '-' + _say(b, False)
    if op == '>': return f'{_say(a, False)} {b + 1} 이상이면'
    if op == '*' and isinstance(b, list) and b[0] == '>': return f'({_say(b)} {_say(a)})'
    else: t = f"{_say(a, not isinstance(a, list) or op in '+-' or a[0] in '*/')}{ {'*': '×', '/': '÷'}.get(op, op)}{_say(b, op == '+' and isinstance(b, list) and b[0] in '*/')}"
    return t if top else f'({t})'


def _calc_ko(k, e):
    k, _, sub = k.partition('.'); v = _say(e)
    if sub: return {'raceAtk': f'{_rn(sub)} 몬스터에게 주는 물리 피해 +({v})%', 'raceDmgReduce': f'{_rn(sub)}에게 받는 피해 -({v})%',
                    'sizeDmgReduce': f'{sub}에게 받는 피해 -({v})%', 'skillDmg': f'{sub} 피해 +({v})%', 'mdefIgnorePct': f'{sub} 몬스터의 마법 방어 ({v})% 무시'}[k]
    if k == 'castReduction': return f'변동 캐스팅 -({v})%'
    if k == 'healPower': return f'힐 회복량 +({v})%'
    if k == 'delayReduction': return f'스킬 후딜레이 -({v})%'
    if k == 'meleeReflectPct': return f'근접 물리 피해의 ({v})% 반사'
    if isinstance(e, list) and e[0] == '-' and e[1] == 0: return f'{STAT_KO[k]} {v}'
    return f'{STAT_KO[k]} +({v})' if k in STAT_KO else f'{PCT_KO[k]} +({v})%'


def _when(w):
    if 'weapon' in w: return '·'.join(dict.fromkeys(w['weapon'])) + ' 착용 시'
    if 'any' in w: return ' 또는 '.join(_when(x) for x in w['any'])
    if 'lvMax' in w: return f"레벨 {w['lvMax']} 이하"
    if 'jobLvMax' in w: return f"Job 레벨 {w['jobLvMax']} 이하"
    if 'skillMin' in w: return '·'.join(f'{k} Lv.{v} 이상 습득' for k, v in w['skillMin'].items())
    if 'skillBelow' in w: return '·'.join(f'{k} Lv.{v} 미만' for k, v in w['skillBelow'].items())
    if 'jobNow' in w: return '·'.join(x for x in w['jobNow'] if x != '소드맨') + ' 직업일 때'
    if 'date' in w: return f"매년 {int(w['date'][0][:2])}월 {int(w['date'][0][3:])}일~{int(w['date'][1][3:])}일"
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
    for k, t in (('bonusAtk', 'ATK'), ('bonusDef', 'DEF'), ('bonusMatk', 'MATK')):
        if k in f: o.append(f'{t} {_sg(f[k])}')
    for k, t in (('hitPct', '명중률'), ('defRatePct', '방어력(DEF·VIT 방어)'), ('expPct', '처치 경험치'), ('healRecvPct', '받는 힐 회복량')):
        if k in f: o.append(f'{t} {_sg(f[k])}%')
    calc = dict(f.get('calc', {}))
    if all(calc.get(k) == calc.get('str') is not None for k in ('str', 'agi', 'vit', 'int', 'dex', 'luk')):
        o.append(f"모든 능력치 +({_say(calc['str'])})"); [calc.pop(k) for k in ('str', 'agi', 'vit', 'int', 'dex', 'luk')]
    for k, e in calc.items(): o.append(_calc_ko(k, e))
    for k, t in PCT_KO.items():
        if k in f: o.append(f'{t} {_sg(f[k])}%')
    for k, v in f.get('refineStat', {}).items():
        o.append(f"제련도 1당 {'변동 캐스팅 ' + _sg(-v * 100) + '%' if k == 'castReduction' else '마법 반사 확률 +' + str(v) + '%' if k == 'magicReflectPct' else '힐 회복량 ' + _sg(v) + '%' if k == 'healPower' else '근접 물리 피해 반사 ' + _sg(v) + '%' if k == 'meleeReflectPct' else PCT_KO[k] + ' ' + _sg(v) + '%' if k in PCT_KO else STAT_KO[k] + ' ' + _sg(v)}")
    for k, v in f.get('statPer', {}).items():
        if v['from'] == ['agi', 'lv']: o.append(f'{STAT_KO[k]}이 순수 AGI와 레벨의 합만큼 감소'); continue
        o.append((f"Job 레벨 {v['per']}당" if v['from'] == 'jobLv' else f"순수 {v['from'].upper()} {v['per']}당") + f" {STAT_KO.get(k) or PCT_KO[k]} +1{'' if k in STAT_KO else '%'}")
    if 'castReduction' in f: o.append(f"변동 캐스팅 {_sg(-f['castReduction'] * 100)}%")
    if 'delayReduction' in f: o.append(f"스킬 후딜레이 {_sg(round(-f['delayReduction'] * 100, 2))}%")
    if f.get('noSizePenalty'): o.append('몬스터 크기에 상관없이 무기 피해 100%')
    if f.get('noGemstone'): o.append('스킬에 젬스톤을 쓰지 않음')
    o += [f'{v} 부서지지 않음' for k, v in UNBREAK_KO.items() if f.get(k)]
    if f.get('defIgnore'): o.append('모든 몬스터의 방어력 무시' if f['defIgnore'] is True else '일반 몬스터의 방어력 무시')
    if f.get('defIgnoreRace'): o.append(f"{_rn('·'.join(f['defIgnoreRace']))} 몬스터의 방어력 무시")
    if 'healPower' in f: o.append(f"힐 회복량 {_sg(f['healPower'])}%")
    for k, v in f.get('skillHeal', {}).items(): o.append(f'{k} 스킬 회복량 {_sg(v)}%')
    o += _grp(f.get('itemHeal', {}), lambda n, v: ('회복 아이템' if n == '*' else n) + f'의 HP 회복량 {_sg(v)}%')
    o += _grp(f.get('mobAtk', {}), lambda n, v: f'{n}에게 주는 물리 피해 {_sg(v)}%')
    o += _grp(f.get('defIgnoreRacePct', {}), lambda n, v: f'{_rn(n)} 몬스터의 방어력 {v}% 무시')
    o += _grp(f.get('mobDmgReduce', {}), lambda n, v: f'{n}에게 받는 물리 피해 {_sg(-v)}%')
    o += _grp(f.get('mdefIgnorePct', {}), lambda n, v: f'{n} 몬스터의 마법 방어 {v}% 무시')
    o += _grp(f.get('skillCast', {}), lambda n, v: f'{n} 캐스팅 {_sg(v)}%')
    if 'perfectHitPct' in f: o.append(f"일반 공격이 {f['perfectHitPct']}% 확률로 반드시 명중")
    if 'classChange' in f: o.append(f"물리 공격 시 {_pc(f['classChange'])} 확률로 보스가 아닌 몬스터를 다른 몬스터로 바꿈")
    if f.get('noCastCancel'): o.append('피격 시 시전 중단 방지')
    if f.get('noWalkDelay'): o.append('피격 경직 없음')
    if f.get('intravision'): o.append('숨은 몬스터의 위치를 봅니다. 은신 해제는 별도입니다.')
    if f.get('fullRevive'): o.append('쓰러졌다가 일어날 때 HP·SP 완전 회복')
    if 'physDmgReduce' in f: o.append(f"받는 물리 피해 {_sg(-f['physDmgReduce'])}%")
    if 'weaponElement' in f: o.append(f"무기를 {f['weaponElement']}으로 변경")
    if 'coma' in f: o.append(f"물리 공격 시 {_pc(f['coma'])} 확률로 일반 몬스터의 HP를 1로 만듦")
    for e in f.get('comaRace', []): o.append(f"{_rn(e['race'])} 몬스터를 물리 공격할 때 {_pc(e['rate'])} 확률로 HP를 1로 만듦(보스 제외)")
    for e in f.get('hitSp', []): o.append(f"{_rn(e['race'])} 몬스터를 물리 공격할 때마다 SP {_sg(e['sp'])}")
    for e in f.get('selfStatus', []): o.append(f"물리 공격 시 {_pc(e['chance'])} 확률로 자신에게 {IMM_KO[e['se']]}")
    for k, t in (('hpTick', 'HP'), ('spTick', 'SP')):
        if k in f: o.append(f'10초마다 {t} {_sg(f[k])}')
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
    for e in f.get('hurtSelf', []): o.append(f"물리 피격 시 {_pc(e['chance'])} 확률로 자신에게도 {IMM_KO[e['se']]}")
    for e in f.get('skillStatus', []):
        o.append(f"{e['on']} 명중 시 {_pc(e['chance'])} 확률로 적에게 {MOB_KO[e['se']]}" + (f"(제련도 1당 +{_pc(e['perRefine'])})" if 'perRefine' in e else ''))
    for e in f.get('skillSpell', []): o.append(f"{e['on']} {'사용' if e['on'] == '힐' else '명중'} 시 {_pc(e['rate'])} 확률로 {e['skill']} Lv.{e['lv']} 자동 시전" if not e.get('known') else f"{e['on']} 사용 시 {_pc(e['rate'])} 확률로 {e['skill']} 자동 시전(익힌 레벨, 없으면 Lv.1)")
    for e in f.get('skillGain', []): o.append(f"{e['on']} 사용 시 {_pc(e['rate'])} 확률로 SP +{e['sp']}")
    for e in f.get('autoBuff', []): o.append(f"{e['on'] + ' 사용' if 'on' in e else ({'magic': '마법 ', 'all': '물리·마법 '}.get(e.get('by'), '물리 ')) + ('피격' if e.get('hurt') else '공격')} 시 {_pc(e['rate'])}{'(제련도 1당 +' + _pc(e['perRefine']) + ')' if 'perRefine' in e else ''} 확률로 {e['turns']}초 동안 {', '.join(describe(e['give']))}")
    for k, t in (('hpDrain', 'HP'), ('spDrain', 'SP')):
        if k in f: o.append(f"일반 공격 시 {_pc(f[k]['rate'])} 확률로 피해량의 {_pc(f[k]['pct'])}를 {t}로 흡수")
    for k, t in (('hitSpell', '일반 공격 시'), ('hurtSpell', '피격 시')):
        for e in f.get(k, []):
            t2 = {'magic': '마법 ', 'all': '물리·마법 '}.get(e.get('by'), '물리 ' if k == 'hurtSpell' else '') + t
            top = f"(Lv.{e['masterLv']} 습득 시 Lv.{e['masterLv']})" if 'masterLv' in e else ''
            pr = _pc(e['rate']) if 'perRefine' not in e else f"({_pc(e['rate'])}+제련도 1당 {_pc(e['perRefine'])})" if e['rate'] else f"제련도 1당 {_pc(e['perRefine'])}"
            o.append(f"{t2} {pr} 확률로 {e['skill']} " + ('자동 시전(익힌 레벨, 없으면 Lv.1)' if e.get('known') else (f"Lv.(제련도){top} 자동 시전" if e.get('lvRefine') else f"Lv.{e['lv']}{top} 자동 시전")))
    for e in f.get('killGain', []):
        o.append(f"{'마법으로' if e.get('by') == 'magic' else '근접 물리로'} {_rn(e['race']) + ' ' if 'race' in e else ''}처치 시 " + '·'.join(f'{k.upper()} +{e[k]}' for k in ('hp', 'sp') if k in e))
    by = {}
    for e in f.get('killDrop', []): by.setdefault((_rn(e['race']) if 'race' in e else e.get('mob'), e['rate']), []).append(e['item'])
    for (r, n), it in by.items(): o.append(f"{r + ' ' if r else ''}처치 시 {n:g}% 확률로 {'·'.join(it)} 획득")
    for e in f.get('killGroup', []): o.append(f"처치 시 낮은 확률로 {e['group']} 아이템 하나 획득")
    for e in f.get('killZeny', []): o.append(f"처치 시 {e['rate']}% 확률로 1~{e['max']}제니 획득")
    o += _grp(f.get('expRace', {}), lambda n, v: f'{_rn(n)} 처치 경험치 {_sg(v)}%')
    for k, v in f.get('grantSkill', {}).items(): o.append(f'{k} Lv.{v} 사용 가능')
    for c in f.get('cond', []): o.append(_when(c['if']) + ': ' + ', '.join(describe({k: v for k, v in c.items() if k != 'if'})))
    return o
