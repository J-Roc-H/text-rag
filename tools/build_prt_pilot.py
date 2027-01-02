"""원작 맵 1:1 프론테라 시범 데이터 생성 (설계: 볼트 데이터베이스/설계_원작맵1대1_프론테라시범_v0.1).

rAthena 리뉴얼 이전 스폰(npc/pre-re/mobs)·워프(npc/**/warps) 파일을 GitHub에서 읽어
사실값(맵 번호·몬스터·마릿수·워프 목적지)만 source/data/db-prt-pilot.json으로 남긴다. 원문 파일은 저장하지 않는다.

몬스터 매칭은 추측하지 않는다: 원작 ID -> 볼트 「몬스터 정보.csv」(레벨·HP·경험치) 지문 -> db-monsters,
보조로 「몬스터_이름매핑.csv」 확정 행. 못 맞추면 unmapped로 남기고 출현에서 뺀다.

사용: python tools/build_prt_pilot.py --vault-db "<볼트>/02_Dev/App/Text_Rag/데이터베이스"
필요: gh CLI 로그인(공개 저장소 읽기)
"""
import argparse
import csv
import json
import os
import re
import urllib.request
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, "source", "data")
REPO = "rathena/rathena"
# 변환한 권역 (2026-11-21 프론테라 시범 → 이즈루드·페이욘 확대)
SPAWN_FILES = ["npc/pre-re/mobs/fields/prontera.txt", "npc/pre-re/mobs/dungeons/prt_sew.txt", "npc/pre-re/mobs/dungeons/prt_maze.txt",
               "npc/pre-re/mobs/dungeons/iz_dun.txt",
               "npc/pre-re/mobs/fields/payon.txt", "npc/pre-re/mobs/dungeons/pay_dun.txt",
               # 알베르타·소그라트 사막 확대 (2026-11-24)
               "npc/pre-re/mobs/dungeons/treasure.txt", "npc/pre-re/mobs/dungeons/tur_dun.txt",
               "npc/pre-re/mobs/fields/morocc.txt", "npc/pre-re/mobs/dungeons/anthell.txt",
               "npc/pre-re/mobs/dungeons/moc_pryd.txt", "npc/pre-re/mobs/dungeons/in_sphinx.txt",
               # 게펜 권역 확대 (2026-12-11)
               "npc/pre-re/mobs/fields/geffen.txt", "npc/pre-re/mobs/dungeons/gef_dun.txt", "npc/pre-re/mobs/dungeons/orcsdun.txt",
               # 묘르닐 권역 확대 (2026-12-11)
               "npc/pre-re/mobs/fields/mjolnir.txt", "npc/pre-re/mobs/dungeons/mjo_dun.txt",
               # 글래스트 헤임·알데바란 시계탑 확대 (2026-12-11)
               "npc/pre-re/mobs/dungeons/glastheim.txt", "npc/pre-re/mobs/dungeons/c_tower.txt", "npc/pre-re/mobs/dungeons/alde_dun.txt",
               # 아인베흐 광산·니플헤임 필드 확대 (2026-12-11) — 마을(einbech·niflheim)은 기존 TextRag 마을로 다리
               "npc/pre-re/mobs/dungeons/ein_dun.txt", "npc/pre-re/mobs/fields/niflheim.txt",
               # 코모도 권역 확대 (2026-12-11) — 마을(comodo)은 기존 TextRag 마을로 다리
               "npc/pre-re/mobs/fields/comodo.txt", "npc/pre-re/mobs/dungeons/beach_dun.txt",
               # 움발라 권역 확대 (2026-12-11) — 마을(umbala)은 기존 TextRag 마을로 다리, 이그드라실 줄기(yggdrasil01, 원작은 식물뿐)도 다리
               "npc/pre-re/mobs/fields/umbala.txt", "npc/pre-re/mobs/dungeons/um_dun.txt",
               # 유노 필드 확대 (2026-12-11) — 마을(yuno)·이웃 휘겔 필드·아인브로크 필드·마그마 던전은 기존 TextRag 지역으로 다리
               "npc/pre-re/mobs/fields/yuno.txt",
               # 아인브로크 필드 확대 (2026-12-11) — 마을(einbroch)·리히타르젠 필드는 기존 TextRag 지역으로 다리
               "npc/pre-re/mobs/fields/einbroch.txt",
               # 생체연구소·타나토스 타워 확대 (2026-12-11) — 리히타르젠·휘겔 필드는 기존 TextRag 지역으로 다리
               "npc/pre-re/mobs/dungeons/lhz_dun.txt", "npc/pre-re/mobs/dungeons/tha_t.txt",
               # 마그마 던전·휘겔 필드·리히타르젠 필드 확대 (2026-12-11) — 휘겔·리히타르젠 마을·라헬 필드는 기존 TextRag 지역으로 다리
               "npc/pre-re/mobs/dungeons/mag_dun.txt", "npc/pre-re/mobs/fields/hugel.txt",
               "npc/pre-re/mobs/fields/lighthalzen.txt",
               # 어비스 호수·오딘 신전 확대 (2026-12-11) — 옛 압축 묶음 둘을 원작 맵으로
               "npc/pre-re/mobs/dungeons/abyss.txt", "npc/pre-re/mobs/dungeons/odin.txt",
               # 라헬 권역 확대 (2026-12-11) — 라헬 마을·신전(ra_temple·ra_temin)·베인스 필드는 기존 TextRag 지역으로 다리
               "npc/pre-re/mobs/fields/rachel.txt", "npc/pre-re/mobs/dungeons/ice_dun.txt",
               "npc/pre-re/mobs/dungeons/ra_san.txt", "npc/pre-re/mobs/fields/veins.txt",
               "npc/pre-re/mobs/dungeons/thor_v.txt",
               # 게페니아 확대 (2026-12-12) — 마지막 옛 압축 묶음. 입구는 게펜 분수(the_sign_quest.txt)
               "npc/pre-re/mobs/dungeons/gefenia.txt",
               # 옛 지역 6곳 (2026-12-31) — 이름없는 섬 수도원·쿤룬·모스코비아·마누크. 차원 균열은 morocc.txt의 moc_fild21·22, 끝없는 탑은 TOWER_FILE
               "npc/pre-re/mobs/dungeons/abbey.txt", "npc/pre-re/mobs/fields/gonryun.txt", "npc/pre-re/mobs/dungeons/gon_dun.txt",
               "npc/pre-re/mobs/fields/moscovia.txt", "npc/pre-re/mobs/dungeons/mosk_dun.txt", "npc/pre-re/mobs/fields/manuk.txt",
               # 옛 지역 5곳 (2026-12-31) — 루티에·킬 하이르·아마쯔·용지성·스플렌디드. 포트말라야는 리뉴얼 지역이라 pre-re 자료가 없어 옛 배치를 둔다
               "npc/pre-re/mobs/fields/lutie.txt", "npc/pre-re/mobs/dungeons/xmas_dun.txt", "npc/pre-re/mobs/dungeons/kh_dun.txt",
               "npc/pre-re/mobs/fields/amatsu.txt", "npc/pre-re/mobs/dungeons/ama_dun.txt",
               "npc/pre-re/mobs/fields/louyang.txt", "npc/pre-re/mobs/dungeons/lou_dun.txt", "npc/pre-re/mobs/fields/splendide.txt",
               # 아유타야 (2026-12-31) — 게임에 없던 원작 지역. 마을은 만들지 않고 로컬라이징 투어로 다리
               "npc/pre-re/mobs/fields/ayothaya.txt", "npc/pre-re/mobs/dungeons/ayo_dun.txt",
               # 유페로스 (2026-12-31) — 유노 필드 07의 동굴(jupe_cave)을 지나 1·2층, 코어. 관문 퍼즐 방(jupe_gate·area·ele)은 만들지 않는다
               "npc/pre-re/mobs/dungeons/juperos.txt",
               # 길드 던전 두 곳과 난폭자의 상처 (2027-01-02) — 얻을 수 없던 장비의 원작 입수처. 공성전 · 길드 조건은 없다
               "npc/pre-re/mobs/dungeons/gld_dunSE.txt", "npc/pre-re/mobs/dungeons/nyd_dun.txt"]

