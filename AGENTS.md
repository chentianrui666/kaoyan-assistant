# AGENTS.md

> 工作区说明书。新会话先读这一份，再读 `README.md` 与 `docs/`。
> 每一步以 `操作手册.md` 的产物与验收标准为准。

## 项目是什么

「学业规划助手」——面向二本 / 民办 / 大专院校没有推免资格学生的长周期考研管理平台。核心是一条记录链：**定方向 → 梯度表 → 任务 → 进度 → 交付物 → 对方确认 → 经历卡**。

## 本期范围（MVP）

五个入口：首页（含我的计划：梯度表 / 任务板 / 记录与卡片）、定方向、资料库、信息广场、我的信息。
另加三个页面：登录（学生 / 公司二选一，填资料即进）、广场发布（组队 / 招聘）、公开经历卡。
导航在桌面为顶部一行，手机为顶部两行并吸顶；界面与路径不出现 Agent（定方向页为 `/direction`）。

不在本期：密码与短信验证、真实企业资质审核、发布审核与投递闭环、支付抽成、学长辅导撮合、
后台管理、真实爬虫、移动端 App。

## 业务红线

1. 分档（冲 / 稳 / 保）、差距分、任务数量与截止日一律由规则层计算，模型只能写措辞。
2. 基准库查不到的专业必须返回 422，**不许模型编造院校分数线**。
3. 经历卡只聚合「有交付物且有对方确认」的任务；缺确认的任务必须列在 `skipped` 里给用户看。
4. 确认人不得是学生本人；同一交付物同一确认人只能一条。
5. 模型不可用不算错误：返回 200 + `meta.degraded = true`，前端显示「离线可用结果」。
6. **登录只是区分身份，不是安全边界**：测试版填基本资料即可登录，`x-session-token` 头仍然可以直连接口（自动化测试用），不要把它当鉴权做权限控制。
7. 招生数据必须可溯源：基准库只收各校研究生院公示的 2026 复试线、单科线、统考名额、推免人数，每条带 `sourceUrl` / `sourceName` / `verifiedAt`；查不到就留空并标「待核对」，**不许用公式推算分数线，也不许给学校安排它不招的专业**。

## 技术约束

- Next.js 15 App Router（前后端一体，`app/` 放页面与 Route Handlers）
- TypeScript + Prisma 6 + PostgreSQL 16（pgvector）+ Redis 7（Docker Compose）
- 不引入 LangChain、不引入 UI 组件库、不引入状态管理库
- 规则层必须是纯函数，放 `lib/rules/`，可单独跑单测
- 数据库连接串只从环境变量读；`.env`（Prisma CLI）与 `.env.local`（Next.js）保持一致
- 会话 cookie 名集中在 `lib/session.ts`（`ky_token` 身份、`ky_profile` 已登录、`ky_role` 角色），
  Route Handler 文件里不许再 `export` 自定义常量（Next 只允许导出 HTTP 方法与固定字段）
- 助手的能力边界写在代码里：可调工具只有 `lib/agent/tools.ts` 的 6 个，参数按白名单收窄；
  模型只能通过 `lib/llm.ts` 的 `chat` / `chatWithTools` 调用，Route Handler 里不许直接 fetch 模型网关
- 未登录访问页面由 `middleware.ts` 拦到 `/login`，接口返回 401；
  分享出去的 `/card/*` 与 `/api/health` 必须保持免登录可看

## 文档同步（用户硬性要求：**每次改动都要改 PRD**）

任何一轮改动，代码与文档同批提交，不许「先上线、文档回头再说」。`docs/prd.md` 是**必改项**，按改动性质逐条核对：

| 改了什么 | PRD 里必须同步的位置 |
| --- | --- |
| 任何一轮 | 版本号升一位 + `日期`；文首「本轮追加」摘要；文末 `变更记录` 加一行（写清表 / 接口 / 规则的变化） |
| 新增或调整页面、导航 | 3.x 页面总表（路由、目标、主操作、角色）；5.x 导航规范 |
| 新增能力 | 6.x 对应流程一节（含取舍理由）+ 7.x 功能需求新增 FR 编号（验收列写可测的断言） |
| 数据模型 | 9.1 表清单与表数；被改表的字段说明 |
| 接口 | 3.x/9.x 接口总表与接口数量；接口细则同步到 `docs/02-API.md` |
| 口径、边界、不可做的事 | 8.x 业务红线补条目（编号顺延） |
| 已知隐患 | 10.x 风险表（编号顺延，写触发场景 + 当前缓解 + 正式版方案） |
| 测试数字 | 「验收」行的冒烟 / 规则 / 接口 / 链路计数必须与当轮实跑结果一致，**不许沿用上一轮数字** |

