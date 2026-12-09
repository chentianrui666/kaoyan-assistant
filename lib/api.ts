import { NextResponse } from "next/server";

/**
 * 统一响应。所有接口都走这两个函数，保证 meta 字段不缺席。
 * meta.degraded 是「本次结果有没有一段没走模型」的唯一凭证，前端据此显示角标。
 */
export type Source = "rule" | "model" | "mixed";

export type Meta = {
  requestId: string;
  degraded: boolean;
  source: Source;
};

export const ERROR_CODE = {
  INVALID_ARGUMENT: 400,
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DATA_NOT_COVERED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UNSUPPORTED: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODE;

function requestId() {
  return "req_" + Math.random().toString(36).slice(2, 8);
}

export function buildMeta(opts: { degraded?: boolean; source?: Source } = {}): Meta {
  return {
    requestId: requestId(),
    degraded: opts.degraded ?? false,
    source: opts.source ?? "rule",
  };
}

export function ok<T>(
  data: T,
  opts: { degraded?: boolean; source?: Source; status?: number } = {},
) {
  return NextResponse.json(
    { data, meta: buildMeta(opts) },
    { status: opts.status ?? 200 },
  );
}

export function fail(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
) {
  return NextResponse.json(
    { error: { code, message, details: details ?? null }, meta: { requestId: requestId() } },
    { status: ERROR_CODE[code] },
  );
}

/**
 * SSE：把已经算好的完整文本切片推给前端。
 * 规则层的答案是瞬时的，这里做流式只为「像在打字」，不额外烧 token；
 * 将来接模型时把逐 token 的 delta 塞进同一个循环即可。
 */
export function sseResponse(
  answer: string,
  opts: {
    citations?: unknown[];
    degraded?: boolean;
    source?: Source;
    messageId?: string;
    modelUsed?: string | null;
    latencyMs?: number;
    extra?: Record<string, unknown>;
  } = {},
) {
  const encoder = new TextEncoder();
  const meta = buildMeta({ degraded: opts.degraded, source: opts.source });

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, payload: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
        );
      };

      const chunks = answer.match(/[\s\S]{1,12}/g) ?? [""];
      for (const delta of chunks) {
        send("token", { delta });
        await new Promise((r) => setTimeout(r, 12));
      }

      for (const c of opts.citations ?? []) send("citation", c);

      send("done", {
        messageId: opts.messageId ?? null,
        degraded: meta.degraded,
        source: meta.source,
        modelUsed: opts.modelUsed ?? null,
        latencyMs: opts.latencyMs ?? 0,
        requestId: meta.requestId,
        ...(opts.extra ?? {}),
      });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

/** 把 fetch 里的异常统一成一句人话，避免把 stack 吐给用户 */
export function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  return String(err);
}