# 끝없는 탑(2026-12-31): 출현 파일이 없고 인스턴스 스크립트가 층마다 부른다. 원작처럼 25층씩 한 맵(1@tower~4@tower)으로 모으고
# 층 보스(MVP)는 일반 출현에서 뺀다. 5·6층 맵(100층 이후 연출)은 만들지 않는다
TOWER_FILE = "npc/instances/EndlessTower.txt"
TOWER_MVP = {"1038", "1039", "1046", "1059", "1086", "1087", "1112", "1147", "1150", "1157", "1159", "1190", "1272", "1312", "1418", "1492", "1511", "1630", "1658", "1751", "1785", "1832", "1871"}
# 스크립트가 부르는 보스: 끝없는 탑 5층 황금도둑벌레, 차원 균열 1의 마왕 모로크(quests_morocc.txt 이벤트)
# 끝없는 탑 100층 나흐트지거, 니드호그의 둥지 2층 니드호그의 그림자도 스크립트가 부른다
SCRIPT_BOSS = {"1@tower": "1086", "moc_fild21": "1916", "4@tower": "1956", "2@nyd": "2022"}
# 니드호그의 둥지(2027-01-02): 인스턴스 스크립트가 처음 까는 무리만 읽는다(지킴이 소환과 한 마리씩 되살리는 줄은 뺀다)
NYD_FILE = "npc/instances/NydhoggsNest.txt"
NYD_BLOCKS = {"1@nyd": "ins_nyd1_spawn_mobs", "2@nyd": "ins_nyd2_spawn_mobs"}

PILOT = re.compile(r"^(prt_fild\d\d|prt_sewb\d|prt_maze0\d|iz_dun0\d|pay_fild\d\d|pay_dun0\d"
                   r"|treasure0\d|tur_dun0\d|moc_fild\d\d|anthell0\d|moc_pryd0\d|in_sphinx\d"
                   r"|gef_fild\d\d|gef_dun0\d|orcsdun0\d|mjolnir_\d\d|mjo_dun0\d"
                   r"|glast_01|gl_(?:cas0\d|church|chyard|dun0\d|in01|knt0\d|prison1?|sew0\d|step)|c_tower\d|alde_dun0\d|ein_dun0\d|nif_fild\d\d|cmd_fild\d\d|beach_dun\d?|um_fild\d\d|um_dun0\d|yuno_fild\d\d|ein_fild\d\d|lhz_dun0\d|tha_t\d\d|thana_step|mag_dun0\d|hu_fild\d\d|lhz_fild\d\d|abyss_0\d|odin_tem0\d|ra_fild\d\d|ice_dun0\d|ra_san0\d|ve_fild\d\d|thor_v0\d|gefenia0\d"
                   r"|nameless_n|abbey0\d|gon_fild01|gon_dun0\d|mosk_fild02|mosk_dun0\d|man_fild0\d|[1-4]@tower|arug_dun01|schg_dun01|nyd_dun01|[12]@nyd"
                   r"|xmas_fild01|xmas_dun0\d|kh_dun0\d|ama_fild01|ama_dun0\d|lou_fild01|lou_dun0\d|spl_fild0\d|ayo_fild0\d|ayo_dun0\d|juperos_0[12]|jupe_core)$")


