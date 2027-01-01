"""rAthena pre-re 호문쿨루스 자료 -> source/data/db-homunculus.json (설계: 볼트 데이터베이스/설계_펫·호문쿨루스_v0.1).

원문: source/reference/rathena-pre-re/homunculus_db.yml · exp_homun.yml · homunculus_skills.yml
숫자는 모두 원문에서 읽는다. 이 파일이 정하는 것은 게임 안 이름과 아이템 짝뿐이다.
사용: python -X utf8 tools/build_homunculus_db.py [--check]
"""
import json
import os
import sys

import yaml

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(BASE, "source", "reference", "rathena-pre-re")
OUT = os.path.join(BASE, "source", "data", "db-homunculus.json")

KINDS = {"Lif": ("리프", "🧚"), "Amistr": ("아미스트르", "🐑"), "Filir": ("필리르", "🐦"), "Vanilmirth": ("바닐미르", "🫧")}
ITEMS = {"Pet_Food": "펫 푸드", "Zargon": "자르곤", "Garlet": "가렛", "Scell": "셀", "Red_Slim_Potion": "레드 슬림 포션"}
RACES = {"Demihuman": "인간형", "Brute": "동물", "Formless": "무형"}
STATS = {"Hp": "hp", "Sp": "sp", "Str": "str", "Agi": "agi", "Vit": "vit", "Int": "int", "Dex": "dex", "Luk": "luk"}
SKILLS = {
    "HLIF_HEAL": "치유의 손길", "HLIF_AVOID": "긴급 회피", "HLIF_BRAIN": "뇌수술", "HLIF_CHANGE": "멘탈 체인지",
    "HAMI_CASTLE": "캐슬링", "HAMI_DEFENCE": "디펜스", "HAMI_SKIN": "아다만티움 스킨", "HAMI_BLOODLUST": "블러드 러스트",
    "HFLI_MOON": "문라이트", "HFLI_FLEET": "플리팅 무브", "HFLI_SPEED": "스피드", "HFLI_SBR44": "S.B.R.44",
    "HVAN_CAPRICE": "카프리스", "HVAN_CHAOTIC": "카오틱 베네딕션", "HVAN_INSTRUCT": "인스트럭트", "HVAN_EXPLOSION": "바이오 익스플로전",
}


def load(name):
    with open(os.path.join(REF, name), encoding="utf-8") as f:
        return yaml.safe_load(f)["Body"]


def per_level(value, top, field):
    """원문의 「레벨별 목록」 또는 한 값을 레벨 수만큼의 배열로."""
    if value is None:
        return None
    if not isinstance(value, list):
        return [value] * top
    table = {row["Level"]: row[field] for row in value}
    return [table[lv] for lv in range(1, top + 1)]


def build():
    exp = [row["Exp"] for row in sorted(load("exp_homun.yml"), key=lambda r: r["Level"])]
    raw = {s["Name"]: s for s in load("homunculus_skills.yml")}
    skills = {}
    for aegis, name in SKILLS.items():
        s = raw[aegis]
        top, req = s["MaxLevel"], s.get("Requires") or {}
        row = {"name": name, "max": top}
        for key, value in (
            ("sp", per_level(req.get("SpCost"), top, "Amount")),
            ("cool", per_level(s.get("AfterCastActDelay"), top, "Time")),
            ("dur", per_level(s.get("Duration1"), top, "Time")),
            ("hits", per_level(s.get("HitCount"), top, "Count")),
        ):
            if value is not None:
                row[key] = [abs(v) for v in value]
        if s.get("Range"):
            row["range"] = s["Range"]
        if s.get("SplashArea"):
            row["splash"] = s["SplashArea"]
        if req.get("ItemCost"):
            row["item"] = ITEMS[req["ItemCost"][0]["Item"]]
        skills[aegis] = row
    kinds = {}
    for k in load("homunculus_db.yml"):
        if k["Class"] not in KINDS:  # Lif2처럼 겉모습만 다른 같은 종류
            continue
        name, emoji = KINDS[k["Class"]]
        row = {"name": name, "emoji": emoji, "food": ITEMS[k.get("Food", "Pet_Food")], "race": RACES[k.get("Race", "Demihuman")],
               "hungryMs": k.get("HungryDelay", 60000), "aspdBase": k.get("AttackDelay", 700)}
        for out, field in (("base", "Base"), ("growMin", "GrowthMinimum"), ("growMax", "GrowthMaximum"),
                           ("evoMin", "EvolutionMinimum"), ("evoMax", "EvolutionMaximum")):
            row[out] = {STATS[s["Type"]]: s.get(field, 0) for s in k["Status"]}
        row["skills"] = [{"id": t["Skill"], "max": t["MaxLevel"],
                          **({"need": {r["Skill"]: r["Level"] for r in t["Required"]}} if t.get("Required") else {}),
                          **({"intimacy": t["RequiredIntimacy"]} if t.get("RequiredIntimacy") else {}),
                          **({"evolved": True} if t.get("RequireEvolution") else {})} for t in k["SkillTree"]]
        kinds[k["Class"].upper()] = row
    return {"exp": exp, "kinds": kinds, "skills": skills}


def main():
    text = json.dumps(build(), ensure_ascii=False, indent=1) + "\n"
    if "--check" in sys.argv:
        with open(OUT, encoding="utf-8") as f:
            if f.read() != text:
                sys.exit("db-homunculus.json이 원문과 다릅니다. tools/build_homunculus_db.py를 다시 실행하세요.")
        print("OK - db-homunculus.json = 원문")
        return
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print("저장", OUT)


if __name__ == "__main__":
    main()