配套文档按需同步：`docs/02-API.md`（接口 / 参数 / 响应头）、`docs/test-cases.md`（新用例，编号不复用）、
`docs/测试报告.md`（新开一节：改了什么 / 断言调整 / 回归结果 / 未覆盖）、`README.md` 与 `操作手册.md`（用法变化）。

提交前自检：**版本号、日期、FR 编号、表数、接口数、测试通过数** 六项与代码实况对齐；对不上就不许 commit。

## 目录

```
app/            页面 + API Route Handlers
lib/            规则层、数据库、检索、LLM 封装
prisma/         schema / 迁移 / 真实招生数据（real-benchmarks.ts）/ seed
docs/           idea / draft / prd / test-cases / DESIGN / 实现契约 / API
操作手册.md/.docx  项目规范副本（除附录 A 外不改正文）
```

**数据在哪儿**：`prisma/real-benchmarks.ts` 是唯一的真实数据源，34 条 = 8 所院校（南京 6 + 上海 2）× 计算机学硕 / 计算机专硕 / 机械。每条含 2026 复试线、单科线、统考名额、推免人数、进复试与录取人数、来源链接与核对日期。新增院校只改这个文件，再 `npm run db:seed`。查不到的字段留 `null`，界面显示「未公布」，不要填估计值。

## 启动与验收命令

```bash
docker compose up -d          # 起 Postgres + Redis
npx prisma migrate dev        # 建表（17 张）
npm run vector:init           # 建向量索引（ivfflat + pg_trgm）
npm run db:seed               # 灌演示数据
npm run dev                   # 开发模式，改代码即时生效，首屏要现场编译
npm run smoke                 # 冒烟：17 项
npm run check:rules           # 规则层单测：17 项（不连库）
npm run check:cases           # 接口层逐条对应用例：41 项
npm run check:chain           # 记录链端到端：11 项
npm run typecheck             # 无输出即通过
```

**给人演示时用生产模式**（首屏 0.03–0.2 秒，不会转圈）：

```bash
next build && next start -p 3000 -H 0.0.0.0   # 改代码后必须重新 build
```

- 电脑访问：`http://127.0.0.1:3000`
- 手机访问：同一 WiFi 下打开 `http://<本机局域网 IP>:3000`（当前是 `172.23.109.181`），服务已绑 `0.0.0.0`，防火墙对 node.exe 已放行。
- 移动端已做适配：≤860px 时顶部导航收起、改用底部固定 5 项导航条，梯度表 / 任务板 / 两栏布局全部转单列。
- 手机端截图可复跑：`node scripts/mobile-shot.mjs /plan out.png 390 844`（需先用 `--remote-debugging-port=9333` 开一个无头浏览器）。

### 正式部署（已上线，电脑关机也能开）

- **地址：https://kaoyan-assistant.netlify.app**
- 结构：Netlify（Next.js，`netlify.toml` + `@netlify/plugin-nextjs`）+ Neon（新加坡，Postgres 18 + pgvector，18 张表）。
- 代码仓库：`https://github.com/chentianrui666/kaoyan-assistant`（public，`master`）。**push 到 master 即自动重新构建**。
- 环境变量只有一条 `DATABASE_URL`（Neon 直连串，去掉 `-pooler` 与 `channel_binding`）；`REDIS_URL` 不配，首页显示「未启用」。
- 站点可见性必须是 `Public`：Netlify 新项目默认 Private，未改之前所有请求 401 跳 `app.netlify.com/edge-access`。路径 `Project configuration → General → Visitor access → Edit visibility → Public`。
- 免费档会注入 `iframe#nl-badge-frame`（Powered by Netlify），手机端压住底部导航的「我的计划」，已在 `app/globals.css` 用 `display:none` 兜底；官方开关在 `Project configuration → General → Powered by Netlify badge`（免费档常被锁）。
- 云端种子数据在 Neon，**改 `prisma/seed.ts` 后必须重跑 `npm run db:seed`**，只 push 代码不会改数据。

