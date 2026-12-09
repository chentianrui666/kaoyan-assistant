"use client";

import { useState } from "react";

export function AddTaskButton({
  title,
  dueDate,
  kind = "COMPETITION",
}: {
  title: string;
  dueDate: string | null;
  kind?: "COMPETITION" | "RESEARCH" | "INTERNSHIP";
}) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");

  async function add() {
    setState("busy");
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `报名 / 了解：${title}`.slice(0, 80),
          kind,
          priority: 2,
          dueDate: dueDate ?? undefined,
        }),
      });
      setState(res.ok ? "done" : "idle");
    } catch {
      setState("idle");
    }
  }

  return (
    <button className="btn btn-sm" onClick={() => void add()} disabled={state !== "idle"}>
      {state === "done" ? "已加入计划" : state === "busy" ? "加入中" : "加入我的计划"}
    </button>
  );
}
