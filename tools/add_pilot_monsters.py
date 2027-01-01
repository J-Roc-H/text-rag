# -*- coding: utf-8 -*-
"""원작 맵 시범에 필요한데 게임에 없던 원작 몬스터를 db-monsters.json에 추가한다 (2026-11-21).

대상과 한국어 이름의 근거: 게임 db-items에 이미 있는 카드 이름("코코 카드" 등).
수치: 볼트 「몬스터 정보.csv」(rAthena pre-re) 그대로, 게임 필드로 옮기는 규칙은 기존 몬스터에서 확인한 것:
  atk = (ATK최소+최대)//2 · softDef = VIT · hit = 레벨+DEX · flee = 레벨+AGI
드롭: 볼트 「몬스터 드롭 아이템.csv」. 영문 아이템 키 -> 게임 한국어 이름은 이미 게임에 있는 몬스터들의
  원작 드롭 줄과 게임 드롭을 같은 확률끼리 짝지어 얻은 대응표(+ 아이템의 _aegis)로만 옮긴다. 못 옮긴 드롭은 뺀다.
제니: 원작 자료에 없다 -> 같은 레벨 게임 몬스터 제니 범위의 중앙값(없으면 가장 가까운 레벨).
같은 이름이 이미 있으면 건드리지 않는다(멱등). 사용: python tools/add_pilot_monsters.py
"""
import csv
import re, json, os, statistics

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, "source", "data")
VDB = os.environ.get("TEXTRAG_VAULT_DB", r"D:\Vault_JROC\02_Dev\App\Text_Rag\데이터베이스")

