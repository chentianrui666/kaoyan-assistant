# 考研助手 Agent · API 接口文档 v1.0

> 配套文件：`prisma/schema.prisma`（数据模型）、`prisma/setup-vector.sql`（向量索引）
> 适用范围：MVP 单机部署（Next.js App Router Route Handlers + Postgres + Redis），无第三方登录、无支付、无多租户。
> 目标：把这份文档 + schema 交给 AI 编程工具，它应当能直接生成的骨架代码 ≥ 70%。

---

## 0. 全局约定

### 0.1 Base 与版本

```
http://localhost:3000/api
```

MVP 不做 URL 版本号。表结构变了就删库重建，不要为了兼容性写迁移脚本——一周的工期不允许。

### 0.2 认证

MVP 没有账号体系。客户端首次进入时生成 UUID 存 `localStorage`，之后每个请求带：

```
x-session-token: 3f9a1c8e-...
```

服务端行为：查不到就**自动建一条 Student**（nickname 默认「同学」），返回同一个 token 对应的数据。这样演示时不用先注册，打开就能用。

Phase 2 换成学号映射时，只改 `getStudent(req)` 一个函数，所有端点不动。

### 0.3 统一响应结构

成功：

```json
{
  "data": { "...": "..." },
  "meta": {
    "requestId": "req_7f3a",
    "degraded": false,
    "source": "mixed"
  }
}
```

失败：

```json
{
  "error": {
    "code": "INVALID_ARGUMENT",
    "message": "examYear 必须是 2027-2031",
    "details": { "field": "examYear" }
  },
  "meta": { "requestId": "req_7f3a" }
}
```

**`meta.degraded` 是全局字段，必须贯穿所有响应。** 只要本次结果有任何一段没走模型（超时、无 key、欠费、检索为空），就是 `true`。前端据此显示「离线可用结果」角标。这是计划书 3.7「可降级」的唯一可验证实现，别省。

`meta.source` 取值：

| 值 | 含义 |
|---|---|
| `rule` | 全部由规则层算出，未调用模型 |
| `model` | 全部由模型生成 |
| `mixed` | 规则算判断 + 模型写措辞（**正常情况**） |

### 0.4 错误码

| HTTP | code | 场景 |
|---|---|---|
| 400 | `INVALID_ARGUMENT` | 参数缺失 / 类型错 / 超出枚举 |
| 401 | `UNAUTHENTICATED` | 缺 `x-session-token` |
| 404 | `NOT_FOUND` | 资源不存在或不属于该学生 |
| 409 | `CONFLICT` | 状态不允许（如重复确认、已完成任务再上传） |
| 422 | `DATA_NOT_COVERED` | 该专业/院校在基准库里查不到，无法出梯度表 |
| 429 | `RATE_LIMITED` | 超过限流（见 0.7） |
| 500 | `INTERNAL` | 未捕获异常 |

**注意**：模型不可用**不返回错误码**。降级成功就是 200 + `degraded: true`；只有流式传输中途断开才发 SSE `error` 事件。

### 0.5 分页

统一游标分页，不用 offset：

```
GET /api/resources?limit=20&cursor=<id>
```

```json
{ "data": { "items": [], "nextCursor": "clx..." } }
```

`nextCursor` 为 `null` 表示没有更多。

### 0.6 时间与单位

- 时间一律 ISO 8601 带时区：`2026-12-14T18:00:00+08:00`
- 分数 `Int`（整数分），绩点 `Float`（保留 2 位），报录比 `Float`（保留 2 位）
- 金额（MVP 无）Phase 2 用整数分

### 0.7 限流

MVP 只限模型相关端点，Redis 计数，滑动窗口：

| 端点 | 限制 |
|---|---|
| `POST /api/agent/sessions/:id/messages` | 20 次 / 小时 / token |
| `POST /api/kb/query` | 30 次 / 小时 / token |

超限返回 429，`details.retryAfter` 给秒数。演示前记得把 Redis 清一遍，不然 20 次很容易用完。

---

## 1. 端点总表