def group_of(map_id):
    if map_id.startswith("prt_fild"):
        return "프론테라 필드", f"프론테라 필드 {map_id[-2:]}"
    if map_id.startswith("prt_sewb"):
        return "프론테라 지하수로", f"프론테라 지하수로 {map_id[-1]}층"
    if map_id.startswith("prt_maze"):
        return "미궁 숲", f"미궁 숲 {int(map_id[-2:])}"
    if map_id.startswith("iz_dun"):
        return "바이란 섬 해저동굴", f"해저동굴 {int(map_id[-2:]) + 1}층"
    if map_id.startswith("pay_fild"):
        return "페이욘 필드", f"페이욘 필드 {map_id[-2:]}"
    if map_id.startswith("pay_dun"):
        return "페이욘 동굴", f"페이욘 동굴 {int(map_id[-2:]) + 1}층"
    # 알베르타·소그라트 사막: 옛 TextRag 이름(침몰선·개미 지옥 n층·모로크 피라미드 n층·모로크 스핑크스)을 묶음으로,
    # 층 번호는 원작 맵 번호 그대로(기계식). 거북섬 1~4는 기존 분리 대기 표의 이름을 그대로 쓴다.
    if map_id.startswith("treasure"):
        return "침몰선", f"침몰선 {int(map_id[-2:])}층"
    if map_id.startswith("tur_dun"):
        names = {"tur_dun01": "거북섬 던전", "tur_dun02": "거북이 섬 던전", "tur_dun03": "양거촌", "tur_dun04": "구양궁"}
        return "거북섬", names.get(map_id, f"거북섬 {int(map_id[-2:])}")
    if map_id in ("moc_fild21", "moc_fild22"):
        return "차원 균열", f"차원 균열 {int(map_id[-2:]) - 20}"
    if map_id.startswith("moc_fild"):
        return "소그라트 사막 필드", f"소그라트 사막 {map_id[-2:]}"
    if map_id.startswith("anthell"):
        return "개미 지옥", f"개미 지옥 {int(map_id[-2:])}층"
    if map_id.startswith("moc_pryd"):
        return "모로크 피라미드", f"모로크 피라미드 {int(map_id[-2:])}층"
    if map_id.startswith("in_sphinx"):
        return "모로크 스핑크스", f"모로크 스핑크스 {map_id[-1]}층"
    # 게펜 권역: 옛 TextRag 이름(게펜 필드·게펜 지하 던전 n층·오크 던전 n층)을 묶음으로, 층 번호는 원작 맵 번호 기계식
    if map_id.startswith("gef_fild"):
        return "게펜 필드", f"게펜 필드 {map_id[-2:]}"
    if map_id.startswith("gef_dun"):
        return "게펜 지하 던전", f"게펜 지하 던전 {int(map_id[-2:]) + 1}층"
    if map_id.startswith("orcsdun"):
        return "오크 던전", f"오크 던전 {int(map_id[-2:])}층"
    # 묘르닐 권역: 옛 TextRag 이름(묘르닐 산맥·폐광 던전 n층)을 묶음으로, 번호는 원작 맵 번호 기계식
    if map_id.startswith("mjolnir_"):
        return "묘르닐 산맥 필드", f"묘르닐 산맥 {map_id[-2:]}"
    if map_id.startswith("mjo_dun"):
        return "폐광 던전", f"폐광 던전 {int(map_id[-2:])}층"
    # 글래스트 헤임: 한 묶음, 맵 이름은 한국 서비스 지명(성·수도원·묘지·지하 동굴·기사단·감옥·지하수로·계단 던전)
    gh = {"glast_01": "글래스트 헤임 입구", "gl_cas01": "글래스트 헤임 성 1층", "gl_cas02": "글래스트 헤임 성 2층",
          "gl_church": "글래스트 헤임 수도원", "gl_chyard": "글래스트 헤임 묘지", "gl_dun01": "글래스트 헤임 지하 동굴 1층",
          "gl_dun02": "글래스트 헤임 지하 동굴 2층", "gl_in01": "글래스트 헤임 성 내부", "gl_knt01": "글래스트 헤임 기사단 1층",
          "gl_knt02": "글래스트 헤임 기사단 2층", "gl_prison": "글래스트 헤임 감옥 1층", "gl_prison1": "글래스트 헤임 감옥 2층",
          "gl_step": "글래스트 헤임 계단 던전"}
    if map_id in gh:
        return "글래스트 헤임", gh[map_id]
    if map_id.startswith("gl_sew"):
        return "글래스트 헤임", f"글래스트 헤임 지하수로 {map_id[-1]}층"
    # 알데바란 시계탑: 지상 c_tower1~4, 지하 alde_dun01~04 (기존 분리 맵 이름 그대로)
    if map_id.startswith("c_tower"):
        return "알데바란 시계탑", f"시계탑 지상 {map_id[-1]}층"
    if map_id.startswith("alde_dun"):
        return "알데바란 시계탑", f"시계탑 지하 {int(map_id[-2:])}층"
    # 아인베흐 광산: 기존 분리 맵 이름(아인베흐 광산 n층), 니플헤임 필드: 번호는 원작 맵 번호 기계식
    if map_id.startswith("ein_dun"):
        return "아인베흐 광산", f"아인베흐 광산 {int(map_id[-2:])}층"
    if map_id.startswith("nif_fild"):
        return "니플헤임 필드", f"니플헤임 필드 {map_id[-2:]}"
    # 코모도: 옛 TextRag 이름(코모도 필드·코모도 동굴)을 묶음으로. 해변 동굴 셋은 층이 아니라 서로 다른 동굴이라
    # 원작 맵 번호(beach_dun=1, beach_dun2=2, beach_dun3=3)를 붙인다
    if map_id.startswith("cmd_fild"):
        return "코모도 필드", f"코모도 필드 {map_id[-2:]}"
    if map_id.startswith("beach_dun"):
        return "코모도 동굴", f"코모도 동굴 {map_id[-1] if map_id[-1].isdigit() else 1}"
    # 움발라: 필드는 옛 이름(움발라 필드)을 묶음으로, 던전은 1층 -> 2층 -> 이그드라실 줄기로 내려가는 층 구조라 n층
    if map_id.startswith("um_fild"):
        return "움발라 필드", f"움발라 필드 {map_id[-2:]}"
    if map_id.startswith("um_dun"):
        return "움발라 던전", f"움발라 던전 {int(map_id[-2:])}층"
    if map_id.startswith("yuno_fild"):
        return "유노 필드", f"유노 필드 {map_id[-2:]}"
    if map_id.startswith("ein_fild"):
        return "아인브로크 필드", f"아인브로크 필드 {map_id[-2:]}"
    if map_id.startswith("lhz_dun"):
        return "생체연구소", f"생체연구소 {int(map_id[-2:])}층"
    if map_id.startswith("tha_t"):
        return "타나토스 타워", f"타나토스 타워 {int(map_id[-2:])}층"
    if map_id == "thana_step":
        return "타나토스 타워", "타나토스 타워 계단"
    if map_id.startswith("mag_dun"):
        return "마그마 던전", f"마그마 던전 {int(map_id[-2:])}층"
    if map_id.startswith("hu_fild"):
        return "휘겔 필드", f"휘겔 필드 {map_id[-2:]}"
    if map_id.startswith("lhz_fild"):
        return "리히타르젠 필드", f"리히타르젠 필드 {map_id[-2:]}"
    if map_id.startswith("abyss_"):
        return "어비스 호수", f"어비스 호수 지하 동굴 {int(map_id[-2:])}층"
    if map_id.startswith("odin_tem"):
        # 옛 묶음의 층 이름(서쪽·남쪽·북쪽 지역)을 그대로
        return "오딘 신전", "오딘 신전 " + {"01": "서쪽", "02": "남쪽", "03": "북쪽"}[map_id[-2:]] + " 지역"
    if map_id.startswith("ra_fild"):
        return "라헬 필드", f"라헬 필드 {map_id[-2:]}"
    if map_id.startswith("ice_dun"):
        return "얼음 동굴", f"얼음 동굴 {int(map_id[-2:])}층"
    if map_id.startswith("ra_san"):
        # 옛 묶음의 층 이름(1층 북쪽 구역 …)을 그대로
        return "아루나펠츠 신전 성역", "아루나펠츠 신전 성역 " + {"01": "1층 북쪽", "02": "1층 서쪽", "03": "1층 동쪽",
                                                     "04": "1층 남쪽", "05": "2층 중앙"}[map_id[-2:]] + " 구역"
    if map_id.startswith("ve_fild"):
        return "베인스 필드", f"베인스 필드 {map_id[-2:]}"
    if map_id.startswith("thor_v"):
        return "토르 화산", f"토르 화산 {int(map_id[-2:])}층"
    if map_id.startswith("gefenia"):
        return "게페니아", f"게페니아 {int(map_id[-2:])}층"
    # 옛 지역 6곳(2026-12-31): 옛 이름을 묶음으로. 수도원 층은 옛 설명 「저주받은 수도원」에서
    if map_id == "nameless_n":
        return "이름없는 섬", "이름없는 섬"
    if map_id.startswith("abbey"):
        return "이름없는 섬", f"저주받은 수도원 {int(map_id[-2:])}층"
    if map_id == "gon_fild01":
        return "쿤룬 필드", "쿤룬 필드"
    if map_id.startswith("gon_dun"):
        return "쿤룬 던전", f"쿤룬 던전 {int(map_id[-2:])}층"
    if map_id == "mosk_fild02":
        return "모스코비아 필드", "모스코비아 필드"
    if map_id.startswith("mosk_dun"):
        return "모스코비아 던전", f"모스코비아 던전 {int(map_id[-2:])}층"
    if map_id.startswith("man_fild"):
        return "마누크 필드", f"마누크 필드 {map_id[-2:]}"
    # 옛 지역 5곳(2026-12-31)
    if map_id == "xmas_fild01":
        return "루티에 필드", "루티에 필드"
    if map_id.startswith("xmas_dun"):
        return "루티에 장난감 공장", f"장난감 공장 {int(map_id[-2:])}층"
    if map_id.startswith("kh_dun"):
        return "기계인형 던전(킬 하이르)", f"기계인형 던전 {int(map_id[-2:])}층"
    if map_id == "ama_fild01":
        return "아마쯔 필드", "아마쯔 필드"
    if map_id.startswith("ama_dun"):
        return "아마쯔 던전", f"아마쯔 던전 {int(map_id[-2:])}층"
    if map_id == "lou_fild01":
        return "용지성 필드", "용지성 필드"
    if map_id.startswith("lou_dun"):
        return "용지성 던전", f"용지성 던전 {int(map_id[-2:])}층"
    if map_id.startswith("spl_fild"):
        return "스플렌디드 필드", f"스플렌디드 필드 {map_id[-2:]}"
    if map_id.startswith("ayo_fild"):
        return "아유타야 필드", f"아유타야 필드 {map_id[-2:]}"
    if map_id.startswith("ayo_dun"):
        return "아유타야 던전", f"아유타야 던전 {int(map_id[-2:])}층"
    if map_id == "jupe_core":
        return "유페로스", "유페로스 코어"
    if map_id.startswith("juperos"):
        return "유페로스", f"유페로스 {int(map_id[-2:])}층"
    if map_id == "arug_dun01":
        return "아루나펠츠 길드 던전", "아루나펠츠 길드 던전"
    if map_id == "schg_dun01":
        return "슈발츠발드 길드 던전", "슈발츠발드 길드 던전"
    if map_id == "nyd_dun01":
        return "니드호그의 둥지", "난폭자의 상처 1층"
    if map_id.endswith("@nyd"):
        return "니드호그의 둥지", f"니드호그의 둥지 {map_id[0]}층"
    if map_id.endswith("@tower"):
        n = int(map_id[0])
        return "끝없는 탑", f"끝없는 탑 {n * 25 - 24}~{n * 25}층"
    raise ValueError(map_id)