# 원작 ID -> (게임 이름, 이모지). 이름 근거 = 게임 카드 아이템 이름
NEW = {
    "1104": ("코코", "🐿️"),          # 코코 카드
    "1128": ("호른", "🪲"),          # 호른 카드
    "1037": ("사이드 와인더", "🐍"),  # 사이드 와인더 카드
    "1048": ("도둑벌레 알", "🥚"),    # 도둑벌레 알 카드
    # 이즈루드·페이욘 확대 (2026-11-21)
    "1142": ("마린스피어", "🫧"),     # 마린스피어 카드
    "1065": ("스트라우프", "🐟"),     # 스트라우프 카드
    "1024": ("웜테일", "🐛"),         # 웜테일 카드
    "1277": ("천하대장군", "🪵"),     # 천하대장군 카드
    "1290": ("스켈레톤 제네럴", "💀"),  # 스켈레톤 제네럴 카드
    "1301": ("암무트", "🐊"),         # 암무트 카드
    # 알베르타·소그라트 사막 확대 (2026-11-24) — 게임에 카드 이름이 없음. 한국어 이름은 사용자 확인(2026-11-24),
    # 개미 알만 잠정(_krPending, PENDING)
    "1097": ("개미 알", "🥚"),
    "1071": ("파이어럿 스켈", "☠️"),
    "1315": ("어절터", "🥷"),
    "1308": ("팬저 고블린", "🛡️"),
    "1050": ("픽키(알)", "🐣"),
    "1322": ("스프링 래빗", "🐇"),
    # 게펜 권역 확대 (2026-12-11) — 코볼트(1133 바람)·앰버나이트는 카드 이름 근거.
    # 1134·1135 코볼트는 속성이 같은 게임 코볼트(모닝스타·도끼)로 연결(볼트 몬스터_이름매핑.csv).
    # 로터자이로는 로터자이로 카드 이름 근거(2026-12-31)
    "1133": ("코볼트", "🐺"),        # 코볼트 카드
    "1094": ("앰버나이트", "🐚"),     # 앰버나이트 카드
    "1392": ("로터자이로", "🚁"),
    # 글래스트 헤임 확대 (2026-12-11) — 세이지웜은 카드 이름 근거. 젤로투스·마저루스는 게임에 카드 이름이 없어
    # 잠정(_krPending). 앨리스(1275)는 게임 296·313이 같은 몬스터 둘이라 결속하지 않는다(P3 차단 유지)
    "1281": ("세이지웜", "🐛"),       # 세이지웜 카드
    "1200": ("지르타스", "💃"),
    "1202": ("펜다르크", "🧌"),
    "1310": ("마저루스", "🐂"),
    # 니플헤임 확대 (2026-12-11) — 루드 카드. 게임 166 룻더는 원작 Lude와 수치가 달라(Lv50 vs 36) 별개로 둔다
    "1509": ("루드", "🎃"),           # 루드 카드
    # 코모도 확대 (2026-12-11) — 갈라파고·해달은 카드 이름 근거, 래글러는 카드 이름이 없어 잠정(_krPending).
    # 네레이드(1255)는 처음에 결속을 미뤘다가 움발라 확대 때 ALIGN으로 맞춤(아래)
    "1391": ("갈라파고", "🐢"),       # 갈라파고 카드
    "1323": ("해달", "🦦"),           # 해달 카드
    "1254": ("래글러", "🐤"),
    "1317": ("퍼씰", "🦭"),
    # 움발라 확대 (2026-12-11) — 비틀 킹은 카드 이름이 없어 잠정(_krPending)
    "1494": ("투구벌레", "🪲"),
    # 유노 필드 확대 (2026-12-11)
    "1162": ("라플레시아", "🌺"),     # 라플레시아 카드
    # 아인브로크 필드 확대 (2026-12-11) — 아노펠레스는 카드 이름이 없어 잠정(_krPending)
    "1627": ("아노펠레스", "🦟"),
    # 생체연구소·타나토스 타워 확대 (2026-12-11) — 이름 근거는 카드 이름, 없으면 잠정
    "1652": ("이그니젬 세니아", "⚔️"),    # 이그니젬 세니아 카드
    "1655": ("이렌드에베시", "🔨"),        # 이렌드에베시 카드
    "1681": ("제미니-S58", "👯"),          # 제미니-S58 카드
    "1657": ("라우렐뷘더", "🔮"),       # 카드 없음 — 잠정
    # 플라즈마(플라즈마 카드) — 원작은 속성만 다른 다섯 형태(1693~1697). 노버스(적)·(황)처럼 원작 속성으로 구분
    "1693": ("플라즈마(유령)", "🟣"),
    "1694": ("플라즈마(불)", "🔴"),
    "1695": ("플라즈마(땅)", "🟤"),
    "1696": ("플라즈마(어둠)", "⚫"),
    "1697": ("플라즈마(물)", "🔵"),
    "1700": ("감시하는 자", "🛡️"),   # 카드 없음 — 잠정
    "1701": ("안식을주는자", "🏛️"),  # 카드 없음 — 잠정
    # 마그마 던전·휘겔/리히타르젠 필드 확대 (2026-12-11)
    "1687": ("그로브", "🌳"),              # 그로브 카드
    "1721": ("드래곤의알", "🥚"),          # 드래곤의알 카드
}
SHARED_CARDS = {"Plasma_Card", "Venatu_Card", "Dimik_Card"}  # 여러 원작 형태가 같은 카드를 드롭 — 괄호 뗀 이름의 카드로 잇는다
PENDING = {"1097", "1200", "1310", "1254", "1494", "1627", "1657", "1700", "1701"}
# 게임에 원작 이름으로 이미 있으나 수치가 원작과 다른 몬스터 -> 원작 수치로 맞춤.
# 440 고블린스팀라이더 = 원작 1280 Goblin Steamrider(STEAM_GOBLIN, 한국 원작명 고블린 스팀라이더 — 사용자 확인 2026-11-21).
# 다른 맵에서 쓰이지 않던 항목이라 수치 교체의 영향은 원작 맵 시범뿐이다.
# 61 제롬 · 149 페노메나 · 428 마야 퍼플 = 원작 1178 Zerom · 1216 Penomena · 1289 Maya Purple(게임 카드 이름과 같은 이름, 2026-11-24).
# 409 잭 · 421 오우거투스 · 127 오크 좀비 = 원작 1130 Jakk · 1204 Ogretooth · 1153 Orc Zombie(게임 카드 이름과 같은 이름,
# 원작 맵 밖에서 쓰이지 않음 — 오크 좀비의 옛 서식지 「오크 던전 1층」은 orcsdun01로 바뀐다, 2026-12-11).
# 191 우탄 파이터 · 192 우탄 슈터 · 391 네레이드 = 원작 1499 · 1498 · 1255(게임 카드 이름과 같은 이름, 2026-12-11).
# 이 셋은 원작에 없는 옛 배치(마그마 던전·생체연구소 1층)에 높은 수치로 쓰이고 있었다 — 원작 이름 몬스터는 원작 수치로 맞추고,
# 옛 배치는 그 권역을 변환할 때 원작 출현으로 바뀐다.
ALIGN = {"440": "1280", "61": "1178", "149": "1216", "428": "1289", "409": "1130", "421": "1204", "127": "1153",
         "191": "1499", "192": "1498", "391": "1255",
         # 432 홀덴 = 원작 1628 Holden(홀덴 카드, 어느 맵에도 쓰이지 않던 Lv72 항목, 2026-12-11)
         "432": "1628",
         # 생체연구소·타나토스 타워 (2026-12-11): 카드 이름·볼트 매핑 CSV 짝(329~333 ↔ 1635~1638)과 같은 이름
         "319": "1706", "330": "1639", "406": "1656", "465": "1682",
         # 마그마 던전 (2026-12-11): 블레이저, 딜리터 — 원작 드롭 카드로 구분(1384 Flying_Deleter_Card = 공중, 1385 Deleter_Card = 지상)
         "223": "1367", "224": "1385", "225": "1384",
         # 어비스 호수·오딘 신전 (2026-12-11): 어시더스는 원작 속성·카드로 구분(1713 Acidus_Card 성 = 골드, 1716 Acidus__Card 바람 = 블루),
         # 그린 페러스 = 1717(땅). 스케골트 두 색은 카드가 같아 색 근거가 없음 — 291(청)이 1755에 묶여 있어 남은 짝 292 -> 1754
         "297": "1716", "298": "1713", "477": "1717", "292": "1754"}
