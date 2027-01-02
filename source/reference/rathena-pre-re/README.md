# rAthena Pre-Renewal reference snapshot

P2-A(콤보 정본 데이터 감사) + P2-A.1(콤보 참조 아이템 identity 회수)을 위한
원본 소스 스냅샷. `canonicalize_combos.py`/`build_combo_item_identity.py`가 이
디렉토리만 읽는다 — TextRAG 빌드/런타임은 이 두 단계에서 전혀 참조하지 않는다.

## Provenance

- **source repo**: https://github.com/rathena/rathena
- **commit**: `e985006171d2eb320ee512a653f4c83aea3d81b6`
- **path**: `db/pre-re/item_combos.yml`
- **blob SHA**: `f720ec0de4a0cacaf0131c9fad3938aff7ba280a`
- **retrieved**: 2026-09-26 (UTC, `curl` 응답 `Date` 헤더 기준)
- **mode**: `pre-re` (Pre-Renewal)

## 파일

| 파일 | 원본 경로 | 크기 | 내용 |
|---|---|---|---|
| `item_combos.yml` | `db/pre-re/item_combos.yml` | 28,860 bytes | 원본 그대로(주석 포함) 전문 보존 |
| `item_db_aegis_lookup.json` | `db/pre-re/item_db_equip.yml` + `item_db_etc.yml` + `item_db_usable.yml`에서 추출 | 29,125 bytes | `item_combos.yml`이 실제로 참조하는 278개 AegisName 전체에 대해서만 `{Id, Name, Type, srcFile}` 추출(제작 재료/스탯 등 나머지 필드는 버림). `canonicalize_combos.py`가 읽는 원래 스키마 그대로 유지(P2-A.1에서도 변경 안 함). |
| `item_db_structural_278.json` (P2-A.1 신규) | 위와 동일 3개 원본 yml에서 추출, 같은 278개 AegisName | — | identity 후보 판정에 필요한 구조 필드(`Buy/Sell/Weight/Attack/Defense/Slots/WeaponLevel/ArmorLevel/EquipLevelMin/Jobs/Locations` 등) 전체 보존. `item_db_aegis_lookup.json`과 파일을 분리한 이유: 기존 파일의 lowercase(`id/name/type/srcFile`) 스키마를 `canonicalize_combos.py`가 이미 소비 중이라 필드를 늘리며 스키마를 바꾸면 회귀 위험이 있어, 새 스키마는 새 파일로 분리했다. |
| `card_monster_dropmap.json` (P2-A.1 신규) | `db/pre-re/mob_db.yml`(같은 commit)의 `Drops`/`MvpDrops`에서 추출 | — | `item_combos.yml`이 참조하는 88개 카드 AegisName 각각에 대해서만 "이 카드를 드롭하는 원작 몬스터 ID 목록"을 뽑았다(rAthena `mob_db.yml` 전체는 795,995 bytes — 마찬가지로 필요한 88개분 역참조만 남기고 전체는 복제하지 않았다). |

## commit SHA 확정 경위

최초 저장 시점(2026-09-26)에는 이 세션의 네트워크 정책이 `raw.githubusercontent.com`
(공개 CDN)만 허용하고 `api.github.com`/`github.com` 자체는 차단해서(`add_repo`로
명시적으로 붙인 저장소가 아니면 GitHub API 접근이 막혀 있음, 이 프로젝트는
`rathena/rathena`를 붙이지 않았다) `git log`/`commits API`로 정확한 commit SHA를
조회할 수 없었다. 대신 파일 크기(28,860 bytes)와 응답 `ETag`
(`d9b79d105285ce2ba858b4ab399d445d3d9f0d97740b924ed6d852799871a137`)를 콘텐츠
지문으로 남겨뒀다.

이후 commit `e985006171d2eb320ee512a653f4c83aea3d81b6`을 pin 가능한 SHA로 확정하고
다음 두 가지로 독립 검증했다:

1. `git hash-object source/reference/rathena-pre-re/item_combos.yml` →
   `f720ec0de4a0cacaf0131c9fad3938aff7ba280a` — 저장된 스냅샷의 git blob SHA.
2. `https://raw.githubusercontent.com/rathena/rathena/e985006171d2eb320ee512a653f4c83aea3d81b6/db/pre-re/item_combos.yml`
   (해당 commit SHA를 경로에 직접 지정해 재조회) → 28,860 bytes, blob SHA
   동일(`f720ec0d...`), `diff` 바이트 단위 완전 일치.