| # | 方法 | 路径 | 用途 | 依赖模型 |
|---|---|---|---|---|
| 1 | GET | `/api/profile` | 读当前学生档案 | 否 |
| 2 | PATCH | `/api/profile` | 补全专业/年级/绩点 | 否 |
| 3 | POST | `/api/agent/sessions` | 新建对话（定方向 / 答疑 / 拆计划） | 否 |
| 4 | POST | `/api/agent/sessions/:id/messages` | 发消息，**SSE 流式返回** | 是 |
| 5 | GET | `/api/agent/sessions/:id` | 拉历史消息（刷新恢复） | 否 |
| 6 | POST | `/api/goals` | 创建/更新考研目标 | 否 |
| 7 | GET | `/api/goals/:id/plan` | 取梯度表（冲/稳/保） | 否（纯规则） |
| 8 | POST | `/api/goals/:id/plan/tasks` | 把梯度表拆成任务写入任务板 | 是（写措辞） |
| 9 | GET | `/api/tasks` | 任务列表（按状态/截止日筛） | 否 |
| 10 | POST | `/api/tasks` | 自建任务 | 否 |
| 11 | PATCH | `/api/tasks/:id` | 改状态 / 改截止日 | 否 |
| 12 | POST | `/api/tasks/:id/logs` | 记一条进度 | 否 |
| 13 | POST | `/api/tasks/:id/deliverables` | 上传交付物 | 否 |
| 14 | POST | `/api/deliverables/:id/evidence` | 对方确认（生成证据） | 否 |
| 15 | GET | `/api/resources` | 信息广场列表 | 否 |
| 16 | POST | `/api/kb/query` | 资料库问答（**SSE 流式**） | 是 |
| 17 | POST | `/api/cards/generate` | 聚合生成经历卡 | 是（写摘要） |
| 18 | GET | `/api/cards/:id` | 读经历卡（公开，凭 slug） | 否 |
| 19 | GET | `/api/records` | 我的奖惩列表 | 否 |
| 20 | POST | `/api/records` | 上传奖惩记录 + 材料（multipart） | 否 |
| 21 | DELETE | `/api/records/:id` | 删除我的奖惩（材料级联删） | 否 |
| 22 | GET | `/api/proofs/:key` | 材料查验链接（公开，凭随机键） | 否 |
| 23 | GET | `/api/records/export` | 一键导出奖惩（A4 打印版 HTML / Markdown） | 否 |

23 个端点，6 个资源。**先做完 1–7、9–11、15、16 这 11 个就能演示**，其余是加分项。

---

## 2. 端点详情

### 2.1 学生档案

#### `GET /api/profile`

```json
{
  "data": {
    "id": "clx1",
    "nickname": "同学",
    "school": "南京理工大学紫金学院",
    "majorCode": "0812",
    "majorName": "计算机科学与技术",
    "grade": 2025,
    "gpa": 3.42,
    "gpaRank": "12/56",
    "region": "南京",
    "completeness": 0.71,
    "missingFields": ["gpaRank"]
  }
}
```

`completeness` = 已填必填项 / 8。首页状态卡用它判断该不该先引导补资料。

#### `PATCH /api/profile`

请求体只传要改的字段：

```json
{ "majorCode": "0812", "majorName": "计算机科学与技术", "gpa": 3.42, "grade": 2025 }
```

校验：`gpa` 0–5.0；`grade` 2020–2030；`majorCode` 必须是 4 位数字码。

---

### 2.2 对话（Agent 核心）

#### `POST /api/agent/sessions`

```json
{ "stage": "ORIENTATION", "goalId": null }
```

响应：

```json
{
  "data": {
    "id": "cls9",
    "stage": "ORIENTATION",
    "slots": {},
    "openingMessage": {
      "id": "cm1",
      "role": "assistant",
      "content": "先确认三件事就能给你排梯度：你现在大几、什么专业、绩点大概在什么区间？",
      "degraded": false
    }
  }
}
```

设计约束：`ORIENTATION` 阶段开场白**必须是问题，不是功能介绍**。老师原话是「摒弃问卷生成计划表」，那么第一句话就得像一个学长在问你，而不是一个表单在等你填。

#### `POST /api/agent/sessions/:id/messages`  ★ 最关键的端点

请求：

