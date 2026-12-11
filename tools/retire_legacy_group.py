# -*- coding: utf-8 -*-
"""옛 압축 지도 묶음을 원작 맵으로 바꾼 뒤 묶음을 걷어낸다 (2026-12-11).

원작 맵 변환(build_prt_pilot.py)이 묶음의 층을 원작 맵으로 만들면, 옛 묶음은 여섯 곳에 남는다.
한 번에 같이 고친다:
  1. source/data/db-map-groups.json          묶음 줄 삭제
  2. source/data/db-map-restoration-ledger.json  장부 줄 삭제
  3. source/template.html COMPRESSED_MAP_GROUPS  항목 삭제
  4. source/template.html PILOT_LEGACY_MAP       옛 지명 -> 대표 원작 맵(옛 저장·옛 해금이 이어지게)
  5. tests/map-restoration-regression.js         묶음 수·분할 층 수
  6. 같은 시험의 장부 실패 확인 맵(걷어낸 묶음의 층이면 남은 묶음의 첫 층으로)
그 밖에 옛 지명을 쓰는 곳(입장 잠금 DUNGEON_LOCKS, NPC targetMap, 생성기 다리)은 고치지 않고 목록만 보인다 —
무엇으로 바꿀지는 지역마다 판단이 다르다.

사용: python tools/retire_legacy_group.py ra_sanctuary=ra_san01 ice_dungeon=ice_dun01 [--note "라헬 권역(2026-12-11)"] [--dry-run]
      인자 = 묶음 groupId=옛 지명이 이어질 원작 맵 id
"""
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GROUPS = os.path.join(ROOT, "source", "data", "db-map-groups.json")
LEDGER = os.path.join(ROOT, "source", "data", "db-map-restoration-ledger.json")
TEMPLATE = os.path.join(ROOT, "source", "template.html")
TEST = os.path.join(ROOT, "tests", "map-restoration-regression.js")
SCAN = [TEMPLATE, os.path.join(ROOT, "source", "data", "db-npcs.json"), os.path.join(ROOT, "tools", "build_prt_pilot.py")]


def read(fn):
    with open(fn, encoding="utf-8", newline="") as f:
        return f.read()


def write(fn, s, dry):
    if dry:
        return
    with open(fn + ".tmp", "w", encoding="utf-8", newline="") as f:
        f.write(s)
    os.replace(fn + ".tmp", fn)


def drop_lines(s, gids):
    """한 줄에 한 묶음인 JSON에서 groupId 줄을 지우고 남은 마지막 줄의 쉼표를 맞춘다."""
    lines = s.split("\n")
    kept = [l for l in lines if not any(f'"groupId":"{g}"' in l for g in gids)]
    if len(lines) - len(kept) != len(gids):
        raise SystemExit(f"묶음 줄 수가 안 맞음 {gids}")
    body = [i for i, l in enumerate(kept) if l.lstrip().startswith("{\"")]
    for i in body:
        kept[i] = kept[i].rstrip("\r").rstrip().rstrip(",") + ("," if i != body[-1] else "") + ("\r" if kept[i].endswith("\r") else "")
    out = "\n".join(kept)
    json.loads(out.lstrip("﻿"))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pairs", nargs="+", help="groupId=원작맵id")
    ap.add_argument("--note", default="", help="PILOT_LEGACY_MAP에 붙일 주석")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    target = dict(p.split("=", 1) for p in a.pairs)

    groups = json.loads(read(GROUPS).lstrip("﻿"))["groups"]
    by_id = {g["groupId"]: g for g in groups}
    missing = [g for g in target if g not in by_id]
    if missing:
        raise SystemExit(f"없는 묶음: {missing} (남은 묶음: {list(by_id)})")
    legacy = {by_id[g]["legacyKey"]: m for g, m in target.items()}
    retired_maps = {mid for g in target for mid, _ in by_id[g]["maps"]}
    left = [g for g in groups if g["groupId"] not in target]

    # 원작 맵이 실제로 생겼는지 — 변환 전에 걷어내면 옛 지명이 갈 곳이 없다
    pilot = json.loads(read(os.path.join(ROOT, "source", "data", "db-prt-pilot.json")).lstrip("﻿"))["maps"]
    absent = sorted(m for m in set(target.values()) | retired_maps if m not in pilot)
    if absent:
        raise SystemExit(f"원작 맵이 아직 없음(생성기부터): {absent}")

    write(GROUPS, drop_lines(read(GROUPS), target), a.dry_run)
    write(LEDGER, drop_lines(read(LEDGER), target), a.dry_run)

    t = read(TEMPLATE)
    m = re.search(r"const COMPRESSED_MAP_GROUPS = Object\.freeze\(\{\n(.*?)\n\}\);", t, re.S)
    pairs = re.findall(r'"([^"]+)":"([^"]+)"', m.group(1))
    rest = [(k, v) for k, v in pairs if v not in target]
    if len(pairs) - len(rest) != len(target):
        raise SystemExit("COMPRESSED_MAP_GROUPS 항목 수가 안 맞음")
    rows = [", ".join(f'"{k}":"{v}"' for k, v in rest[i:i + 2]) for i in range(0, len(rest), 2)]
    t = t[:m.start(1)] + ",\n".join("  " + r for r in rows) + t[m.end(1):]
    m = re.search(r"(const PILOT_LEGACY_MAP = Object\.freeze\(\{\n.*?)(\n\}\);)", t, re.S)
    add = (f"  // {a.note}\n" if a.note else "") + "  " + ", ".join(f'"{k}":"{v}"' for k, v in legacy.items())
    t = t[:m.end(1)] + ",\n" + add + t[m.start(2):]
    write(TEMPLATE, t, a.dry_run)

    s = read(TEST)
    floors = sum(len(g["maps"]) for g in left)
    s, n1 = re.subn(r"(assert\.strictEqual\(groups\.length, )\d+", rf"\g<1>{len(left)}", s)
    s, n2 = re.subn(r"(assert\.strictEqual\(restorationLedger\.groups\.length, )\d+", rf"\g<1>{len(left)}", s)
    s, n3 = re.subn(r"(assert\.strictEqual\(physicalMaps\.length, )\d+( \+ pilotCount, 'split-group floors \()\d+",
                    rf"\g<1>{floors}\g<2>{floors}", s)
    if (n1, n2, n3) != (1, 1, 1):
        raise SystemExit(f"시험 개수 줄을 못 찾음 {n1, n2, n3}")
    probe = re.search(r"getMap\('([a-z_0-9]+)'\)\.monsters\.push", s).group(1)
    if probe in retired_maps:
        if not left:
            raise SystemExit("남은 묶음이 없어 장부 실패 확인 맵을 고를 수 없음 — 시험을 손으로 고칠 것")
        new = left[0]["maps"][0][0]
        s = s.replace(f"'{probe}'", f"'{new}'").replace(f"spawn:{probe}'", f"spawn:{new}'")
        probe = new
    write(TEST, s, a.dry_run)

    print(("(시험 실행) " if a.dry_run else "") + f"걷어냄 {list(target)} -> 남은 묶음 {len(left)}·분할 층 {floors}, 장부 확인 맵 {probe}")
    for k, v in legacy.items():
        print(f"  옛 지명 {k} -> {v}")
    for fn in SCAN:
        src = read(fn)
        for k in legacy:
            for ln, line in enumerate(src.split("\n"), 1):
                if f'"{k}"' in line and not re.search(rf'"{re.escape(k)}":"{legacy[k]}"', line):
                    print(f"  확인 필요 {os.path.relpath(fn, ROOT)}:{ln} {line.strip()[:120]}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
