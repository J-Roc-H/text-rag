"""audit_monster_cards() 회귀 테스트 (2026-12-11 원작 맵 카드 연결 사고).

원작 수치로 맞출 때 딜리터 카드가 빠졌고, 괄호 뗀 이름 규칙이 픽키(알)에
픽키 카드를 잘못 이었다. 둘 다 build.py가 실패시키는지 고정한다.

실행: python tests/monster-card-link-audit-test.py
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import build  # noqa: E402


def check(label, condition):
    if not condition:
        raise SystemExit(f'FAIL - {label}')
    print(f'OK - {label}')


def load(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8-sig') as f:
        return json.load(f)


def main():
    items = {k: {} for k in ['픽키 카드', '지상 딜리터 카드', '플라즈마 카드', '앙드레 카드', '스프링 래빗 카드']}
    pilot = {'maps': {'x': {'spawns': [[1, 10], [2, 10], [3, 10], [4, 10], [5, 10], [6, 10]], 'mvp': None}}}
    mons = {
        '1': {'name': '픽키(알)', 'drops': {'픽키 카드': 0.01}},          # 다른 카드(Picky__Card)인데 이어 붙임
        '2': {'name': '딜리터(지상)', 'drops': {'용의 비늘': 1}},         # 카드 아이템이 있는데 빠짐
        '3': {'name': '플라즈마(불)', 'drops': {'플라즈마 카드': 0.01}},   # 원작 공유 카드 — 통과
        '4': {'name': '데니로', 'drops': {'앙드레 카드': 0.01}},           # 원작 예외 — 통과
        '5': {'name': '스프링 래빗', 'drops': {'스프링 래빗 카드': 0.01}},  # 띄어쓰기만 다름 — 통과
        '6': {'name': '아노펠레스', 'drops': {}},                          # 카드 아이템 없음 — 통과
    }
    errors = build.audit_monster_cards(pilot, mons, items)
    check('엉뚱한 카드 연결을 잡는다', any('픽키(알)' in e and '다른 카드' in e for e in errors))
    check('빠진 카드를 잡는다(띄어쓰기·괄호 순서 무시)', any('딜리터(지상)' in e and '드롭하지 않음' in e for e in errors))
    check('공유 카드·원작 예외·띄어쓰기 차이·카드 없는 몬스터는 통과', len(errors) == 2)

    real = build.audit_monster_cards(load('source/data/db-prt-pilot.json'), load('source/data/db-monsters.json'),
                                     load('source/data/db-items.json'))
    check('실제 원작 맵 데이터는 오류 0', real == [])

    # 카드 드롭률은 모두 0.04% (사용자 확정 2026-12-31, 원작 0.01%). 원작 자료를 다시 들여와 섞이면 여기서 잡는다.
    # 「낡은 카드첩」은 카드가 아니라 소모품이라 대상이 아니다.
    wrong = [(m['name'], k, v) for m in load('source/data/db-monsters.json').values()
             for k, v in (m.get('drops') or {}).items() if k.endswith('카드') and v != 0.04]
    check(f'카드 드롭률은 모두 0.04% {wrong[:5]}', wrong == [])
    items = load('source/data/db-items.json')
    stub = [(m['name'], k) for m in load('source/data/db-monsters.json').values() for k in (m.get('drops') or {})
            if k.endswith('카드') and (items.get(k) or {}).get('type') != '카드']
    check(f'빈 카드를 드롭하는 몬스터가 없다 {stub[:5]}', stub == [])


if __name__ == '__main__':
    main()