```json
{ "content": "大二，计算机，绩点3.4，想去南京或者上海" }
```

响应：`Content-Type: text/event-stream`，见第 3 节。

**服务端做什么、模型做什么**（v3.3 起）：

| 环节 | 谁做 | 说明 |
|---|---|---|
| 抽槽位（年级 / 专业 / 地区 / 分数） | 服务端规则 | 只用于「已经知道什么」和快捷按钮，**不决定回答**；缺省估分按绩点线性映射并标「估」 |
| 判断这句话问什么、要查什么 | 模型（可选 6 个工具） | 最多 4 轮工具调用；无 Key 时换成规则引擎，用同一批工具 |
| 分数线 / 名额 / 单科线 / 目标分 | 工具 + 规则层 | 一律读 `benchmarks` 与 `lib/rules/plan.ts`，模型不许自报 |
| 分档（冲 / 稳 / 保）与入库 | 服务端 | `build_plan` 工具内部就是 `computeAndSavePlan`，落库后返回 `planReady: true` |
| 事后核验 | 服务端 | 回答里的三位数分数必须出现在本轮工具返回里，否则在正文末尾标注「这是我推的」 |
| 六轮兜底 | 服务端 | 第 6 轮还没齐，不再追问，用缺省值排一版并标「估」 |

可用工具（白名单写死，参数按白名单收窄）：

| 工具 | 参数 | 返回 |
|---|---|---|
| `read_profile` | — | 档案 + 上次目标 + 已有梯度表条数 |
| `query_benchmarks` | `family?` `region?` `school?` `minLine?` `maxLine?` `limit?` | 2026 公示行（复试线 / 单科线 / 统考名额 / 推免 / 进复试与录取人数 / 来源） |
| `compare_schools` | `schools` `family?` | 逐校事实 + 线差 / 名额差 / 推免占比 + 判断依据 |
| `explain_requirements` | `school` `family?` | 「考上的要求」逐条 + 风险 + 来源 |
| `build_plan` | `family?` `regions?` `estScore?` `degreePref?` | 三档梯度表 + 每校目标分与风险，落库 |
| `search_resources` | `query` `subject?` | 资料库命中片段（向量优先，关键词兜底） |

#### `GET /api/agent/sessions/:id`

```json
{
  "data": {
    "id": "cls9",
    "stage": "ORIENTATION",
    "slots": { "grade": 2025, "majorCode": "0812" },
    "messages": [
      { "id": "cm1", "role": "assistant", "content": "...", "citations": null, "degraded": false, "createdAt": "..." },
      { "id": "cm2", "role": "user", "content": "...", "createdAt": "..." }
    ]
  }
}
```

---

### 2.3 目标与梯度表

#### `POST /api/goals`

```json
{
  "majorCode": "0812",
  "majorName": "计算机科学与技术",
  "degreeType": "ACADEMIC",
  "examYear": 2028,
  "regions": ["南京", "上海"],
  "estScore": 330
}
```

响应 `201`，返回 Goal 对象（`status: "DRAFT"`）。

若同一学生已有 `DRAFT` 目标，则**覆盖更新**而不是新建（返回 `200`），避免演示时点两次出现两条目标。

#### `GET /api/goals/:id/plan`  ★ 纯规则，断网可用

```json
{
  "data": {
    "goalId": "clg1",
    "generatedAt": "2026-12-14T20:10:00+08:00",
    "estScore": 330,
    "tiers": {
      "REACH": [
        {
          "id": "clp1",
          "schoolCode": "10288",
          "schoolName": "南京理工大学",
          "majorName": "计算机科学与技术",
          "tier": "REACH",
          "retestLine": 355,
          "admitRatio": 4.8,
          "gapScore": -25,
          "gapReason": "近三年复试线均值比你估分高 25 分，主要差在数学一；专业课 408 是你的相对优势，建议把绩点拉到 3.6 以上再冲。",
          "sourceRefs": ["https://yz.chsi.com.cn/..."],
          "isRuleOnly": false
        }
      ],
      "MATCH": [],
      "SAFE": []
    },
    "coverage": { "found": 9, "requested": 9, "missingRegions": [] }
  },
  "meta": { "degraded": false, "source": "mixed" }
}
```

