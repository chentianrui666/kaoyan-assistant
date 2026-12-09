# AGENTS.md

> 工作区说明书。新会话先读这一份，再读 `README.md` 与 `docs/`。
> 每一步以 `操作手册.md` 的产物与验收标准为准。

## 项目是什么

「研途 · 考研助手」——面向二本 / 民办 / 大专院校没有推免资格学生的长周期考研管理平台。核心是一条记录链：**定方向 → 梯度表 → 任务 → 进度 → 交付物 → 对方确认 → 经历卡**。

## 本期范围（MVP）

五个页面：首页状态卡、Agent 定方向、信息广场、资料库问答与测验、任务板与经历卡。

不在本期：注册登录、支付抽成、学长辅导撮合、企业实习对接、后台管理、真实爬虫、移动端 App。

## 业务红线

1. 分档（冲 / 稳 / 保）、差距分、任务数量与截止日一律由规则层计算，模型只能写措辞。
2. 基准库查不到的专业必须返回 422，**不许模型编造院校分数线**。
3. 经历卡只聚合「有交付物且有对方确认」的任务；缺确认的任务必须列在 `skipped` 里给用户看。
4. 确认人不得是学生本人；同一交付物同一确认人只能一条。
5. 模型不可用不算错误：返回 200 + `meta.degraded = true`，前端显示「离线可用结果」。
6. 所有院校分数都是**演示样例数据**，界面必须标注「待核对」，演示时主动说明来源。

## 技术约束

- Next.js 15 App Router（前后端一体，`app/` 放页面与 Route Handlers）
- TypeScript + Prisma 6 + PostgreSQL 16（pgvector）+ Redis 7（Docker Compose）
- 不引入 LangChain、不引入 UI 组件库、不引入状态管理库
- 规则层必须是纯函数，放 `lib/rules/`，可单独跑单测
- 数据库连接串只从环境变量读；`.env`（Prisma CLI）与 `.env.local`（Next.js）保持一致

## 目录

```
app/            页面 + API Route Handlers
lib/            规则层、数据库、检索、LLM 封装
prisma/         schema / 初始化 SQL / seed
docs/           idea / draft / prd / test-cases / DESIGN / 实现契约 / API
操作手册.md/.docx  项目规范副本（除附录 A 外不改正文）
```

## 启动与验收命令

```bash
docker compose up -d          # 起 Postgres + Redis
npx prisma migrate dev        # 建表
npm run vector:init           # 建向量索引
npm run db:seed               # 灌演示数据
npm run dev                   # http://localhost:3000
npm run smoke                 # 四条冒烟测试
```

## 关键决策（已拍板）

- 规则引擎先行：无模型 Key 也能完整跑通对话、梯度表、任务、检索、测验。
- 资料库以公共课为主（数学 / 英语 / 政治 + 数据结构），不绑定单一专业。
- 演示数据集中在 3 个专业代码：0812 计算机、0854 电子信息、0802 机械工程。

## 进度

- [x] 步骤 1 工作区与 Git
- [x] 步骤 2–6 六份文档
- [x] 步骤 7 实现契约
- [ ] 步骤 7 构建（进行中）
- [ ] 步骤 8 验收
- [ ] 步骤 9 测试报告
