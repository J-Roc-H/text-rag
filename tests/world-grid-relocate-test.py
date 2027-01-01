"""world_grid_from_warps --relocate의 빈 자리 찾기(find_free_offset) 시험 — 네트워크 없이 순수 함수만."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from world_grid_from_warps import STEP_X, STEP_Y, find_free_offset  # noqa: E402

# 겹침 없으면 그대로
assert find_free_offset([(100, 100)], [(500, 500)]) == (0, 0)
# 한 칸이 막히면 가장 가까운 칸(같은 거리면 세로 이동보다 가로, 서쪽보다 동쪽)
assert find_free_offset([(500, 500)], [(500, 500)]) == (1, 0)
# 모양 유지: 가로 두 칸짜리 권역의 오른쪽이 막히면 둘 다 같이 옮긴다
cells = [(500, 500), (500 + STEP_X, 500)]
off = find_free_offset(cells, [(500 + STEP_X, 500)])
moved = [(x + off[0] * STEP_X, y + off[1] * STEP_Y) for x, y in cells]
assert all(abs(mx - (500 + STEP_X)) >= STEP_X * 0.75 or abs(my - 500) >= STEP_Y * 0.75 for mx, my in moved), moved
assert moved[1][0] - moved[0][0] == STEP_X and moved[1][1] == moved[0][1]
# 반 칸 어긋난 손 배치(마을 둘레)도 겹침으로 본다
assert find_free_offset([(500, 500)], [(540, 520)]) != (0, 0)
# 화면 밖으로는 옮기지 않는다(기본 경계는 0부터)
assert find_free_offset([(0, 0)], [(0, 0)]) == (1, 0)
# 오른쪽 끝이 막혀 있으면 화면 안쪽(서쪽)으로
assert find_free_offset([(500, 500)], [(500, 500)], bounds=(0, 0, 520, 1000)) == (-1, 0)
# 실제 세계지도 칸 범위를 읽는다(WM_LAYOUT_BOUNDS)
from world_grid_from_warps import read_bounds  # noqa: E402
bx0, by0, bx1, by1 = read_bounds()
assert bx0 < 0 < bx1 <= 1600 and by0 < 0 < by1, (bx0, by0, bx1, by1)
# 자리가 없으면 None
assert find_free_offset([(0, 0)], [(i * STEP_X, j * STEP_Y) for i in range(3) for j in range(3)], radius=2) is None
print("world-grid-relocate-test: PASS")