**规则层算法（写在 `lib/rules/plan.ts`，不放进 prompt）：**

```
gap = estScore - max(近三年复试线)
gap >= 10  → SAFE（保）
-10 <= gap < 10 → MATCH（稳）
gap < -10  → REACH（冲）
```

每档取 `admitRatio` 最低的 3 所（竞争最小），同档不足 3 所时从相邻档补，并在 `coverage` 里说明。

若该专业在 `benchmarks` 里一条都查不到 → `422 DATA_NOT_COVERED`，`details` 里给出「目前已覆盖的专业代码列表」。**不要用模型编造院校分数**，这是答辩的致命伤。

#### `POST /api/goals/:id/plan/tasks`

```json
{ "planItemIds": ["clp1", "clp2"], "weeks": 16 }
```

响应 `201`：

```json
{
  "data": {
    "created": 12,
    "tasks": [
      { "id": "clt1", "title": "把绩点从 3.42 拉到 3.6", "kind": "GPA", "priority": 1, "dueDate": "2027-01-10T23:59:59+08:00", "status": "TODO" }
    ]
  },
  "meta": { "degraded": false, "source": "mixed" }
}
```

生成规则：每个 `PlanItem` 产出 4 条任务（GPA / COMPETITION / MATERIAL / INTERNSHIP 各一），截止日按 `weeks` 均分。任务标题由模型写，**数量、类型、截止日由代码定**。

---

### 2.4 任务

#### `GET /api/tasks?status=TODO&dueBefore=2026-12-31&kind=GPA`

```json
{
  "data": {
    "items": [
      {
        "id": "clt1", "title": "把绩点从 3.42 拉到 3.6", "kind": "GPA",
        "priority": 1, "dueDate": "2027-01-10T23:59:59+08:00", "status": "TODO",
        "daysLeft": 27, "logCount": 3,
        "hasDeliverable": false
      }
    ],
    "nextCursor": null
  }
}
```

`daysLeft` 由服务端算，前端不碰日期逻辑——首页状态卡要按它排序。

#### `POST /api/tasks`

```json
{ "title": "背完红宝书 Unit 1-5", "kind": "MATERIAL", "priority": 2, "dueDate": "2026-12-20T23:59:59+08:00" }
```

#### `PATCH /api/tasks/:id`

```json
{ "status": "DONE" }
```

`status` 改为 `DONE` 时服务端自动写 `completedAt`，并**自动补一条 `TaskLog`**（note: "标记完成"）。这样即使学生只点勾不写日志，记录链也不断。

**约束**：无 `Deliverable` 的 `DONE` 任务不进入经历卡（见 2.6）。

#### `POST /api/tasks/:id/logs`

```json
{ "note": "今天做完了 2015-2019 真题，错题集中在级数", "minutes": 90 }
```

---

### 2.5 交付物与证据（产品护城河）

#### `POST /api/tasks/:id/deliverables`

`multipart/form-data`：`file` + `kind` + `title`。

```json
{
  "data": {
    "id": "cld1", "taskId": "clt1", "kind": "报告", "title": "数模校赛论文",
    "fileUrl": "/uploads/2026/12/xxx.pdf",
    "needsEvidence": true,
    "evidenceHint": "请填一位能为你确认的指导老师信息"
  }
}
```

MVP 存本地 `public/uploads/`，限制 20MB，只允许 pdf/jpg/png/zip。

#### `POST /api/deliverables/:id/evidence`

```json
{
  "confirmerName": "王××",
  "confirmerRole": "MENTOR",
  "confirmerContact": "wangxx@njust.edu.cn"
}
```

三条写入规则（**必须写成数据库约束或事务内校验，不能靠前端**）：

1. `confirmerName` 不得等于学生本人 `nickname` → 否则 `409`
2. 同一 `deliverableId` + `confirmerName` 只能有一条 → 唯一索引兜底
3. `confirmedAt` 必须晚于 `deliverable.submittedAt` → 服务端写 `now()`，不接受客户端传时间

---

### 2.6 经历卡

#### `POST /api/cards/generate`