즉 저장된 파일은 이 commit의 `db/pre-re/item_combos.yml`과 바이트 단위로 동일함이
확인됐다 — ETag 지문보다 강한, git 자체의 콘텐츠 주소(blob SHA) 기준 재현성 보장이다.

## P2-A.1에서 추가로 참조한 원본: `mob_db.yml`

Case B(카드) identity 확정에는 rAthena `db/pre-re/mob_db.yml`도 필요했다
(카드 AegisName → 드롭 원작 몬스터 ID 역참조). 같은 commit
`e985006171d2eb320ee512a653f4c83aea3d81b6`에서 받았고, 전체 파일(795,995
bytes, blob SHA `57c1f74da021a1d574bce534530d2a8dcd845fda`)은 이미
`MONSTER_AI_AUDIT.md`가 몬스터 identity 감사의 근거로 참조 중인 파일과 동일
버전이다 — 저장소에는 이 파일 전체를 다시 커밋하지 않고, 위 표의
`card_monster_dropmap.json`(88개 카드분 역참조 결과만)만 derived 파일로
남겼다.

## `item_db_aegis_lookup.json` 축소 근거

원본 `db/pre-re/item_db_equip.yml`(808KB)+`item_db_etc.yml`(410KB)+`item_db_usable.yml`
(449KB) = 약 1.67MB를 통째로 복제하는 것은 "불필요한 대용량 복제"에 해당한다고 판단했다
(과제 §3). 이번 단계가 실제로 필요한 것은 `item_combos.yml`이 참조하는 AegisName들의
**rAthena 공식 숫자 ID**뿐이므로(§35 provenance 용도, TextRAG 자체 매칭은 `_aegis` 필드
exact-match로 별도 수행 — 숫자 ID에 의존하지 않는다, `ITEM_COMBO_CANON_PATCH_NOTES.md`
§4 참조), 278개 AegisName 전부(빠짐없이 전수 확인, 누락 0건)에 대해서만 `{Id, Name,
Type, srcFile}` 4개 필드만 추출해 29KB로 축소했다.

## pet_db.yml (2026-11-21 추가, P3-10 펫 1단계)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/pet_db.yml` |
| last commit touching file | `b8c16343940c244b35e9013ac80e6142fd9f86b7` |
| blob SHA | `7d560b5b62c9477f4da8cee432217277501a09a9` (23,114 bytes; 저장본은 줄바꿈 CRLF라 크기가 다름) |
| 쓰는 곳 | `tools/build_pet_db.py` -> `source/data/db-pets.json` |
| 함께 읽은 소스(복제 안 함) | `src/map/pet.hpp` e_pet_intimate_level·e_pet_hungry, `src/map/pet.cpp` pet_food()·pet_hungry() |

## attr_fix.yml (2026-12-31 추가, 속성 레벨)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/attr_fix.yml` |
| commit | `b8c1634` |
| 내용 | 공격 속성 × 방어 속성 × 방어 속성 레벨(1~4) 피해 배율. 원문 그대로 |
| 쓰는 곳 | `template.html`의 `db-element`가 같은 값이며 `tests/element-level-smoke.js`가 대조한다 |

## equip-scripts.json (2026-12-31 추가, 장비 효과)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/item_db_equip.yml` |
| commit | `b8c1634` |
| 내용 | 게임 장비 137종의 원작 ID·AegisName·Script 원문(효과가 연결되지 않았던 무기 44·장비 93) |
| 짝 확인 | 한글화 표의 원작 ID와 공격력·방어력·무게·슬롯·레벨·가격 대조. `나간`·`날개 지팡이`·`불꽃의 기타`는 이름·공격력·가격으로 확인 |
| 쓰는 곳 | `tools/build_equip_effects.py` -> `source/data/db-items.json`, `tests/equip-canon-audit-test.py`가 대조한다 |

## magic-skill.json (2027-01-02 추가)

공격 마법 21종의 배율 · 타수 · 시전 · 대기. 출처와 커밋은 파일 안 `_source` · `_commit`. 게임 값은 `source/item-effects.js`의 `SPELLS` · `SECOND_CASTS`이고 `tests/magic-skill-canon-smoke.js`가 대조한다.

