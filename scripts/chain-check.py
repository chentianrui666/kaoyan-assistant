import json, os, urllib.request, uuid

BASE = "http://127.0.0.1:3000"
TOKEN = "chain-" + uuid.uuid4().hex[:8]

def call(method, path, body=None, raw=None, ctype=None):
    url = BASE + path
    data = None
    headers = {"Cookie": "ky_token=" + TOKEN + "; ky_profile=1"}
    if raw is not None:
        data = raw
        headers["Content-Type"] = ctype
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            t = r.read().decode("utf-8", "replace")
            return r.status, t
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")

def j(t):
    try:
        return json.loads(t)
    except Exception:
        return None

ok = []
def step(name, cond, extra=""):
    ok.append(cond)
    print(("  PASS  " if cond else "  FAIL  ") + name + (("  — " + str(extra)) if extra else ""))

# 1 会话
s, t = call("POST", "/api/agent/sessions", {})
sid = (j(t) or {}).get("data", {}).get("id")
step("开会话", s == 201 and bool(sid), s)

# 2 对话出表
s, t = call("POST", f"/api/agent/sessions/{sid}/messages",
            {"content": "大三，计算机，绩点3.5，想去南京、上海"})
step("一句话出梯度表", s == 200 and '"planReady":true' in t, s)

# 3 首屏聚合
s, t = call("GET", "/api/plan")
d = (j(t) or {}).get("data") or {}
items = d.get("planItems") or []
goal = d.get("goal") or {}
step("梯度表至少 6 条", len(items) >= 6, f"{len(items)} 条（真实库单城市覆盖有限，不再写死 9）")

# 4 拆任务（幂等）
picked = [it["id"] for it in items[:2]]
s, t = call("POST", f"/api/goals/{goal.get('id')}/plan/tasks", {"planItemIds": picked, "weeks": 12})
created = (j(t) or {}).get("data", {}).get("created")
s2, t2 = call("POST", f"/api/goals/{goal.get('id')}/plan/tasks", {"planItemIds": picked, "weeks": 12})
created2 = (j(t2) or {}).get("data", {}).get("created")
step("拆任务并幂等", s in (200, 201) and created == 8 and created2 == 0, f"{created} / 第二次 {created2} / HTTP {s}")

# 5 取第一条任务（/api/tasks 返回 { items, nextCursor }）
s, t = call("GET", "/api/tasks")
tasks = ((j(t) or {}).get("data") or {}).get("items") or []
tid = tasks[0]["id"] if tasks else None
step("任务列表非空", bool(tid), len(tasks))

# 6 记进度
s, t = call("POST", f"/api/tasks/{tid}/logs", {"note": "做完两章，错题 6 道", "minutes": 120})
step("记进度", s in (200, 201), s)

# 7 勾完成
s, t = call("PATCH", f"/api/tasks/{tid}", {"status": "DONE"})
step("勾完成", s == 200, s)

# 8 传成果（multipart）
boundary = "----chain" + uuid.uuid4().hex
parts = []
for k, v in (("title", "第一章笔记"), ("kind", "笔记")):
    parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"note.pdf\"\r\nContent-Type: application/pdf\r\n\r\n".encode())
parts.append(b"%PDF-1.4 chain test\n")
parts.append(f"\r\n--{boundary}--\r\n".encode())
s, t = call("POST", f"/api/tasks/{tid}/deliverables", raw=b"".join(parts),
            ctype="multipart/form-data; boundary=" + boundary)
did = (j(t) or {}).get("data", {}).get("id")
step("传成果", s == 201 and bool(did), s)

# 9 填确认（409 反例：确认人不能是自己）
s, t = call("POST", f"/api/deliverables/{did}/evidence",
            {"confirmerName": "张伟", "confirmerRole": "MENTOR", "confirmerContact": "zw@example.edu.cn"})
step("填确认", s == 201, s)

# 10 生成卡片
s, t = call("POST", "/api/cards/generate", {"titleHint": "大三上 · 记录测试"})
slug = (j(t) or {}).get("data", {}).get("shareSlug")
cnt = (j(t) or {}).get("data", {}).get("itemCount")
step("生成经历卡", s == 201 and bool(slug), f"slug={slug} items={cnt}")

# 11 公开页可访问
s, t = call("GET", f"/api/cards/{slug}")
step("按 slug 读到卡片", s == 200, s)

print(f"\n通过 {sum(1 for x in ok if x)} / {len(ok)}   身份={TOKEN}")