```json
{ "titleHint": "大二上·竞赛与科研", "includeKinds": ["COMPETITION", "RESEARCH"] }
```

响应：

```json
{
  "data": {
    "id": "clc1",
    "title": "大二上·竞赛与科研",
    "summary": "本学期完成 2 项竞赛、1 次课题参与，均取得对方确认。",
    "shareSlug": "a8f3k2",
    "itemCount": 3,
    "skipped": [{ "taskId": "clt7", "reason": "缺少对方确认" }]
  },
  "meta": { "degraded": false, "source": "mixed" }
}
```

**只聚合有 `Evidence` 的任务。**`skipped` 必须返回并展示给用户——这是产品价值观的外化（「我们帮你真的做过，并且有人替你确认」），也是答辩时最有说服力的一屏。

#### `GET /api/cards/:id` 或 `GET /api/cards/s/:slug`

公开可读，无需 token（用于把卡片发给老师/家长）。响应只含卡片内容，不含学生联系方式。

---

### 2.7 信息广场

#### `GET /api/resources?kind=COMPETITION&region=南京&deadlineBefore=2027-03-01&major=0812&limit=20`

```json
{
  "data": {
    "items": [
      {
        "id": "clr1", "kind": "COMPETITION", "title": "全国大学生数学建模竞赛",
        "organizer": "中国工业与应用数学学会", "deadline": "2027-09-05T23:59:59+08:00",
        "daysLeft": 271, "url": "https://...", "tags": ["数学","团队"],
        "region": "全国", "matchReason": "专业匹配 + 你缺团队赛经历"
      }
    ],
    "nextCursor": null
  }
}
```

`matchReason` 可选：有 `majorCode` 时用简单规则拼（专业命中 / 临近截止 / 与当前任务同类型），**不要为这一句调模型**。

---

### 2.8 资料库问答（RAG）

#### `POST /api/kb/query`

请求：

```json
{ "question": "408 的数据结构部分应该先看哪几章？", "majorCode": "0812", "topK": 5 }
```

响应：`text/event-stream`（见第 3 节），`citations` 必带。

**检索实现（不要用 LangChain）：**

```ts
// lib/rag/query.ts
const vec = await embed(question);              // 1024 维
const rows = await prisma.$queryRaw`
  SELECT c.id, c."doc_id", c.content, d.title,
         1 - (c.embedding <=> ${vec}::vector) AS score
  FROM "kb_chunks" c JOIN "kb_docs" d ON d.id = c."doc_id"
  WHERE d."major_code" = ${majorCode} AND c.embedding IS NOT NULL
  ORDER BY c.embedding <=> ${vec}::vector
  LIMIT ${topK}`;
```

- `score < 0.5` 视为未命中 → 走降级：`pg_trgm` 模糊匹配 + 固定提示「资料库暂未覆盖，以下是通用建议」
- Redis 缓存 key：`kb:q:{majorCode}:{sha1(question)}`，TTL 24h。演示时重复提问不会重复烧 token
- 引用必须回传 `chunkId`，前端可跳到原文

---

### 2.9 可查验奖惩（v3.1）

#### `GET /api/records`

返回当前身份的奖惩列表（不含材料二进制，只给元信息与链接）：

```json
{
  "data": {
    "items": [
      {
        "id": "clr1",
        "kind": "AWARD",
        "title": "全国大学生数学建模竞赛 省级二等奖",
        "issuer": "中国工业与应用数学学会",
        "level": "省级",
        "occurredOn": "2025-11-08",
        "certNo": "MCM2025-JS-1837",
        "summary": "三人队，负责建模与论文写作",
        "source": "SELF_UPLOAD",
        "files": [{ "id": "clf1", "fileName": "证书.pdf", "mimeType": "application/pdf", "size": 791, "url": "/api/proofs/7j4ae4…" }]
      }
    ],
    "ready": true,
    "limits": { "maxFiles": 2, "maxFileBytes": 3145728, "maxTotalBytes": 5242880, "mime": ["application/pdf", "image/jpeg", "image/png"] }
  },
  "meta": { "degraded": false, "source": "rule" }
}
```

`ready=false` 表示当前环境还没跑 `student_records` 的迁移，页面显示「暂不可用」而不是 500。