## cast-time.json (2027-01-02 추가)

공격 마법이 아닌 스킬 가운데 `SECOND_CASTS`에 있는 91종의 시전 · 대기 · 그 스킬만의 재사용 대기(`cooldownMs`)와 DEX · 장비 · 상태를 무시하는 표시. `tests/cast-time-canon-smoke.js`가 대조한다. 효과가 아직 게임식이라 게임만의 대기(`cooldown:`)를 남긴 20종은 `tests/skill-wait-canon-smoke.js`의 `KEEP`에 있다.

## mob-slaves.json (2027-01-02 추가)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/mob_db.yml` |
| commit | `e985006171d2eb320ee512a653f4c83aea3d81b6` |
| 내용 | 다른 몬스터가 불러내지만 게임 도감에는 없는 몬스터의 능력치·드롭. 대부분 경험치와 드롭이 없는 소환판(`copy`). 기술은 mob-skills.json의 `mobs`에 같은 번호로 있다 |
| 이름 | 같은 몬스터의 게임 이름. 한국 서버 이름을 확인하지 못한 것은 `namePending` |
| 쓰는 곳 | `tools/build_mob_skills.py` -> `source/data/db-slaves.json`, `tests/follower-summon-canon-smoke.js`가 대조한다 |

## mob-skills.json (2026-12-31 추가, 2027-01-02 모든 기술로 넓힘)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/mob_skill_db.txt`, `db/pre-re/skill_db.yml` |
| commit | `e985006171d2eb320ee512a653f4c83aea3d81b6` |
| 내용 | 게임 몬스터의 원작 짝(`pairs`: 원작 ID·AegisName·짝 근거)과 그 몬스터의 기술 줄(`mobs`: 스킬·레벨·상태·확률·시전·재사용·끊김·대상·조건), 스킬별 사거리·지속시간(`skills`) |
| 짝 확인 | 레벨·HP·경험치 일치(지문), 크기, 한글화 표의 확정 이름, 자기 카드. 여러 후보가 남은 몬스터는 넣지 않았다 |
| 쓰는 곳 | `tools/build_mob_skills.py` -> `source/data/db-monsters.json`의 `inflict`·`ownSkill`(옮기지 않은 줄은 `--skipped`), `tests/mob-inflict-smoke.js`가 대조한다 |

## shop-canon.json (2027-01-01 추가, 상점 판매품·가격·요구 레벨)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `npc/merchants/shops.txt`, `npc/pre-re/merchants/shops.txt`, `db/pre-re/item_db_equip.yml`, `item_db_usable.yml` |
| commit | `e985006171d2eb320ee512a653f4c83aea3d81b6` |
| 내용 | 장비·소모품의 원작 번호·구매가·판매가·요구 레벨(`base`), 도시별 원작 판매품(`shops`), 원작에 없지만 남긴 판매품(`keep`) |
| 쓰는 곳 | `tests/shop-canon-smoke.js`가 `db-items.json`·`db-npcs.json`과 대조한다 |
| 무기 직업 제한 | `weaponJobs` 224종(원작 `Jobs`·`Gender`), `ownWeaponJobs` 9종(원작에 없는 게임 고유 무기라 예전 조건 그대로) |

## homunculus_db.yml · exp_homun.yml · homunculus_skills.yml (2027-01-01 추가, 호문쿨루스)

| 항목 | 값 |
|---|---|
| source | https://github.com/rathena/rathena `db/pre-re/homunculus_db.yml`, `db/pre-re/exp_homun.yml`, `db/pre-re/skill_db.yml` |
| commit | `e5950dab6c281c64e8008e32d05d69f531c243ae` |
| 내용 | 앞의 둘은 원문 그대로. `homunculus_skills.yml`은 `skill_db.yml`에서 호문쿨루스 스킬 16종과 주인 스킬 4종만 옮긴 부분 |
| 쓰는 곳 | `tools/build_homunculus_db.py` -> `source/data/db-homunculus.json`, `tests/homunculus-canon-test.py`가 대조한다 |
| 함께 읽은 소스(복제 안 함) | `src/map/homunculus.cpp`·`status.cpp`·`battle.cpp`·`mob.cpp`·`skill.cpp`, `src/map/skills/homunculus/`, `conf/battle/homunc.conf` |
