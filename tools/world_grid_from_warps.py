"""원작 워프 좌표로 세계지도 칸을 제안한다 (개발용, 2026-12-11). 결과물은 화면에 출력만 하고 파일을 고치지 않는다.

권역을 원작 맵으로 바꿀 때마다 source/world-map.js의 WM_LAYOUT 칸을 손으로 계산하던 일을 줄인다.
  1) rAthena 워프(npc/**/warps)에서 고른 맵들 사이의 워프 출발 좌표·도착 좌표를 모은다.
  2) 맵마다 아는 점(나가는 워프 출발점 + 들어오는 워프 도착점)의 범위 가운데를 기준으로, 워프가 맵의 어느 쪽에 있는지
     (동서남북)를 정한다. A의 출발점과 B의 반대쪽 도착·출발점이 함께 투표한다(점이 한쪽에 몰린 맵의 오판을 줄임).
  3) WM_LAYOUT에 이미 있는 맵을 기준점으로, 한 칸 = 가로 95·세로 90(북쪽이 위)씩 이웃 칸을 퍼뜨린다.
  4) 새 맵의 칸 제안, 이미 있는 맵의 칸과 어긋나는 곳, 같은 칸 겹침, 방향 투표가 갈린 연결을 보고한다.

검산(2026-12-11, --ignore-layout): 게펜 필드 15/15·프론테라 필드 12/12가 손 배치와 같다. 마을이 사방으로 이어진 권역
(페이욘·소그라트)은 필드끼리 관계는 맞지만 마을 둘레 칸이 겹쳐 「같은 칸」 경고가 남는다 — 그런 권역은 경고를 보고 손으로 반 칸씩 띄운다.

마을 이름은 build_prt_pilot의 BRIDGE_RULES로 원작 맵 번호 <-> TextRag 이름을 오간다(예: geffen <-> 게펜).
사용: python tools/world_grid_from_warps.py --maps "^gef_fild\\d\\d$" [--ignore-layout] [--include-towns]
  --ignore-layout  : --maps에 맞는 맵의 기존 WM_LAYOUT 칸을 무시하고 새로 제안(기존 배치 검산용)
필요: gh CLI 로그인(공개 저장소 읽기)
"""
import argparse
import os
import re
import sys
from collections import defaultdict, deque

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_prt_pilot import BASE, BRIDGE_RULES, gh_text, gh_tree  # noqa: E402

STEP_X, STEP_Y = 95, 90
WARP = re.compile(r"^([a-z0-9_]+),(\d+),(\d+)(?:,\d+)?\t(?:warp2?)\t[^\t]+\t\d+,\d+,([a-z0-9_]+),(\d+),(\d+)")
LAYOUT_ROW = re.compile(r"'([^']+)':\[(\d+),(\d+)\]")
DIRS = {"E": (1, 0), "W": (-1, 0), "N": (0, -1), "S": (0, 1)}   # 화면 칸: 북쪽이 위(y 감소)


def read_layout():
    src = open(os.path.join(BASE, "source", "world-map.js"), encoding="utf-8").read()
    body = src[src.index("const WM_LAYOUT = {"):src.index("};", src.index("const WM_LAYOUT = {"))]
    return {k: (int(x), int(y)) for k, x, y in LAYOUT_ROW.findall(body)}


def town_name(map_id):
    """원작 맵 번호 -> TextRag 마을·옛 지역 이름(다리 규칙). 없으면 None."""
    for pat, legacy in BRIDGE_RULES:
        if re.match(pat, map_id):
            return legacy
    return None


def side(vec):
    dx, dy = vec   # dy: 원작 좌표(북쪽이 +)
    if abs(dx) >= abs(dy):
        return "E" if dx > 0 else "W"
    return "N" if dy > 0 else "S"