#### `POST /api/records`（`multipart/form-data`）

| 字段 | 必填 | 规则 |
|---|---|---|
| `kind` | 是 | `AWARD` / `PENALTY` |
| `title` | 是 | ≤ 80 字 |
| `issuer` / `level` / `certNo` / `summary` | 否 | ≤ 60 / 枚举 / ≤ 40 / ≤ 300 字 |
| `occurredOn` | 否 | `YYYY-MM-DD`，不得晚于今天（未来日期 400） |
| `files` | **是** | PDF / JPG / PNG，最多 2 份，单份 ≤ 3MB，合计 ≤ 5MB |

材料直接写 `record_files.data`（BYTEA），不落磁盘 —— 线上是只读文件系统，写 `public/uploads` 会 500。
每条材料生成 28 位随机 `fileKey`，用于公开查验。

#### `GET /api/proofs/:key`

免登录（卡片是分享出去的，验材料不该先注册）。只回二进制 + `Content-Type` / `Content-Disposition: inline`，
不做 HTML 渲染，带 `X-Content-Type-Options: nosniff`；记录删除后级联失效（404）。

#### 为什么奖惩不进 `items`

`items` 的语义是「有交付物 + 有对方确认」，`records` 的语义是「本人上传的材料」。
两者可信度不同，接口与界面都分开返回、分开标注（`recordsNote` 明写「待回访核验」），
不合并成一个数组，避免把最弱的证据标成最强的。

### 2.10 奖惩一键导出（v3.2）

#### `GET /api/records/export`

| 参数 | 默认 | 说明 |
|---|---|---|
| `format` | `html` | `html` = A4 打印版；`md` = Markdown |
| `print` | — | `1`：页面加载后自动弹打印框（「一键导出」按钮走这条） |
| `download` | — | `1`：改用 `Content-Disposition: attachment` 下载 |

返回的不是 JSON，而是文档本身（`text/html` 或 `text/markdown`）。响应头固定带：

```
Cache-Control: private, no-store      ← 含姓名与联系方式，不进共享缓存
X-Robots-Tag: noindex                 ← 不被收录
X-Content-Type-Options: nosniff
Content-Disposition: inline; filename="records.html"; filename*=UTF-8''奖惩一览-张三-20261210.html
```

文档结构（HTML 版）：

```
奖惩情况一览                       ← 标题
信息表：姓名 / 学校 / 年级 / 专业 / 联系方式 / 导出时间
概　览：概述 + 条数 / 级别分布 + 概述来源（助手 or 规则）
一、获奖与荣誉（N 条）              ← 每条：序号、名称、待回访核验角标、级别·单位·时间·编号、说明、材料链接
二、处分与通报（N 条）
页脚：可信度说明 / 用途说明（含联系方式，勿公开） / 生成信息
```

| 情况 | 行为 |
|---|---|
| 没有记录 | 200，概览写「还没有录入奖惩记录。」，两个分区写「无。」 |
| 公司账号 | 400 `INVALID_ARGUMENT` |
| 未登录 | 401（中间件拦） |
| 奖惩表未迁移 | 503 `UNSUPPORTED` |
| 有模型 Key 且概述过事实校验 | 概览由助手写，页脚标「概述由助手根据下列条目生成」 |
| 无 Key / 超时 / 数字或级别对不上条目 | 回退规则统计，页脚标「概述由规则按条目统计生成」 |

#### 为什么不直接返回 PDF

Serverless 里渲染中文 PDF 要么装 puppeteer（几十 MB、冷启动十几秒），要么塞字体包，都会把部署搞脆。
A4 版心（`@page { size:A4 }`）+ `@media print` 交给浏览器，用户「另存为 PDF」得到的就是矢量 PDF，
字可选、可复制，也不会出现中文乱码。

#### 排版实现

`lib/records-export.ts` 是纯函数（不 import prisma、不读 headers）：`statsOf` → `ruleOverview` →
`buildExportModel` → `renderExportHtml` / `renderExportMarkdown`。
标题、日期、编号一律做 HTML 转义；条目与材料链接原样输出，不做措辞加工。