ELEMENT = {"무": "무속성", "무속성": "무속성", "물": "수속성", "불": "화속성", "땅": "지속성", "바람": "풍속성",
           "독": "독속성", "성": "성속성", "어둠": "암속성", "염": "염속성", "불사": "불사속성", "고스트": "유령속성", "유령": "유령속성"}


def rows(name, key):
    with open(os.path.join(VDB, name), encoding="utf-8-sig") as f:
        return {r[key]: r for r in csv.DictReader(f)}


def drop_list(r):
    out = []
    for i in range(1, 9):
        k, p = r.get(f"드롭{i}"), r.get(f"확률{i}")
        if k and p:
            out.append((k, float(p.rstrip("%"))))
    return out


def build_en2kr(mons, items, info, drops):
    """영문 아이템 키 -> 게임 한국어 이름. tools/build_gathering.py도 같은 대응표를 쓴다."""
    # 영문 아이템 키 -> 한국어: ① 아이템의 _aegis ② 지문이 맞는 기존 몬스터의 드롭을 확률로 짝짓기
    en2kr = {v["_aegis"]: k for k, v in items.items() if isinstance(v, dict) and v.get("_aegis")}
    fp = {}
    for mid, m in mons.items():
        fp.setdefault((m.get("lv"), m.get("hp"), m.get("exp"), m.get("jexp")), []).append(m)
    votes = {}
    for cid, r in info.items():
        hit = fp.get((int(r["레벨"]), int(r["HP"]), int(r["BaseEXP"]), int(r["JobEXP"])))
        if not hit or len(hit) != 1 or cid not in drops:
            continue
        g = hit[0].get("drops") or {}
        for en, p in drop_list(drops[cid]):
            same = [kr for kr, gp in g.items() if abs(gp - p) < 1e-9]
            if len(same) == 1:
                votes.setdefault(en, []).append(same[0])
    # 짝짓기는 모든 관측이 같은 이름을 가리킬 때만 채택(게임이 드롭을 바꾼 몬스터 때문에 엉뚱하게 짝지어지는 것 방지)
    for en, ks in votes.items():
        top, cnt = max(((k, ks.count(k)) for k in set(ks)), key=lambda x: x[1])
        if en not in en2kr and cnt >= 2 and cnt / len(ks) >= 0.8:  # 두 번 이상, 8할 이상 같은 이름일 때만
            en2kr[en] = top
    # 관측이 없어 짝짓지 못한 것 중 게임 아이템 이름이 원작 이름을 그대로 옮긴 것이 분명한 경우만 손으로 둔다
    for en, kr in {"Acorn": "도토리", "Tsurugi_": "츠루기", "Hood_": "후드", "Guisarme_": "귀삼", "Chrysalis": "번데기 껍질",
                    "Live_Coal": "불씨", "Inverse_Scale": "인버스 스케어", "Stone_Buckler": "스톤 버클러",
                    "Centimental_Flower": "꽃잎", "Centimental_Leaf": "풀잎", "Angelic_Chain": "천사의 머리띠", "Divine_Cross": "디바인 크로스", "Odin's_Blessing": "오딘의 축복"}.items():
        if kr in items:
            en2kr.setdefault(en, kr)
    return en2kr