# 시범 밖 원작 맵 -> 아직 변환 안 된 기존 TextRag 지역 (임시 다리 — 그 권역이 변환되면 지운다).
# 대응이 없는 원작 맵(prt_monk·prt_gld 등 TextRag에 없는 곳)은 다리를 놓지 않는다.
BRIDGE_RULES = [
    (r"^prontera$", "프론테라"),
    (r"^izlude$", "이즈루드"),
    (r"^izlu2dun$", "이즈루드"),      # 바이란 섬(몬스터 없는 통로 섬) — 해저동굴 입구를 이즈루드에 바로 잇는다
    (r"^payon$", "페이욘"),
    (r"^pay_arche$", "페이욘"),       # 궁수 마을(TextRag에 없음) — 페이욘 동굴 입구를 페이욘에 바로 잇는다
    (r"^alberta$", "알베르타"),
    (r"^geffen$", "게펜"),
    (r"^gef_tower$", "게펜"),         # 게펜 탑(마을 안 건물) — 게펜 지하 던전 입구를 게펜에 바로 잇는다
    (r"^aldebaran$", "알데바란"),
    (r"^morocc$", "모로크"),
    (r"^moc_ruins$", "모로크"),       # 모로크 폐허(몬스터 없음, 마을 바로 옆) — 피라미드 입구
    (r"^moc_fild19$", "모로크"),      # 몬스터 없는 마을 앞 사막 — 스핑크스 입구
    (r"^alb2trea$", "알베르타"),      # 몬스터 없는 통로 — 침몰선 입구
    (r"^comodo$", "코모도"),
    (r"^umbala$", "움발라"),
    (r"^yuno$", "유노"),
    (r"^hugel$", "휘겔"),
    (r"^rachel$", "라헬"),
    (r"^ra_tem(?:ple|in)$", "라헬"),   # 라헬 신전(마을 안 건물, 몬스터 없음) — 성역 입구는 신전 안 스크립트라 라헬에 바로 잇는다
    (r"^veins$", "베인스"),
    (r"^einbroch$", "아인브로크"),
    (r"^lighthalzen$", "리히타르젠"),
    (r"^einbech$", "아인브로크"),      # 아인베흐(광산 마을, TextRag에 없음) — 광산 입구를 아인브로크에 바로 잇는다
    (r"^niflheim$", "니플헤임"),       # 마을은 TextRag 마을(안전 지역)로 둔다 — 원작 마을 안 출현(큐브·룻더 등)은 필드에도 있다
    (r"^yggdrasil01$", "이그드라실 줄기"),
    # 쿤룬·모스코비아 마을(TextRag에 없음, 원작은 알베르타에서 배) — 기존 항구 「로컬라이징 투어」로 잇는다
    (r"^gonryun$", "로컬라이징 투어"),
    (r"^moscovia$", "로컬라이징 투어"),
    (r"^(?:amatsu|louyang|ayothaya)$", "로컬라이징 투어"),
    (r"^xmas$", "루티에"),
    (r"^mid_camp$", "이세계 캠프(아쉬바쿰)"),
]
# 몬스터 없는 통로 맵(다리 대상도 아님): 양쪽 이웃을 바로 잇는다. 피라미드 지하 연결 통로(1층 <-> 5층)
# 오크 마을 집 안(in_orcs01, 게펜 필드 10의 오크 던전 입구 건물)도 몬스터 없는 통로라 접는다
# 로그 길드 건물(in_rogue, 코모도 필드 07 안, 몬스터 없음)은 필드 07하고만 이어져 접으면 연결이 남지 않는다
# 움발라 나무 안 건물(um_in, 몬스터 없음)은 마을 <-> 던전 1층 통로라 접는다
# 레켄버 건물(lhz_in01, 몬스터 없음)은 리히타르젠 <-> 생체연구소 1층 통로라 접는다
# 타나토스 타워 계단(thana_step, 몬스터 없음)은 상층부 방 07~12를 잇는 통로라 접는다
# 타나토스 타워 연출 맵(tha_scene01, 몬스터 없음)은 휘겔 필드 01 <-> 타워 1층 통로라 접는다
PASSTHROUGH = {"moc_prydb1", "in_orcs01", "in_rogue", "um_in", "lhz_in01", "thana_step", "tha_scene01",
               "nameless_i", "nameless_in", "mosk_fild01",
               "jupe_cave", "ama_in01"}  # 이름없는 섬의 낮·건물 안, 모스코비아 고래섬 앞(몬스터 없음)
