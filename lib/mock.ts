import {
  AGENTS,
  EvidenceItem,
  Provenance,
  QA,
  Scorecard,
  VerdictResult,
  verdictFromScorecard,
} from "./types";
import { detectAppLocale, isChineseLocale, type AppLocale } from "./locale";
import { isSafeHttpUrl } from "./validation";

// Cached demo evidence. Replaced by live Tavily search when TAVILY_API_KEY is set.
export const DEMO_EVIDENCE: EvidenceItem[] = [
  {
    title: "Wanderlog: free travel planner",
    url: "https://wanderlog.com",
    claim: "Free tier, 2M+ users, collaborative itineraries",
    sourceType: "competitor",
  },
  {
    title: "TripIt by Concur",
    url: "https://www.tripit.com",
    claim: "Established incumbent, auto-imports bookings from email",
    sourceType: "competitor",
  },
  {
    title: "ChatGPT / Deep Research",
    url: "https://chat.openai.com",
    claim: "Free general assistant already handles basic planning prompts",
    sourceType: "substitute",
  },
  {
    title: "reddit r/travel: 41 pain threads",
    url: "https://reddit.com/r/travel",
    claim: "Recurring complaints: planners ignore visa/transit constraints",
    sourceType: "forum",
  },
];

for (const item of DEMO_EVIDENCE) {
  if (!isSafeHttpUrl(item.url)) {
    throw new Error(`Invalid demo evidence URL: ${item.url}`);
  }
}

export const DEMO_PROVENANCE: Provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function mockVerdict(
  idea: string,
  targetUser: string,
  options: { degraded?: boolean } = {},
): VerdictResult {
  const text = `${idea} ${targetUser}`.toLowerCase();
  const zh = detectAppLocale(idea, targetUser) === "zh-CN";
  const nicheWords = ["visa", "compliance", "f-1", "international", "legal", "safety", "签证"];
  const nicheHits = nicheWords.filter((w) => text.includes(w)).length;

  const scorecard: Scorecard = {
    pain: clamp(4 + (targetUser.length > 12 ? 2 : 0) + nicheHits, 1, 10),
    differentiation: clamp(2 + nicheHits * 2, 1, 10),
    feasibility: clamp(7 - Math.floor(idea.length / 200), 1, 10),
    substitutionResistance: clamp(2 + nicheHits * 2, 1, 10),
    demoPotential: clamp(5 + nicheHits, 1, 10),
  };
  const verdict = verdictFromScorecard(scorecard);
  return {
    provenance: { ...DEMO_PROVENANCE, degraded: options.degraded ?? false },
    verdict,
    brutalTruth:
      verdict === "KILL"
        ? zh ? "这更像一个功能，而不是一家公司；这个功能已经可以免费获得。" : "This is a feature, not a company. The feature is already free."
        : verdict === "PIVOT"
          ? zh ? "痛点真实存在，但当前定位会输给免费的成熟替代品。你需要收窄切入口。" : "The pain is real, but your current positioning loses to free incumbents. Narrow the wedge."
          : zh ? "目标用户足够聚焦、痛点迫切，切入口也有一定防御性。先做出最小可演示闭环。" : "A narrow user with urgent pain and a defensible wedge. Build the smallest demoable slice first.",
    scorecard,
    scoreRationales: {
      pain: zh
        ? "确定性演示规则：目标用户描述越长、命中签证或合规词越多，痛点分越高；长度不等于具体，这也不是市场验证。"
        : "Deterministic demo rule: a longer target-user description and visa/compliance keywords raise this score; length does not prove specificity or market validation.",
      differentiation: zh
        ? "确定性演示规则：只有签证或合规关键词会提高差异化分；未实际比较竞争对手。"
        : "Deterministic demo rule: only visa/compliance keywords raise this score; no real competitor comparison was performed.",
      feasibility: zh
        ? "确定性演示规则：简报越长，范围风险越高；未评估真实技术、运营或法规依赖。"
        : "Deterministic demo rule: longer briefs imply more scope risk; real technical, operational, and regulatory dependencies were not assessed.",
      substitutionResistance: zh
        ? "确定性演示规则：签证或合规约束被当作抗替代信号；未证明用户会离开免费替代品。"
        : "Deterministic demo rule: visa/compliance constraints count as a substitution signal; switching away from free alternatives is unproven.",
      demoPotential: zh
        ? "确定性演示规则：可见的约束检查被视为较易演示；这不代表需求或留存。"
        : "Deterministic demo rule: a visible constraint check is treated as demoable; this does not establish demand or retention.",
    },
    evidence: DEMO_EVIDENCE,
    recommendedPivot:
      nicheHits > 0
        ? zh ? "强化合规切口：让约束本身成为产品，而不是把行程当作产品。" : "Double down on the compliance angle: make the constraint (not the itinerary) the product."
        : zh
          ? `聚焦“${targetUser || "目标用户"}”中一个未被充分服务的细分群体，并解决通用工具忽略的硬约束。`
          : `Narrow to one underserved segment of "${targetUser || "your users"}" with a constraint generic tools ignore.`,
  };
}

