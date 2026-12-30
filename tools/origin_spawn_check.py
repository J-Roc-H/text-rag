# -*- coding: utf-8 -*-
"""사라진 몬스터의 원작 출현처 확인 (2026-12-12) — tools/spawn_diff.js가 「사라진 몬스터」를 낼 때 부른다.

게임 몬스터 번호 -> 원작 번호(build_prt_pilot.py와 같은 결속: 볼트 「몬스터 정보.csv」 지문 + 「몬스터_이름매핑.csv」 확정 행)
-> rAthena npc/pre-re/mobs·npc/re/mobs 출현 파일 전체에서 그 번호가 나오는 맵을 찾아 한 줄씩 판정한다.
  원작 출현 있음   pre-re 출현 파일에 있음 — 아직 변환 안 한 권역이거나 생성기가 뺀 맵(EXCLUDE)일 수 있다
  리뉴얼 전용      re 출현 파일에만 있음 — 리뉴얼 이전 원작에는 자리가 없다
  출현 파일 없음   스크립트·이벤트 소환뿐이거나 출현이 없다
  원작 번호 미결속 결속 근거가 없어 찾지 못함(볼트 매핑표에서 판단)
파일은 고치지 않는다. 원문은 저장하지 않는다.

사용: python tools/origin_spawn_check.py --vault-db "<볼트>/02_Dev/App/Text_Rag/데이터베이스" 334 335 336
필요: gh CLI 로그인(공개 저장소 읽기)
"""
import argparse
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_prt_pilot import SPAWN, EXCLUDE, PILOT, gh_text, gh_tree, monster_index  # noqa: E402

MOBS = re.compile(r"^npc/(pre-re|re)/mobs/.*\.txt$")


def where_spawned(ro_ids):
    """원작 번호 -> {'pre-re': {맵: 마릿수}, 're': {...}}"""
    paths = [p for p in gh_tree() if MOBS.match(p)]
    with ThreadPoolExecutor(16) as ex:
        texts = list(ex.map(gh_text, paths))
    hit = {r: {"pre-re": {}, "re": {}} for r in ro_ids}
    for p, lines in zip(paths, texts):
        kind = MOBS.match(p).group(1)
        for line in lines:
            m = SPAWN.match(line)
            if m and m.group(4) in hit:
                d = hit[m.group(4)][kind]
                d[m.group(1)] = d.get(m.group(1), 0) + int(m.group(5))
    return hit


def fmt(d, n=4):
    items = sorted(d.items(), key=lambda kv: -kv[1])
    s = ", ".join(f"{k}x{c}" for k, c in items[:n])
    return s + (f" 외 {len(items) - n}곳" if len(items) > n else "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vault-db", default=os.environ.get("TEXTRAG_VAULT_DB"))
    ap.add_argument("ids", nargs="+", help="게임 몬스터 번호")
    a = ap.parse_args()
    if not a.vault_db:
        sys.exit("--vault-db 필요")
    ro_to_tr, monsters = monster_index(a.vault_db)
    tr_to_ro = {}
    for ro, tr in ro_to_tr.items():
        tr_to_ro.setdefault(tr, []).append(ro)
    hit = where_spawned({ro for i in a.ids for ro in tr_to_ro.get(i, [])})
    for i in a.ids:
        name = (monsters.get(i) or {}).get("name", "?")
        ros = sorted(tr_to_ro.get(i, []), key=int)
        if not ros:
            print(f"  {i} {name}: 원작 번호 미결속 — 볼트 몬스터_이름매핑.csv에서 판단")
            continue
        pre = {k: v for r in ros for k, v in hit[r]["pre-re"].items()}
        re_ = {k: v for r in ros for k, v in hit[r]["re"].items()}
        tag = "/".join(ros)
        if pre:
            skipped = [k for k in pre if k in EXCLUDE]
            todo = [k for k in pre if not PILOT.match(k) and k not in EXCLUDE]
            note = (f" — 생성기 제외 맵 {', '.join(skipped)}" if skipped else "") + \
                   (f" — 아직 변환 안 한 맵 {', '.join(sorted(todo)[:4])}" if todo else "")
            print(f"  {i} {name}(원작 {tag}): 원작 출현 있음 {fmt(pre)}{note}")
        elif re_:
            print(f"  {i} {name}(원작 {tag}): 리뉴얼 전용 {fmt(re_)}")
        else:
            print(f"  {i} {name}(원작 {tag}): 출현 파일 없음 — 스크립트·이벤트 소환뿐")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