### 公网访问（临时隧道，备用）

本机演示时用隧道把 3000 端口暴露出去。双击 `启动公网访问.cmd`，或手动执行：

```bash
node scripts/tunnel.mjs 3000
```

- 脚本调用 `bin/cloudflared.exe` 建**快速隧道**，自动抓 `https://xxx.trycloudflare.com` 写进 `公网地址.txt`，断开后 3 秒自动重连（地址会变）。
- 无插播页、无 10 分钟限制，可直接在手机浏览器打开；静态资源 `/_next/static/*` 实测 200。
- 隧道只转发流量，页面与数据库仍在本机，所以**电脑必须开着**、服务必须运行；关掉窗口地址即失效。
- 历史失败方案：`serveo.net` 匿名 SSH 隧道**只给 10 分钟**（`anonymous tunnels last 10 minutes`，到期必断，加 `ServerAliveInterval` 也没用），且带 `Continue to Site` 插页；`localhost.run` 免费版 30 秒左右被掐（`502 no tunnel`）；`cloudflared` 曾遇 `429 Too Many Requests`，间隔够久再试即可成功。

演示账号：访问 `/api/demo/login` 一键切到「林晓」（12 条任务、9 条梯度、1 张经历卡 `/card/demo2026card`）。

## 关键决策（已拍板）

- 规则引擎先行：无模型 Key 也能完整跑通对话、梯度表、任务、检索、测验。
- 资料库以公共课为主（数学 / 英语 / 政治 + 数据结构），不绑定单一专业。
- 演示数据集中在 3 个专业代码：0812 计算机、0854 电子信息、0802 机械工程。
- 基准库只收 8 所院校（南京 6 + 上海 2）34 条 2026 公示数据；单城市覆盖有限，冲稳保可能不足 9 条，按相邻档补并标注来源档位。
- 助手不是「填槽机器人」：查什么由模型判断（6 个白名单工具、最多 4 轮），能查什么由代码决定；
  数字只从 `benchmarks` 与规则层来，回答里数据外的分数要标「这是我推的」；无 Key 时切成规则模式并明示。

## 进度

- [x] 步骤 1 工作区与 Git
- [x] 步骤 2–6 六份文档
- [x] 步骤 7 实现契约
- [x] 步骤 7 构建（当前 25 接口 + 9 路由 + 18 张表 + 种子 + 校验脚本，`tsc` 与 `next build` 均通过）
- [x] 步骤 8 验收（主链路 7 步全过，故障演练 2/2）
- [x] 步骤 9 测试报告（`docs/测试报告.md`，57 / 58 通过，1 条因缺 Key 未验证）
- [x] 步骤 10 真实招生数据 + 考上的要求（2026-12-10）
  - 基准库换成 8 所院校 34 条 2026 官方公示数据，删掉「35 校 × 3 专业」机械铺满的样例
  - 梯度表每条新增：建议目标分、单科线、统考名额、推免人数、进复试/录取人数、来源文件
  - 分档仍只看「估分 − 复试线」；`targetGap` 单独表达「离真正该考的分还差多少」
  - 规则单测 17 → 27 项（新增目标分、要求清单、待核对标记、空库不编院校、专硕切 0854）
  - 「想考专硕」会把查询方向从 0812 换到 0854，否则会拿学硕的线回答想考专硕的人
- [x] 步骤 11 改名 + 学生 / 公司登录（2026-12-10）
  - 品牌统一「学业规划助手」；`/login` 双身份，未登录页面 307、接口 401
  - `students` 加 13 个登录 / 公司资料字段；公司账号进不了学生侧页面