# 같은 곳의 다른 판본 맵: 원정대가 들어온 뒤의 차원 균열(moc_fild22b)은 차원 균열 2로 본다
SAME_MAP = {"moc_fild22b": "moc_fild22"}
# 변환하지 않는 원작 맵
# 게펜 지하 던전 4층(gef_dun03)은 원작 자료에 「Geffenia (Event Map)」로 표시된 이벤트 맵
# 생체연구소 큐브(lhz_cube, 퀘스트 퍼즐 방)·타나토스 타워 13층(thana_boss, 스크립트 소환 보스 방)은 출현 파일에 없어 여기서 잇지 않는다
# (13층은 db-maps.json·db-map-connections.json이 소유하고 진행은 template.html의 BOSS_ROOMS가 맡는다)
# 휘겔 퀘스트 맵(que_hugel, 오딘 신전 북쪽의 퀘스트 이동)도 잇지 않는다
# 라헬 퀘스트 맵 — 얼음 동굴 4층(ice_dun04, 퀘스트로만 가는 방, 원작 pre-re 출현 없음)·성역 이미르 방(que_san04)
EXCLUDE = {"mosk_que", "mosk_in", "manuk", "nyd_dun02", "gef_dun03", "lhz_cube", "thana_boss", "que_hugel",
           "ice_dun04", "que_san04",
           "splendide",  # 스플렌디드 마을(TextRag에 없음) — 필드 02에서 이세계 캠프로만 오간다
           "aru_gld"}  # 아루나펠츠 공성 영지(베인스 필드 02 출구, 2026-12-12) — TextRag에 공성전 없음
# 출현에서 빼는 원작 몬스터: 모로크 파괴 이벤트의 「모로크의 현신」 네 형태(1918~1921). moc_fild20에 한 마리씩 있으나
# Lv96~98 보스라 Lv3~24 사막의 자동사냥에 섞이면 안 되고, 원작 번호↔게임 형태(334~337) 대응 근거도 없다 — 사용자 결정 2026-12-11
# 차원 균열(moc_fild21·22)에는 넣는다(2026-12-31). 형태 짝은 한국 서버 몬스터 이름으로 정했다(2027-01-02):
# 1918 발키리형=334, 1919 진흙=336, 1920 엑소시스트=401, 1921 유령=337. 인간형(335)은 원작에 짝이 없어 나오지 않는다
EXCLUDE_MOBS = {("moc_fild20", x) for x in ("1918", "1919", "1920", "1921")}
# 스크립트가 여럿 중 하나를 무작위로 부르는 MVP(출현 파일의 boss_monster 줄이 없다) — 맵의 mvpPool로 둔다(2026-12-12).
# 생체연구소 3층: summon_boss_lt가 100~130분마다 rand(1646,1651) 하나를 소환, 죽으면 타이머 재시작(npc/pre-re/mobs/dungeons/lhz_dun.txt)
MVP_POOLS = {"lhz_dun03": ["1646", "1647", "1648", "1649", "1650", "1651"]}

# 오딘 신전은 휘겔 뱃사공(800z) 스크립트로만 오간다(npc/quests/quests_hugel.txt)
# 아루나펠츠 신전 성역은 신전 안 스크립트로만 들어간다(npc/quests/quests_rachel.txt)
# 게페니아는 게펜 분수의 「Geffenia Warp」가 1~4층 중 무작위 한 층으로 보낸다(npc/quests/the_sign_quest.txt) — 4층 모두 입구.
# 이 파일은 다른 워프(발키리 워프 등 퀘스트 맵)가 많아 게펜에서 나가는 워프만 쓴다(QUEST_WARP_SRC)
QUEST_WARP_FILES = ["npc/quests/thana_quest.txt", "npc/quests/quests_hugel.txt", "npc/quests/quests_rachel.txt",
                    "npc/quests/the_sign_quest.txt",
                    # 옛 지역 6곳(2026-12-31): 이름없는 섬 뱃길, 모스코비아 고래섬, 차원 균열 입구
                    "npc/quests/quests_nameless.txt", "npc/quests/quests_moscovia.txt",
                    "npc/quests/quests_morocc.txt", "npc/quests/quests_13_1.txt"]
QUEST_WARP_SRC = {"npc/quests/the_sign_quest.txt": {"geffen"},
                  "npc/quests/quests_nameless.txt": {"ve_fild07", "nameless_i", "nameless_in", "nameless_n"},
                  "npc/quests/quests_moscovia.txt": {"moscovia", "mosk_fild01", "mosk_dun01", "mosk_dun02"},
                  "npc/quests/quests_morocc.txt": {"moc_fild20"},
                  "npc/quests/quests_13_1.txt": {"moc_fild20", "moc_fild22b", "mid_camp"}}