def main():
    sys.stdout.reconfigure(encoding="utf-8")  # Windows 콘솔(cp949)에서 경고 기호 출력 오류 방지
    ap = argparse.ArgumentParser()
    ap.add_argument("--maps", required=True, help="배치할 원작 맵 번호 정규식")
    ap.add_argument("--ignore-layout", action="store_true")
    a = ap.parse_args()
    want = re.compile(a.maps)

    layout = read_layout()
    # 기준점: WM_LAYOUT의 키가 원작 맵 번호면 그대로, 마을 이름이면 다리 규칙으로 원작 번호를 찾는다
    anchors = {}
    for key, xy in layout.items():
        if re.match(r"^[a-z0-9_]+$", key):
            if not (a.ignore_layout and want.match(key)):
                anchors[key] = xy

    edges = []          # (src, sx, sy, dst, dx, dy)
    for f in [p for p in gh_tree() if re.match(r"^npc/(pre-re/)?warps/.*\.txt$", p)]:
        for line in gh_text(f):
            m = WARP.match(line)
            if not m:
                continue
            s, sx, sy, d, dx, dy = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4), int(m.group(5)), int(m.group(6))
            if s != d and (want.match(s) or want.match(d)):
                edges.append((s, sx, sy, d, dx, dy))

    # 마을: 다리 규칙 이름이 WM_LAYOUT에 있으면 기준점으로. 한 이름에 원작 맵 여럿이 묶인 옛 지역(묘르닐 산맥 등)은
    # 칸 하나가 여러 맵을 대표해 방향이 틀어지므로 기준점에서 뺀다
    ends = {x for e in edges for x in (e[0], e[3]) if not want.match(x) and x not in anchors}
    by_name = defaultdict(set)
    for x in ends:
        if town_name(x):
            by_name[town_name(x)].add(x)
    for t, xs in by_name.items():
        if len(xs) == 1 and t in layout:
            anchors[next(iter(xs))] = layout[t]

    nodes = {x for e in edges for x in (e[0], e[3]) if want.match(x) or x in anchors}
    pts = defaultdict(list)       # 맵별 아는 점
    for s, sx, sy, d, dx, dy in edges:
        if s in nodes and d in nodes:
            pts[s].append((sx, sy))
            pts[d].append((dx, dy))

    def center(mid):
        xs, ys = [p[0] for p in pts[mid]], [p[1] for p in pts[mid]]
        return ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)

    votes = defaultdict(lambda: [0.0, 0.0])   # (A,B) 정렬쌍 -> A에서 본 B 방향 벡터 합(원작 좌표)
    seen = defaultdict(list)
    for s, sx, sy, d, dx, dy in edges:
        if s not in nodes or d not in nodes:
            continue
        cs, cd = center(s), center(d)
        v1 = (sx - cs[0], sy - cs[1])            # s의 출발점이 s 가운데에서 어느 쪽
        v2 = (cd[0] - dx, cd[1] - dy)            # d의 도착점 반대쪽 = s 쪽 (d에서 s를 보는 방향의 반대)
        for v in (v1, v2):
            n = (v[0] ** 2 + v[1] ** 2) ** 0.5 or 1
            key, sign = ((s, d), 1) if s < d else ((d, s), -1)
            votes[key][0] += sign * v[0] / n
            votes[key][1] += sign * v[1] / n
            seen[key].append(side((sign * v[0], sign * v[1])))

    dir_of = {}
    for (p, q), v in votes.items():
        dir_of[(p, q)] = side(v)
        opp = {"E": "W", "W": "E", "N": "S", "S": "N"}[side(v)]
        dir_of[(q, p)] = opp

    # 칸 정하기: 놓인 이웃이 가장 많은 맵부터, 이웃들이 제안하는 칸의 다수결로 놓는다(먼저 닿은 이웃 하나에 끌려가지 않게)
    cell = dict(anchors)
    nbrs = defaultdict(list)
    for (p, n), d in dir_of.items():
        nbrs[n].append((p, d))      # n은 p에서 d 방향

    def proposals_for(x):
        out = []
        for p, d in nbrs[x]:
            if p in cell:
                ux, uy = DIRS[d]
                out.append(((cell[p][0] + ux * STEP_X, cell[p][1] + uy * STEP_Y), p))
        return out

    pending = {x for x in nodes if x not in cell}
    while pending:
        ranked = sorted(pending, key=lambda x: (-len(proposals_for(x)), x))
        x = ranked[0]
        props = proposals_for(x)
        if not props:
            break
        tally = defaultdict(int)
        for xy, _ in props:
            tally[xy] += 1
        # 이미 찬 칸(마을·다른 맵)은 피한다 — 제안이 모두 찬 칸이면 다수결 칸을 그대로 쓰고 아래에서 겹침으로 보고
        taken = set(cell.values()) | {xy for k, xy in layout.items() if k not in nodes or not want.match(k) or not a.ignore_layout}
        free = [xy for xy in tally if xy not in taken] or list(tally)
        cell[x] = max(free, key=lambda xy: (tally[xy], -xy[1], -xy[0]))
        pending.discard(x)
    proposals = {x: proposals_for(x) for x in nodes}

    targets = sorted(x for x in nodes if want.match(x))
    print("# 제안 칸 (WM_LAYOUT 형식). 기준: " + ", ".join(sorted(k for k in anchors if not want.match(k))))
    for x in targets:
        mark = ""
        if x in layout and not a.ignore_layout:
            mark = "  # 기존 칸과 같음" if layout[x] == cell.get(x) else f"  # ⚠ 기존 칸 {list(layout[x])}"
        print(f"    '{x}':[{cell[x][0]},{cell[x][1]}]," + mark if x in cell else f"    # '{x}': 기준점과 이어지지 않아 칸을 정하지 못함")
    # 점검
    occupied = defaultdict(list)
    for k, xy in list(layout.items()) + [(x, cell[x]) for x in targets if x in cell]:
        occupied[xy].append(k)
    clash = {xy: ks for xy, ks in occupied.items() if len(set(ks)) > 1}
    for xy, ks in clash.items():
        print(f"# ⚠ 같은 칸 {list(xy)}: {', '.join(sorted(set(ks)))}")
    for x in targets:
        alt = {xy for xy, _ in proposals.get(x, [])}
        if len(alt) > 1:
            print(f"# ⚠ {x}: 이웃마다 다른 칸 제안 " + "; ".join(f"{src}->{list(xy)}" for xy, src in sorted(proposals[x])))
    for key, ss in sorted(seen.items()):
        if len(set(ss)) > 1:
            print(f"# 참고 {key[0]}->{key[1]} 방향 투표 갈림 {ss} -> {dir_of[key]}")


if __name__ == "__main__":
    main()