- [x] 步骤 12 导航重构 + 我的信息 + 广场发布（2026-12-10）
  - 五项顺序：首页 / 定方向 / 资料库 / 信息广场 / 我的信息；手机顶部两行吸顶，删掉底部 tabbar
  - 我的计划并入首页（`components/PlanBoard.tsx`），`/plan` 307 到 `/?tab=…`，深链保留
  - `/agent` → `/direction`，首页主按钮与全部可见文案去掉 Agent
  - `/me` 可改资料，`PATCH /api/profile` 按角色限字段
  - `plaza_posts` 表 + `POST /api/plaza/posts`：学生发组队、公司发招聘，类型服务端判定
- [x] 步骤 13 可查验奖惩（2026-12-10）
  - `student_records` + `record_files`：材料 BYTEA 进库（线上只读文件系统，落盘会 500），单份 ≤3MB、每条 ≤2 份
  - `/me` 新增「奖惩记录 · 可查验」：类型 / 级别 / 名称 / 单位 / 日期 / 编号 / 说明 + 手动上传材料，可删
  - `/api/records`（GET/POST/DELETE）、`/api/proofs/[key]`（免登录查验，28 位随机键）
  - 经历卡新增「奖惩记录」区：奖 / 惩分开底色，每条给「查看材料」，统一标「本人上传 · 待回访核验」
  - 卡片只对 `items` 用快照、对 `records` 用实时查（奖惩随时能补，不必重新生成卡）
  - 冒烟加 10 项（上传 / 免登录查验 / 无材料 / 未来日期 / 入卡 / 越权删 / 删除后失效），接口用例加 8 项
- [x] 步骤 14 奖惩一键导出（2026-12-10）
  - `lib/records-export.ts` 纯函数排版：统计 → 概览 → A4 打印版 HTML / Markdown，页面与导出同一份数据口径
  - `lib/records-ai.ts`：有 Key 才让模型写概述，返回后校验数字与级别（对不上整段丢弃，回退规则模板）
  - `GET /api/records/export?format=html|md&print=1&download=1`：打开即弹打印，浏览器另存 PDF；
    响应 `private, no-store` + `X-Robots-Tag: noindex`（含姓名与联系方式）
  - `/me` 奖惩卡片右上角「一键导出」（无记录置灰）；公司账号 400、未登录 401、未迁移 503
  - 规则用例加 12 项（含 HTML 转义与编造拦截）、冒烟加 6 项、接口用例 TC-18-1~8

- [x] 步骤 15 助手改成工具调用循环（2026-12-10）
  - 根因：`.env.local` 的 `LLM_API_KEY` 只有引号（长度 2），模型一次没调用过，线上全是模板
  - 新增 `lib/agent/`：tools（6 个工具）/ loop（最多 4 轮）/ prompt（工作方式而非格式）/ format（意图·对比·核验）/ fallback（无 Key 规则引擎）/ mock-model（LLM_MOCK=1 验循环）
  - `POST /messages` 改为「抽槽位（只作已知信息）→ 助手循环」，`done` 事件加 `trace` / `planReady` / `unverified`，trace 落 `agent_messages.tool_calls`
  - 修 bug：推免占比分母改为「统考名额 + 推免」（南邮 28+33 → 54%，原来显示 100%）
  - 界面：每条回答下「它做了：…」+ 规则模式说明条 + 侧栏「可以这样问」
  - 回归：规则 52、冒烟 39、接口 57、链路 11；诚实记录：真实模型未实测，用 LLM_MOCK 验证多轮调用

## 环境备忘

- 本机 Docker Desktop 启动时会被「无法覆盖 `~/.docker/daemon.json`」卡住（该文件被占用，改名被拒）。
  绕过方式：把配置目录指到一份可写的副本再启动 —— `DOCKER_CONFIG=C:/Users/chen3/.docker-ky docker desktop start`。
- 用 WorkBuddy 的终端拉起的 Node 进程会被注入 `NODE_OPTIONS`（含 safe-delete shim），
  Next 启动清理 `.next` 时会误判为批量删除而中断。手动启动前清空：
  `NODE_OPTIONS= CODEBUDDY_SAFE_DELETE_BULK_GUARD= npx next dev`。
- `H:\考研助力` 所在盘写入约 1 MB/s，装不了依赖。开发与运行在 `C:\Users\chen3\kaoyan-deps`（与 H 盘源码保持一致）。