`lib/records-ai.ts` 只产出「概述 + 递交提醒」，并在返回后校验：
数字必须出现在事实集合（条数、级别计数、条目日期）里，出现的级别词必须确有对应条目，否则整段丢弃。

---

## 3. SSE 流式协议

`POST /api/agent/sessions/:id/messages` 与 `/api/kb/query` 都用这个协议。

```
event: token
data: {"delta":"先看"}

event: token
data: {"delta":"第 6 章"}

event: citation
data: {"docId":"kd1","chunkId":"kc12","title":"408 复习指南","snippet":"树与二叉树……"}

event: done
data: {
  "messageId": "cm9",
  "degraded": false,
  "modelUsed": "glm-4.7-flash",
  "latencyMs": 1840,
  "trace": ["读了你的档案", "比了 2 所学校"],
  "planReady": false,
  "goalId": null,
  "quickReplies": ["大一", "大二", "大三", "大四"],
  "unverified": []
}
```

- `trace`：本轮按顺序调过哪些工具，前端直接显示成一行「它做了：…」，也随消息落库（`agent_messages.tool_calls`）。
- `unverified`：回答里出现、但工具数据里没有的分数。非空表示这段是推的，正文末尾会附一句提醒。
- `modelUsed` 为 `null` + `degraded: true` 表示全程规则引擎（没配 Key 或模型超时），前端必须显示「规则模式」。
- `modelUsed` 取自 `LLM_MODEL`，兜底默认是 `deepseek-flash`。模型名必须是官方在列的：DeepSeek 现在只有 `deepseek-flash` / `deepseek-v4-pro`（`deepseek-chat` 仍被当作兼容别名映射到 flash，实测 200，但不在文档中，随时可能失效；`deepseek-reasoner` 已不再单独提供）。填了不存在的名字会被判 400 并静默降级（`degraded: true`），表现为「配了 Key 却还是规则模式」。

错误时：

```
event: error
data: {"code":"MODEL_TIMEOUT","message":"模型响应超时","fallback":true}
```

`fallback: true` 表示服务端已产出规则版回答，前端应把 `degraded` 角标打开而不是报错弹窗。

**实现要点：**

- 用 `ReadableStream` + `text/event-stream`，不要用第三方 SDK 的 helper
- 每 15 秒发一次 `: ping` 注释行，防代理超时断流
- 模型调用包一层 `AbortController`：单轮问答 20 秒、导出概述 8 秒；超时即降级到规则引擎，不报错
- 服务端在流结束后才写库，避免半截消息

---

## 4. 规则层 / 模型层 契约（最重要的一张表）

答辩时老师一定会问「哪些是大模型做的」。这张表就是答案，也可以直接放进 PPT。

| 能力 | 由谁做 | 关掉模型后 | 代码位置 |
|---|---|---|---|
| 梯度分档（冲/稳/保） | 规则 | ✅ 正常 | `lib/rules/plan.ts` |
| gapScore 计算 | 规则 | ✅ 正常 | 同上 |
| 槽位是否齐 | 规则 | ✅ 正常 | `lib/rules/slots.ts` |
| 任务数量/类型/截止日 | 规则 | ✅ 正常 | `lib/rules/tasks.ts` |
| 首页该显示哪个按钮 | 规则 | ✅ 正常 | `lib/rules/state.ts` |
| 经历卡聚合范围 | 规则 | ✅ 正常 | `lib/rules/card.ts` |
| 问学生哪个问题 | 模型 | ⚠️ 退化为固定问卷 | `prompts/orientation.ts` |
| gapReason 措辞 | 模型 | ⚠️ 退化为模板句 | `prompts/explain.ts` |
| 任务标题措辞 | 模型 | ⚠️ 退化为「完成XX」 | `prompts/tasks.ts` |
| 资料库问答 | 模型+RAG | ⚠️ 退化为片段直出 | `lib/rag/` |
| 信息广场 matchReason | 规则拼句 | ✅ 正常 | `lib/rules/resource.ts` |

**一句话总结**：判断全在代码里，模型只负责把判断讲成人话。这样 `meta.degraded` 才有意义，MVP 才敢在一周内交付。

---

## 5. API ↔ 数据模型映射