# 스크립트 변수로 이동해 자료에서 읽히지 않는 원작 길: 차원 균열의 시공의 틈(1 -> 2), 끝없는 탑 입구와 층 이동
# 산타(알데바란 → 루티에 필드), 킬 하이르 공장 입구와 승강기, 아마쯔 성의 던전 입구도 스크립트 길이다
# 길드 던전은 공성 영지(aru_gld·sch_gld)를 지나 들어간다 — 영지가 없어 그 바깥 출구(베인스 필드 02 · 유노)에 바로 잇는다
# 난폭자의 상처 2층(nyd_dun02, 몬스터 없음)은 니드호그의 둥지로 가는 통로라 접는다(quests_13_2.txt, NydhoggsNest.txt)
EXTRA_EDGES = [("ve_fild02", "arug_dun01"), ("arug_dun01", "ve_fild02"), ("yuno", "schg_dun01"), ("schg_dun01", "yuno"),
               ("spl_fild01", "nyd_dun01"), ("nyd_dun01", "spl_fild01"), ("nyd_dun01", "1@nyd"), ("1@nyd", "nyd_dun01"), ("1@nyd", "2@nyd"), ("2@nyd", "1@nyd"),
               ("aldebaran", "xmas_fild01"), ("yuno_fild08", "kh_dun01"), ("kh_dun01", "kh_dun02"), ("kh_dun02", "kh_dun01"),
               ("amatsu", "ama_dun01"), ("ama_dun01", "amatsu"),
               # 코어는 원작에 걸어 나오는 길이 없다. 갇히지 않게 2층으로 돌아오는 길을 둔다
               ("juperos_01", "juperos_02"), ("juperos_02", "juperos_01"), ("juperos_02", "jupe_core"), ("jupe_core", "juperos_02"),
               ("ayo_fild01", "ayo_fild02"), ("ayo_fild02", "ayo_fild01"), ("ayo_dun01", "ayo_dun02"),
               ("moc_fild21", "moc_fild22"), ("moc_fild22", "moc_fild21"), ("alberta", "1@tower"), ("1@tower", "alberta")] + \
              [e for n in (1, 2, 3) for e in ((f"{n}@tower", f"{n + 1}@tower"), (f"{n + 1}@tower", f"{n}@tower"))]
WARP = re.compile(r"^([a-z0-9_]+),\d+,\d+(?:,\d+)?\t(?:warp2?)\t[^\t]+\t\d+,\d+,([a-z0-9_]+),\d+,\d+")
SCRIPT_HEAD = re.compile(r"^([a-z0-9_]+),\d+,\d+,\d+\tscript\t")
WARP_CMD = re.compile(r'warp\s+"([a-z0-9_]+)"')
SPAWN = re.compile(r"^([a-z0-9_]+),\d+,\d+(?:,\d+,\d+)?\t(boss_)?monster\t([^\t]+)\t(\d+),(\d+)")


# 원작 판본을 고정한다 — 다시 돌려도 같은 결과. 받은 파일은 TEXTRAG_RATHENA_CACHE 폴더에 둔다(없으면 매번 받음)
REV = "1c33058"
CACHE = os.environ.get("TEXTRAG_RATHENA_CACHE")


def fetch(url, name):
    p = os.path.join(CACHE, name.replace("/", "_")) if CACHE else None
    if p and os.path.exists(p):
        return open(p, "rb").read()
    data = urllib.request.urlopen(url, timeout=60).read()
    if p:
        open(p, "wb").write(data)
    return data


def gh_text(path):
    return fetch(f"https://raw.githubusercontent.com/{REPO}/{REV}/{path}", path).decode("utf-8", "replace").splitlines()


def gh_tree():
    tree = json.loads(fetch(f"https://api.github.com/repos/{REPO}/git/trees/{REV}?recursive=1", "_tree.json"))
    return [x["path"] for x in tree["tree"]]


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def num(v):
    try:
        return int(float(str(v)))
    except (TypeError, ValueError):
        return None


# 같은 원작 몬스터가 게임에 둘 이상일 때 원작 맵에 놓을 쪽
SPAWN_PREFER = {"1919": "336", "1920": "401", "1921": "337"}


