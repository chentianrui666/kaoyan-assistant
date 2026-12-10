import type { Slots } from "../rules/slots";

export type AgentTurnInput = {
  studentId: string;
  slots: Slots;
  /** 这一句用户原话 */
  text: string;
  /** 之前几轮对话（只用于模型理解上下文，题库与规则不依赖它） */
  history: { role: string; content: string }[];
  /** 已经问到第 6 轮还没齐：不再追问，用缺省值排一版并标「估」 */
  forcePlan?: boolean;
};

export type AgentTurnResult = {
  text: string;
  /** 本轮做过的事，按顺序，界面直接显示成一行 */
  trace: string[];
  /** 用了哪个模型；null 表示全程规则 */
  modelUsed: string | null;
  /** 本轮是否已经把梯度表算出来并落库 */
  planReady: boolean;
  goalId: string | null;
  /** 接下来最该问的问题（信息不全时给按钮） */
  quickReplies: string[];
  /** 回答里提到、但库里没有的分数（诚实起见要标出来） */
  unverified: number[];
};
