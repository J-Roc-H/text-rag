"""호문쿨루스 자료가 원작 기준 자료(yml)와 같은지 대조한다."""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
subprocess.run([sys.executable, "-X", "utf8", os.path.join(ROOT, "tools", "build_homunculus_db.py"), "--check"], check=True)


def load(name):
    with open(os.path.join(ROOT, "source", "data", name), encoding="utf-8-sig") as f:
        return json.load(f)


homun, items, shops, npcs, production = (load(f"db-{n}.json") for n in ("homunculus", "items", "shops", "npcs", "production"))
assert len(homun["exp"]) == 98 and len(homun["kinds"]) == 4 and len(homun["skills"]) == 16
for kind in homun["kinds"].values():
    assert kind["food"] in items, kind["food"]
    assert all(s["id"] in homun["skills"] for s in kind["skills"])

# 엠브리오는 만들 수 있고, 재료와 메뉴얼을 모두 사고파는 사람이 있다
recipe = production["pharmacy_embryo"]
assert not recipe.get("deferred") and recipe["result"]["item"] in items
sold = {x["item"] if isinstance(x, dict) else x for n in npcs.values() for x in (shops.get(n.get("shopId")) or n.get("sells") or [])}
need = [m["item"] for m in recipe["materials"] + recipe["sharedConsumption"]] + [recipe["requirements"]["manual"]]
assert not [n for n in need if n not in sold], [n for n in need if n not in sold]
print("homunculus-canon-test: OK")