def equipment_hints(items):
    """원작 장비 영문 키 -> 게임 아이템 후보 (2026-12-11).

    볼트 장비 번역표(영문 표시명 -> 한글)를 거쳐 띄어쓰기·밑줄을 무시하고 게임 아이템 이름과 맞춘다.
    번역표에 슬롯·의상 변형(_C·_M)과 틀린 줄(Skin_Of_Ventus -> 모로크_현신4)이 섞여 있어 자동으로 채택하지 않고
    missing 옆에 후보로만 보인다 — 맞으면 build_en2kr 직역 표에 옮긴다.
    """
    e2k = {}
    for fn, col in [("장비DB_무기_한글화작업_결과.csv", "이름(한)"), ("장비DB_방어구및악세_한글작업용_translated.csv", "한글이름")]:
        path = os.path.join(VDB, fn)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if r.get(col):
                    e2k.setdefault(r["이름(영)"].strip().lower(), set()).add(r[col].strip())
    flat = lambda x: re.sub(r"[\s()\[\]_]", "", x)
    by_flat = {}
    for k in items:
        if not re.search(r"_(C|M|\d+)$", k):  # 의상·변형 항목은 후보에서 뺀다
            by_flat.setdefault(flat(k), set()).add(k)

    def hint(en):
        out = set()
        for kr in e2k.get(en.replace("_", " ").strip().lower(), ()):
            out |= by_flat.get(flat(kr), set())
        return sorted(out)
    return hint


