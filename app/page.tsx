import { getHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

const EXPECTED_TABLES = 17;

function Dot({ ok }: { ok: boolean }) {
  return (
    <span
      className="inline-block h-2 w-2 rounded-full"
      style={{ background: ok ? "var(--brand)" : "var(--danger)" }}
    />
  );
}

function Card({
  label,
  value,
  hint,
  ok,
}: {
  label: string;
  value: string;
  hint?: string;
  ok: boolean;
}) {
  return (
    <div className="rounded-xl2 border border-line bg-card p-4">
      <div className="flex items-center gap-2 text-[12px] text-ink-3">
        <Dot ok={ok} />
        {label}
      </div>
      <div className="mt-2 text-[18px] font-medium leading-tight text-ink">
        {value}
      </div>
      {hint ? <div className="mt-1 text-[12px] text-ink-3">{hint}</div> : null}
    </div>
  );
}

export default async function HomePage() {
  const health = await getHealth();
  const { db } = health;
  const tableCount = db.tables.length;

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <header className="mb-8">
        <div className="inline-block rounded-full bg-brand-soft px-3 py-1 text-[12px] text-brand">
          MVP · 开发中
        </div>
        <h1 className="mt-3 text-[22px] font-medium leading-snug">
          考研助手 · 环境自检
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
          这一页不是产品首页，是脚手架跑通后第一次连库的凭证。下面四项全绿，说明
          Next.js、Prisma、PostgreSQL、Redis 四层已经接上了。
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card
          label="PostgreSQL"
          value={db.ok ? "已连接" : "断开"}
          hint={db.version ?? db.error?.slice(0, 40)}
          ok={db.ok}
        />
        <Card
          label="数据表"
          value={`${tableCount} / ${EXPECTED_TABLES}`}
          hint={tableCount === EXPECTED_TABLES ? "全部建好" : "还没 migrate"}
          ok={tableCount === EXPECTED_TABLES}
        />
        <Card
          label="向量扩展"
          value={db.extensions.includes("vector") ? "pgvector" : "缺失"}
          hint={db.vectorIndex ? `索引 ${db.vectorIndex}` : "索引未建"}
          ok={db.extensions.includes("vector")}
        />
        <Card
          label="Redis"
          value={health.redis.ok ? "PONG" : "无响应"}
          hint="缓存与会话"
          ok={health.redis.ok}
        />
      </section>

      <section className="mt-6 rounded-xl2 border border-line bg-card p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[14px] font-medium">已建数据表</h2>
          <span className="text-[12px] text-ink-3">
            耗时 {health.latencyMs} ms
          </span>
        </div>
        {tableCount === 0 ? (
          <p className="mt-3 rounded-lg bg-warn/5 p-3 text-[12px] leading-relaxed text-ink-2">
            库里还是空的。先跑 <code>npx prisma migrate dev --name init</code>
            ，再跑一次 <code>npm run vector:init</code> 补向量索引。
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {db.tables.map((t) => (
              <span
                key={t}
                className="rounded-md border border-line px-2 py-1 text-[12px] text-ink-2"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="mt-6 rounded-xl2 border border-line bg-card p-5">
        <h2 className="text-[14px] font-medium">下一步</h2>
        <ol className="mt-3 space-y-2 text-[13px] leading-relaxed text-ink-2">
          <li>1. 写 <code>docs/01-PRD.md</code>（User Story + 验收标准 + 不做清单）</li>
          <li>2. 写 <code>lib/rules/</code> 五个纯函数，先做分档再谈页面</li>
          <li>3. 起 11 个必做接口，跑通「对话 → 梯度表 → 任务」主链路</li>
          <li>4. 灌种子数据（院校基准、信息广场、资料库）</li>
          <li>5. 七个页面 + 四条冒烟测试，答辩前必跑</li>
        </ol>
      </section>

      <footer className="mt-6 text-[12px] leading-relaxed text-ink-3">
        健康检查接口：<code>/api/health</code> · 环境变量读的是 .env.local，
        Prisma CLI 读的是 .env，两处保持一致。
      </footer>
    </main>
  );
}