| 端点 | 主要读写 |
|---|---|
| `/api/profile` | `Student` |
| `/api/agent/sessions/*` | `AgentSession`、`AgentMessage`（读 `Goal`、`Benchmark`） |
| `/api/goals` | `Goal` |
| `/api/goals/:id/plan` | 读 `Benchmark` → 写 `PlanItem` |
| `/api/goals/:id/plan/tasks` | 读 `PlanItem` → 写 `Task` |
| `/api/tasks` | `Task`、`TaskLog` |
| `/api/tasks/:id/deliverables` | `Deliverable` |
| `/api/deliverables/:id/evidence` | `Evidence` |
| `/api/resources` | `Resource` |
| `/api/kb/query` | 读 `KbChunk`+`KbDoc`，写 `AgentMessage`（stage=QA 时） |
| `/api/cards/*` | 读 `Task`+`Deliverable`+`Evidence` → 写 `ExperienceCard` |

---

## 6. 目录结构（直接建，不要另发明）

```
app/
  (student)/
    page.tsx                  首页状态卡
    chat/page.tsx             定方向对话
    plan/page.tsx             梯度表
    tasks/page.tsx            任务板
    square/page.tsx           信息广场
    kb/page.tsx               资料库问答
    card/[id]/page.tsx        经历卡
  api/
    profile/route.ts
    agent/sessions/route.ts
    agent/sessions/[id]/route.ts
    agent/sessions/[id]/messages/route.ts
    goals/route.ts
    goals/[id]/plan/route.ts
    goals/[id]/plan/tasks/route.ts
    tasks/route.ts
    tasks/[id]/route.ts
    tasks/[id]/logs/route.ts
    tasks/[id]/deliverables/route.ts
    deliverables/[id]/evidence/route.ts
    resources/route.ts
    kb/query/route.ts
    cards/generate/route.ts
    cards/[id]/route.ts
lib/
  db.ts            Prisma 单例
  auth.ts          getStudent(req)
  rules/           plan.ts slots.ts tasks.ts state.ts card.ts resource.ts
  rag/             embed.ts query.ts chunk.ts
  llm/             client.ts degrade.ts
  api.ts           ok() / fail() / sse()
prompts/           orientation.ts explain.ts tasks.ts qa.ts
prisma/            schema.prisma setup-vector.sql seed.ts
```

七个页面，对应会议上说的「界面精简，复合功能折叠到二级」。

---

## 7. 四条冒烟测试（写进 `scripts/smoke.ts`，答辩前必跑）

1. **主链路**：新建 token → 建会话 → 四轮对话补齐槽位 → 拿到 9 条梯度表 → 生成 12 条任务 → 勾完 1 条 → 上传 1 个交付物 → 填 1 条证据 → 生成经历卡 → 卡片含 1 条记录、`skipped` 含其余。
2. **降级**：把 `LLM_API_KEY` 置空重启 → 重跑第 1 条 → 全流程仍通，所有响应 `degraded: true`，梯度表数值与联网时**完全一致**。
3. **规则不漂移**：同一 `estScore` 连跑 5 次梯度表，`tier` 与 `gapScore` 必须完全相同（证明模型没参与分档）。
4. **数据来源**：随机抽 3 条 `PlanItem`，`sourceRefs` 全部非空且能打开。

第 2 条和第 3 条是「可审计、可降级」这两个词的实证，演示时现场跑给老师看，比讲十页 PPT 有用。

---

## 8. 明确不做（写进文档，别偷偷做）

- ❌ 注册登录、短信验证、找回密码
- ❌ 支付、抽成、订单、发票
- ❌ 学长辅导撮合、企业实习对接
- ❌ 多专业并行（MVP 只做 1 个专业代码的数据）
- ❌ 后台管理系统（种子数据用 `prisma/seed.ts` 灌）
- ❌ 消息推送、邮件通知
- ❌ 移动端 App / 小程序（只做响应式 Web，手机竖屏优先）

加一条容易忽略的：**不做真实爬虫**。信息广场和基准库都用人工整理的种子数据 + `source` 字段标注来源，答辩时主动说明「数据来源为公开信息人工整理」，比被问出来强。
