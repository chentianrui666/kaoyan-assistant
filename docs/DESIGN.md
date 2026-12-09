# DESIGN.md（简版）

> 一页技术设计。接口细节见 `docs/02-API.md`，数据表细节见 `prisma/schema.prisma`。

## 1. 技术选型

| 层 | 选型 | 为什么 | 明确不用 |
| --- | --- | --- | --- |
| 前端 | Next.js 15 App Router + React 19 + Tailwind 3 | 一个仓库同时放页面与接口，Route Handler 就是 REST 后端 | 不用 UI 组件库、不用状态管理库 |
| 后端 | TypeScript + Route Handlers（REST） | 与前端同语言，类型共享，部署简单 | 不写 Express 二次封装 |
| 数据库 | PostgreSQL 16 + pgvector（Docker） | 关系数据与向量放一处，少一个组件 | 不用 Supabase / 云库（本期单机） |
| 缓存 | Redis 7（Docker） | 会话槽位、检索结果缓存；限流计数 | 不用内存 Map 冒充 |
| ORM | Prisma 6 | 迁移与类型生成省事；向量列用 `Unsupported` + 原生 SQL | 不手写连接池 |
| 模型 | OpenAI 兼容 HTTP 接口（可选） | 只做措辞；没 Key 自动降级 | 不用 LangChain、不引 SDK |
| 检索 | pgvector 余弦 + 关键词兜底 | 有 Key 走向量，没 Key 走片段匹配 | 不用外部向量库 |

**依赖清单（生产 6 个）**：`next` `react` `react-dom` `@prisma/client` `ioredis` `zod`。

## 2. 目录结构

```
app/
  layout.tsx  globals.css
  page.tsx                首页：状态卡 + 唯一下一步
  agent/page.tsx          Agent 定方向对话
  plaza/page.tsx          信息广场
  library/page.tsx        资料库问答 + 模拟测验
  plan/page.tsx           梯度表 + 任务板 + 经历卡
  card/[slug]/page.tsx    经历卡公开页
  api/                    Route Handlers（见第 3 节）
components/               AppShell、卡片、对话气泡、看板等展示组件
lib/
  db.ts  redis.ts  health.ts
  auth.ts                 从 cookie / 头取学生
  api.ts                  ok / fail / sse 统一响应
  llm.ts                  可选模型调用，失败即降级
  retrieval.ts            资料检索（向量 / 关键词）
  rules/                  plan.ts slots.ts tasks.ts state.ts card.ts resource.ts
prisma/                   schema.prisma  initdb/  seed.ts
scripts/smoke.ts          四条冒烟测试
docs/                     六份文档 + API
```

说明：手册默认 `backend/` + `frontend/` 双目录，本项目按第 16 章换工程化栈，前后端合并在 `app/`，规则层独立在 `lib/rules/`，等价于后端；此偏离已记入实现契约。

## 3. 接口（18 个，详见 02-API.md）

| # | 方法 | 路径 | 说明 |
| --- | --- | --- | --- |
| 1 | GET | `/api/profile` | 读档案 + 完整度 |
| 2 | PATCH | `/api/profile` | 补专业 / 年级 / 绩点 |
| 3 | POST | `/api/agent/sessions` | 新建对话，返回开场问题 |
| 4 | POST | `/api/agent/sessions/:id/messages` | 发消息（SSE 流式） |
| 5 | GET | `/api/agent/sessions/:id` | 拉历史 |
| 6 | POST | `/api/goals` | 建 / 改目标 |
| 7 | GET | `/api/goals/:id/plan` | 梯度表（纯规则） |
| 8 | POST | `/api/goals/:id/plan/tasks` | 拆任务 |
| 9 | GET | `/api/tasks` | 任务列表 |
| 10 | POST | `/api/tasks` | 自建任务 |
| 11 | PATCH | `/api/tasks/:id` | 改状态 / 截止日 |
| 12 | POST | `/api/tasks/:id/logs` | 记进度 |
| 13 | POST | `/api/tasks/:id/deliverables` | 传交付物 |
| 14 | POST | `/api/deliverables/:id/evidence` | 对方确认 |
| 15 | GET | `/api/resources` | 信息广场 |
| 16 | POST | `/api/kb/query` | 资料库问答（SSE） |
| 17 | POST | `/api/cards/generate` | 生成经历卡 |
| 18 | GET | `/api/cards/:slug` | 读经历卡（公开） |

补充两个非产品接口：`GET /api/health`（自检）、`GET /api/demo/login`（切演示账号）。
测验用 `GET /api/quiz?subject=` 与 `POST /api/quiz/attempt`。

统一响应：`{ data, meta: { requestId, degraded, source } }`；错误 `{ error: { code, message, details } }`。

## 4. 数据表

17 张，分五组（字段与注释见 `prisma/schema.prisma`）：

| 组 | 表 | 用途 |
| --- | --- | --- |
| 学生与目标 | students / semester_gpas / goals / plan_items / benchmarks | 档案、目标、梯度表、院校基准库 |
| 记录链 | tasks / task_logs / deliverables / evidences / experience_cards | 任务、进度、交付物、确认、经历卡 |
| 信息广场 | resources | 赛事 / 科研 / 实习 |
| 资料库 | kb_docs / kb_chunks / quiz_items / quiz_attempts | 文档、切片（vector 1024）、题库、作答 |
| 对话 | agent_sessions / agent_messages | 会话、消息（含引用与降级标记） |

种子数据：3 个专业代码 × 20 所院校（演示样例，`verified_at` 为空表示未核对）、30 条信息广场、12 篇公共课资料（≈45 个切片）、14 道测验题、1 个演示账号（目标 + 12 条任务 + 2 条已确认交付物）。

## 5. 视觉规范

| 项 | 值 |
| --- | --- |
| 底色 | `--paper #fbfbf8`，卡片 `#ffffff`，描边 `#e5e8e4` |
| 主色 | `--brand #2d6a4f`（墨绿，用于主按钮、链接、进行中） |
| 辅助 | 冲 `#c2410c`（暖橙）/ 稳 `#2d6a4f`（墨绿）/ 保 `#0f766e`（青） |
| 状态 | 涨 / 正差 `#b3261e` 红，跌 / 负差 `#2d6a4f` 绿（国内习惯） |
| 字体 | 系统字体栈；标题 20–22px 中等字重，正文 14px，辅助 12px |
| 行高 | 正文 1.7，长段落最大宽度 68 字符 |
| 圆角 | 卡片 14px，按钮 10px，标签 6px |
| 间距 | 4 的倍数；页面左右 20px，区块间距 24px |
| 组件 | 按钮（主 / 次 / 文字三档）、标签、状态点、气泡、看板列、抽屉 |
| 布局 | 顶部导航 + 单列内容（最大 960px）；任务板四列横向滚动 |
| 交互 | 主按钮只有一个；危险操作二次确认；所有异步给骨架或文案，不用转圈超过 1 秒 |

## 6. 降级与判断边界

判断（分档、差距分、任务数量与截止日、首页动作、卡片聚合）全在 `lib/rules/`，模型只写 `gapReason`、任务标题、对话措辞、问答句子。无 Key 时这些字段用模板生成，数值完全一致——这是「可审计」的可验证实现。