def monster_index(vault_db):
    monsters = json.load(open(os.path.join(DATA, "db-monsters.json"), encoding="utf-8-sig"))
    by_fp = {}
    for mid, m in monsters.items():
        by_fp.setdefault((m.get("lv"), m.get("hp"), m.get("exp"), m.get("jexp")), set()).add(mid)
    ro_to_tr = {}
    drops = {r["몬스터ID"]: r for r in read_csv(os.path.join(vault_db, "몬스터 드롭 아이템.csv"))}

    def rates(cid):
        r = drops.get(cid, {})
        return [float(r[f"확률{i}"].rstrip("%")) for i in range(1, 9) if r.get(f"확률{i}")]

    for r in read_csv(os.path.join(vault_db, "몬스터 정보.csv")):
        hit = by_fp.get((num(r["레벨"]), num(r["HP"]), num(r["BaseEXP"]), num(r["JobEXP"])), set())
        if len(hit) > 1:
            # 지문이 같은 게임 몬스터가 여럿(예: 마타·제노크 수치 동일) -> 원작 드롭 확률과 가장 많이 겹치는 하나만, 동점이면 포기
            ro = rates(r["ID"])
            score = {t: sum(any(abs(p - q) < 1e-9 for q in (monsters[t].get("drops") or {}).values()) for p in ro) for t in hit}
            best = max(score.values())
            hit = {t for t, s in score.items() if s == best} if best else hit
        if len(hit) == 1:
            ro_to_tr[r["ID"]] = next(iter(hit))
    name_to_id = {}
    for mid, m in monsters.items():
        name_to_id.setdefault(m["name"], set()).add(mid)
    map_path = os.path.join(vault_db, "몬스터_이름매핑.csv")
    if os.path.exists(map_path):
        for r in read_csv(map_path):
            if r.get("상태") == "확정" and r.get("CSV_ID") and r["CSV_ID"] not in ro_to_tr:
                ids = name_to_id.get(r["게임한글명"], set())
                if len(ids) == 1:
                    ro_to_tr[r["CSV_ID"]] = next(iter(ids))
    # 원작 짝은 기준 자료(monster-drops.json의 pairs)가 우선이다. 한 원작에 게임 몬스터가 여럿이면 SPAWN_PREFER로 고른다.
    pairs = json.load(open(os.path.join(BASE, "source", "reference", "rathena-pre-re", "monster-drops.json"), encoding="utf-8"))["pairs"]
    by_ro = {}
    for gid, p in pairs.items():
        by_ro.setdefault(str(p[0]), []).append(gid)
    for ro, gids in by_ro.items():
        if len(gids) == 1:
            ro_to_tr[ro] = gids[0]
    ro_to_tr.update(SPAWN_PREFER)
    return ro_to_tr, monsters


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vault-db", default=os.environ.get("TEXTRAG_VAULT_DB"))
    a = ap.parse_args()
    if not a.vault_db:
        sys.exit("--vault-db 필요")
    vault_db = a.vault_db  # 아래 루프 변수 a와 겹치지 않게
    ro_to_tr, monsters = monster_index(vault_db)
    mvp = json.load(open(os.path.join(DATA, "db-mvp-respawn.json"), encoding="utf-8-sig"))
    mvp_ro = {str(v.get("originalId")): k for k, v in mvp.items() if isinstance(v, dict) and v.get("originalId")}

    maps, unmapped = {}, []
    for f in SPAWN_FILES:
        for line in gh_text(f):
            m = SPAWN.match(line)
            if not m or not PILOT.match(m.group(1)) or m.group(1) in EXCLUDE:
                continue
            map_id, boss, ro_name, ro_id, count = m.group(1), bool(m.group(2)), m.group(3), m.group(4), int(m.group(5))
            if (map_id, ro_id) in EXCLUDE_MOBS:
                continue
            g, disp = group_of(map_id)
            e = maps.setdefault(map_id, {"group": g, "displayName": disp, "spawns": {}, "mvp": None, "warps": set()})
            if ro_id in mvp_ro:
                e["mvp"] = mvp_ro[ro_id]
                continue
            tr = ro_to_tr.get(ro_id)
            if not tr:
                unmapped.append(f"{map_id} {ro_name}({ro_id})x{count}")
                continue
            e["spawns"][tr] = e["spawns"].get(tr, 0) + count

    # 끝없는 탑: F_Tower_Monster의 case n(층)마다 areamonster 줄
    level = 0
    body = "\n".join(gh_text(TOWER_FILE)).split("F_Tower_Monster\t{")[1].split("F_Tower_Warp\t{")[0]
    for line in body.split("\n"):
        m = re.match(r"\s*case (\d+):", line)
        if m:
            level = int(m.group(1))
        m = re.search(r'areamonster .*?"([^"]+)",(\d+),(\d+)', line)
        if not m or m.group(2) in TOWER_MVP or m.group(2) in mvp_ro:
            continue
        map_id = f"{(level - 1) // 25 + 1}@tower"
        g, disp = group_of(map_id)
        e = maps.setdefault(map_id, {"group": g, "displayName": disp, "spawns": {}, "mvp": None, "warps": set()})
        tr = {**ro_to_tr, "1519": "253", "1680": "379"}.get(m.group(2))  # 1519는 청이(1631), 1680은 힐윈드(1629)의 다른 판
        if tr:
            e["spawns"][tr] = e["spawns"].get(tr, 0) + int(m.group(3))
        else:
            unmapped.append(f"{map_id} {m.group(1)}({m.group(2)})x{m.group(3)}")
    # 니드호그의 둥지: 처음 까는 무리는 마릿수가 30 이상인 줄뿐이다
    for line in gh_text(NYD_FILE):
        m = re.search(r'monster .*?"([^"]+)",(\d+),(\d+),instance_npcname\("(\w+)"\)', line)
        map_id = next((k for k, v in NYD_BLOCKS.items() if m and v == m.group(4)), None)
        if not map_id or int(m.group(3)) < 30:
            continue
        g, disp = group_of(map_id)
        e = maps.setdefault(map_id, {"group": g, "displayName": disp, "spawns": {}, "mvp": None, "warps": set()})
        tr = ro_to_tr.get(m.group(2))
        if tr:
            e["spawns"][tr] = e["spawns"].get(tr, 0) + int(m.group(3))
        else:
            unmapped.append(f"{map_id} {m.group(1)}({m.group(2)})x{m.group(3)}")
    for map_id, ro_id in SCRIPT_BOSS.items():
        maps[map_id]["mvp"] = mvp_ro[ro_id]

    for map_id, pool in MVP_POOLS.items():
        if map_id in maps:
            gids = [int(ro_to_tr[o]) for o in pool if o in ro_to_tr]
            if len(gids) != len(pool):
                raise SystemExit(f"{map_id} MVP 교대 원작 결속 누락: {[o for o in pool if o not in ro_to_tr]}")
            maps[map_id]["mvpPool"] = gids
            maps[map_id]["mvp"] = str(gids[0])
    warp_files = [p for p in gh_tree() if re.match(r"^npc/(pre-re/)?warps/.*\.txt$", p)]
    # 퀘스트 스크립트 안에만 있는 층 이동(타나토스 타워 2층 -> 3층, 6층 -> 상층부 계단)
    warp_files += QUEST_WARP_FILES
    edges = set()
    for f in warp_files:
        src = None  # 스크립트 워프(예: pay_dun03 -> pay_dun04 무작위 착지)는 블록 머리의 맵이 출발지
        for line in gh_text(f):
            m = WARP.match(line)
            pair = (m.group(1), m.group(2)) if m else None
            h = SCRIPT_HEAD.match(line)
            if h:
                src = h.group(1)
            elif line.startswith("}"):
                src = None
            w = WARP_CMD.search(line) if src else None
            if w:
                pair = (src, w.group(1))
            if pair and f in QUEST_WARP_SRC and pair[0] not in QUEST_WARP_SRC[f]:
                continue
            if pair:
                pair = tuple(SAME_MAP.get(x, x) for x in pair)
            if pair and pair[0] != pair[1] and not (EXCLUDE & set(pair)) and \
                    (PILOT.match(pair[0]) or PILOT.match(pair[1]) or PASSTHROUGH & set(pair)):
                edges.add(pair)
    edges |= set(EXTRA_EDGES)
    # 통로 맵 접기: A -> 통로 -> B 를 A -> B 로
    for p_ in PASSTHROUGH:
        ins = {a for a, b in edges if b == p_ and a != p_}
        outs = {b for a, b in edges if a == p_ and b != p_}
        edges = {e for e in edges if p_ not in e} | {(a, b) for a in ins for b in outs if a != b}
    # 출구가 하나도 없는 맵(원작 자료에 나가는 워프가 없음, 예: moc_fild20)은 들어온 맵으로 되돌아 나간다 — 갇히지 않게
    # moc_fild20은 퀘스트 길(차원 균열·모로크)만 있고 걸어서 나가는 워프가 없으므로 같은 규칙을 쓴다(2026-12-31)
    for x in [k for k in maps if k == "moc_fild20" or not any(a == k for a, _ in edges)]:
        # 이세계 캠프 -> moc_fild20은 원작도 나오는 길뿐이다(들어갈 때는 차원 균열을 지난다)
        edges |= {(x, a) for a, b in list(edges) if b == x and a != "mid_camp"}
    # 반대로 들어오는 워프가 없는 맵(원작은 NPC 대화로 들어감, 예: tur_dun05)은 나가는 곳에서 들어온다 — 못 가는 맵이 없게
    for x in [k for k in maps if not any(b == k for _, b in edges)]:
        edges |= {(b, x) for a, b in list(edges) if a == x}
    # 출구는 있어도 시범 밖(다리)으로 다시 나갈 길이 없는 맵(원작은 날개로 내려감, 예: 타나토스 타워 5층 이후)은
    # 들어온 워프를 거꾸로도 잇는다 — 날개 없이도 갇히지 않게(2026-12-11). 바깥에 닿는 맵이 늘지 않을 때까지 반복
    while True:
        out_ok = {b for a, b in edges if b not in maps} | {a for a, b in edges if b not in maps}
        grew = True
        while grew:
            grew = False
            for a, b in edges:
                if a not in out_ok and b in out_ok:
                    out_ok.add(a); grew = True
        stuck = [k for k in maps if k not in out_ok]
        if not stuck:
            break
        add = {(x, a) for a, x in edges if x in stuck and (x, a) not in edges}
        if not add:
            break
        edges |= add
    bridges = {}
    for a_, b_ in sorted(edges):
        for x in (a_, b_):
            if x in maps or x in bridges:
                continue
            for pat, legacy in BRIDGE_RULES:
                if re.match(pat, x):
                    bridges[x] = legacy
                    break
        if a_ in maps:
            maps[a_]["warps"].add(b_)
    # 다리 쪽에서만 들어오는 한 방향 워프(예: 이그드라실 줄기 -> 니플헤임 필드 01, 원작은 나무에서 떨어져 내려감)
    bridge_in = sorted([a_, b_] for a_, b_ in edges if a_ in bridges and b_ in maps and (b_, a_) not in edges)
    # 다리로 나가기만 하는 한 방향 출구(예: 성역 2층 -> 라헬 신전, 원작은 신전에서 2층으로 못 들어감) — 같은 다리 지역 어느 맵에서도
    # 그 시범 맵으로 들어오는 워프가 없을 때. 게임은 이 출구를 거꾸로 잇지 않는다(잠긴 1층을 건너뛰는 길이 생기지 않게, 2026-12-11).
    # 단 거꾸로 잇지 않으면 바깥에서 닿는 맵이 줄어드는 경우(원작 입구가 스크립트라 자료에 없음, 예: 생체연구소 1층)는 두 방향 그대로
    legacy_in = {(bridges[a_], b_) for a_, b_ in edges if a_ in bridges and b_ in maps}
    cands = sorted([a_, b_] for a_, b_ in edges if a_ in maps and b_ in bridges and (bridges[b_], a_) not in legacy_in)

    def reachable(one_way):
        nxt = {}
        for a_, b_ in edges:
            if a_ in maps and b_ in maps:
                nxt.setdefault(a_, set()).add(b_)
            elif a_ in bridges and b_ in maps:
                nxt.setdefault(bridges[a_], set()).add(b_)
            elif a_ in maps and b_ in bridges and [a_, b_] not in one_way:
                nxt.setdefault(bridges[b_], set()).add(a_)
        seen = set(bridges.values())
        todo = list(seen)
        while todo:
            for y in nxt.get(todo.pop(), ()):
                if y not in seen:
                    seen.add(y)
                    todo.append(y)
        return seen & set(maps)

    base = reachable([])
    bridge_out = []
    for c in cands:
        if reachable(bridge_out + [c]) >= base:
            bridge_out.append(c)
    if bridge_out:
        print("  다리로 한 방향 출구:", " ".join(f"{a_}->{b_}" for a_, b_ in bridge_out))

    out = {
        "src": f"rathena {REV} npc/pre-re/mobs (prontera·prt_sew·prt_maze·iz_dun·payon·pay_dun·treasure·tur_dun·morocc·anthell·moc_pryd·in_sphinx·geffen·gef_dun·orcsdun·mjolnir·mjo_dun·glastheim·c_tower·alde_dun·ein_dun·niflheim·comodo·beach_dun·umbala·um_dun·yuno·einbroch·lhz_dun·tha_t·mag_dun·hugel·lighthalzen·abyss·odin·rachel·ice_dun·ra_san·veins·thor_v·gefenia·abbey·gonryun·moscovia·manuk·EndlessTower·lutie·xmas_dun·kh_dun·amatsu·ama_dun·louyang·lou_dun·splendide·ayothaya·ayo_dun·gld_dunSE·nyd_dun·NydhoggsNest) + npc/**/warps — 사실값만 추출",
        "maps": {k: {"group": v["group"], "displayName": v["displayName"],
                     "spawns": sorted(([int(t), c] for t, c in v["spawns"].items()), key=lambda x: -x[1]),
                     "mvp": int(v["mvp"]) if v["mvp"] else None,
                     **({"mvpPool": v["mvpPool"]} if v.get("mvpPool") else {}),
                     "warps": sorted(v["warps"])} for k, v in sorted(maps.items())},
        "bridges": bridges,
        "bridgeIn": bridge_in,
        "bridgeOut": bridge_out,
        "unmapped": unmapped,
    }
    p = os.path.join(DATA, "db-prt-pilot.json")
    with open(p + ".tmp", "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(p + ".tmp", p)
    print(f"maps: {len(out['maps'])}, edges: {len(edges)}, bridges: {bridges}, unmapped: {len(unmapped)}")
    # 볼트 몬스터_이름매핑.csv의 「보류」 원작(CSV_ID)은 결속하지 않기로 정한 것 — 새로 판단할 것만 UNMAPPED로 보인다
    held = set()
    map_path = os.path.join(vault_db, "몬스터_이름매핑.csv")
    if os.path.exists(map_path):
        held = {r["CSV_ID"] for r in read_csv(map_path) if r.get("상태") == "보류" and r.get("CSV_ID")}
    held_hits = {}
    for u in unmapped:
        m_ = re.search(r"\((\d+)\)x\d+$", u)
        if m_ and m_.group(1) in held:
            held_hits[m_.group(1)] = held_hits.get(m_.group(1), 0) + 1
        else:
            print("  UNMAPPED", u)
    if held_hits:
        print(f"  보류(볼트 매핑 CSV) {len(held_hits)}종: {' '.join(sorted(held_hits, key=int))}")


if __name__ == "__main__":
    main()