const OPENING_QUESTIONS = [
  {
    agent: AGENTS[0],
    question:
      "Whatever you're building, your target user already has a free alternative one search away. Your first hundred users: why exactly do they switch, and what have you seen that proves it?",
  },
];

const FOLLOWUPS = [
  {
    agent: AGENTS[1],
    question:
      "I'm your target user and I'm busy. ChatGPT already answers my questions for free. What do I get here in the first 60 seconds that makes me stay?",
  },
  {
    agent: AGENTS[2],
    question:
      "Strip it down: what is the ONE workflow in your MVP? What did you cut, and why is what's left still worth opening twice?",
  },
  {
    agent: AGENTS[0],
    question:
      "Say you win 1,000 users. What stops the biggest incumbent in your space from shipping your feature in a quarter? Where is the moat: data, workflow, or nothing?",
  },
  {
    agent: AGENTS[1],
    question: "Who pays, how much, and what have you actually seen, not assumed, that supports that price?",
  },
  {
    agent: AGENTS[2],
    question:
      "Users everywhere complain that generic tools ignore their real constraints. What constraint does YOUR product enforce that competitors structurally can't?",
  },
];

const OPENING_QUESTIONS_ZH = [
  {
    agent: AGENTS[0],
    question: "无论你在做什么，目标用户搜索一下就能找到免费替代品。前一百名用户为什么会切换到你这里？你观察到了什么信号可以证明？",
  },
];

const FOLLOWUPS_ZH = [
  { agent: AGENTS[1], question: "我是你的目标用户，而且很忙。ChatGPT 已经能免费回答问题。前 60 秒里，你能提供什么让我留下来？" },
  { agent: AGENTS[2], question: "把产品压缩到最小：MVP 中唯一必须保留的工作流是什么？你砍掉了什么，剩下的部分为什么仍值得用户打开第二次？" },
  { agent: AGENTS[0], question: "假设你拿到 1,000 名用户，行业里的最大玩家为什么不能在一个季度内复制这个功能？壁垒究竟是数据、工作流，还是根本不存在？" },
  { agent: AGENTS[1], question: "谁会付费、付多少？你实际观察到了什么，而不是仅仅假设，能够支撑这个价格？" },
  { agent: AGENTS[2], question: "用户普遍抱怨通用工具忽略真实约束。你的产品会强制执行哪一条竞争对手在结构上无法满足的约束？" },
];

export function mockNextQuestion(
  round: number,
  locale: AppLocale = "en",
): { agent: string; question: string } {
  const openings = isChineseLocale(locale) ? OPENING_QUESTIONS_ZH : OPENING_QUESTIONS;
  const followups = isChineseLocale(locale) ? FOLLOWUPS_ZH : FOLLOWUPS;
  if (round === 0) return openings[0];
  return followups[(round - 1) % followups.length];
}

export function mockGrade(
  answer: string,
  history: QA[],
  locale: AppLocale = detectAppLocale(answer),
): { score: number; critique: string } {
  const zh = isChineseLocale(locale);
  let score = 3;
  if (answer.length > 140) score += 2;
  if (/\d/.test(answer)) score += 2;
  const names = ["wanderlog", "tripit", "chatgpt", "reddit"];
  if (names.some((n) => answer.toLowerCase().includes(n))) score += 2;
  if (/because|data|interview|talked|users|用户|访谈/i.test(answer)) score += 1;
  if (history.length > 2 && answer.length < 60) score -= 1;
  score = clamp(score, 1, 10);

  const critique =
    score <= 4
      ? zh ? "每个创始人都会这么说。没有数字、对象或证据——请指出现有方案具体在哪项任务上失效。" : "That's what every founder says. No numbers, no names, no evidence. Name the job the incumbent fails at."
      : score <= 7
        ? zh ? "比刚才更具体，但核心仍是未经验证的假设。你实际访谈了谁，得到过什么信号？" : "Better. There is a real argument in there. But it is still an assumption. Who did you actually talk to?"
        : zh ? "论证扎实。你给出了具体信息，并把主张和证据连接起来，评审团已记录。" : "Solid. You cited specifics and tied them to evidence. The panel notes it.";

  return { score, critique };
}