def main():
    mpath = os.path.join(DATA, "db-monsters.json")
    raw = open(mpath, "rb").read()
    mons = json.loads(raw.decode("utf-8-sig"))
    items = json.load(open(os.path.join(DATA, "db-items.json"), encoding="utf-8-sig"))
    info = rows("몬스터 정보.csv", "ID")
    drops = rows("몬스터 드롭 아이템.csv", "몬스터ID")

    en2kr = build_en2kr(mons, items, info, drops)
    hint = equipment_hints(items)
    show = lambda missing: str(missing) + "".join(f" 후보 {en}->{'/'.join(h)}" for en in dict.fromkeys(missing) if (h := hint(en)))

    def card_for(name, en, old_drops=None):
        # 카드: ① 「이름 카드」 ② 괄호 뗀 이름 — 원작 다섯 형태가 같은 Plasma_Card를 드롭하는 플라즈마만(SHARED_CARDS).
        #   픽키(알)의 Picky__Card는 픽키 카드와 다른 카드라 잇지 않는다 ③ ALIGN이면 원래 게임 항목이 드롭하던 카드 하나
        cands = [name + " 카드"]
        if en in SHARED_CARDS:
            cands.append(re.sub(r"\(.*?\)$", "", name).strip() + " 카드")
        for cand in cands:
            if cand in items:
                return cand
        # 띄어쓰기만 다른 카드 아이템(스프링 래빗 -> 스프링 래빗 카드) — build.py audit_monster_cards와 같은 기준
        flat = lambda x: re.sub(r"[\s()]", "", x)
        want = {flat(c) for c in cands}
        hits = [k for k in items if k.endswith("카드") and flat(k) in want]
        if len(hits) == 1:
            return hits[0]
        cards = [k for k in (old_drops or {}) if k.endswith("카드")]
        return cards[0] if len(cards) == 1 else None

    def make_entry(cid, name, emoji, old_drops=None):
        r = info[cid]
        lv = int(r["레벨"])
        n = lambda k: int(r[k])
        dl, missing = {}, []
        for en, p in drop_list(drops.get(cid, {})):
            kr = en2kr.get(en)
            if not kr and en.endswith("_Card"):
                kr = card_for(name, en, old_drops)
            if kr and kr in items:
                dl[kr] = p  # 원작 표에 같은 아이템이 두 번이면 뒤의 값(기존 몬스터들과 같은 방식)
            else:
                missing.append(en)
        near = min(abs(m["lv"] - lv) for m in mons.values() if m.get("zeny"))
        zs = [m["zeny"] for m in mons.values() if m.get("zeny") and abs(m["lv"] - lv) == near]
        zeny = [int(statistics.median(z[0] for z in zs)), int(statistics.median(z[1] for z in zs))]
        return {
            "name": name, "emoji": emoji, "lv": lv, "hp": n("HP"),
            "atk": (n("ATK(min)") + n("ATK(max)")) // 2, "def": n("DEF"), "mdef": n("MDEF"),
            "softDef": n("VIT"), "hit": lv + n("DEX"), "flee": lv + n("AGI"),
            "str": n("STR"), "agi": n("AGI"), "vit": n("VIT"), "int": n("INT"), "dex": n("DEX"), "luk": n("LUK"),
            "range": n("사거리"), "atkDelay": n("공격딜레이"), "exp": n("BaseEXP"), "jexp": n("JobEXP"),
            "size": r["크기"], "race": r["종족"], "element": ELEMENT[r["속성"]], "elementLv": n("속성레벨"),
            "zeny": zeny, "drops": dl,
        }, missing, len(drop_list(drops.get(cid, {})))

    nl = b"\r\n" if b"\r\n" in raw else b"\n"
    changed = False
    # ① 이미 있는 게임 몬스터를 원작 수치로 맞춘다(이름·이모지는 게임 것 유지). 줄 단위로만 바꾼다.
    for gid, cid in ALIGN.items():
        cur = mons[gid]
        entry, missing, total = make_entry(cid, cur["name"], cur["emoji"], cur.get("drops"))
        if cur.get("lv") == entry["lv"] and cur.get("hp") == entry["hp"]:
            continue
        head = b"  " + json.dumps(gid).encode() + b": "
        i = raw.index(nl + head) + len(nl)
        j = raw.index(nl, i)
        tail = b"," if raw[i:j].rstrip().endswith(b",") else b""
        raw = raw[:i] + head + json.dumps(entry, ensure_ascii=False, separators=(",", ":")).encode() + tail + raw[j:]
        mons[gid] = entry
        changed = True
        print(f"align {gid} {cur['name']} <- original {cid} drops {len(entry['drops'])}/{total} missing={show(missing)}")

    # ② 이미 추가된 NEW 항목에 카드 연결 규칙이 나중에 생긴 경우 빠진 카드만 덧붙인다(다른 값은 그대로)
    for cid, (name, emoji) in NEW.items():
        gids = [k for k, m in mons.items() if m.get("name") == name]
        card_en = [(en, p) for en, p in drop_list(drops.get(cid, {})) if en.endswith("_Card") and not en2kr.get(en)]
        if len(gids) != 1 or not card_en:
            continue
        gid, card = gids[0], card_for(name, card_en[0][0])
        if not card or card in (mons[gid].get("drops") or {}):
            continue
        mons[gid].setdefault("drops", {})[card] = card_en[0][1]
        head = b"  " + json.dumps(gid).encode() + b": "
        i = raw.index(nl + head) + len(nl)
        j = raw.index(nl, i)
        tail = b"," if raw[i:j].rstrip().endswith(b",") else b""
        raw = raw[:i] + head + json.dumps(mons[gid], ensure_ascii=False, separators=(",", ":")).encode() + tail + raw[j:]
        changed = True
        print(f"card {gid} {name} + {card}")

    names = {m["name"] for m in mons.values()}
    next_id = max(int(k) for k in mons) + 1
    added = []
    for cid, (name, emoji) in NEW.items():
        if name in names:
            continue
        mons[str(next_id)], missing, total = make_entry(cid, name, emoji)
        if cid in PENDING:
            mons[str(next_id)]["_krPending"] = True
        added.append((next_id, name, len(mons[str(next_id)]["drops"]), total, missing))
        next_id += 1

    if added:
        # 파일을 통째로 다시 쓰지 않는다(중복 키·CRLF 보존): 마지막 "}" 앞에 같은 한 줄 형식으로 덧붙인다
        nl = b"\r\n" if b"\r\n" in raw else b"\n"
        body = raw.rstrip()
        assert body.endswith(b"}")
        lines = b"".join(b"," + nl + b"  " + json.dumps(str(a[0])).encode() + b": "
                         + json.dumps(mons[str(a[0])], ensure_ascii=False, separators=(",", ":")).encode()
                         for a in added)
        raw = body[:-1].rstrip() + lines + nl + b"}" + nl
        changed = True
    if changed:
        tmp = mpath + ".tmp"
        open(tmp, "wb").write(raw)
        os.replace(tmp, mpath)
    for a in added:
        print(f"add {a[0]} {a[1]} drops {a[2]}/{a[3]} missing={show(a[4])}")
    if not added:
        print("nothing to add")


if __name__ == "__main__":
    main()
