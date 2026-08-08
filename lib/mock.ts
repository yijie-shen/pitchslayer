import {
  AGENTS,
  BriefSnapshot,
  EvidenceItem,
  Provenance,
  QA,
  VerdictResult,
} from "./types";
import {
  buildVentureAssessment,
  compatibilityRationales,
  compatibilityScorecard,
  normalizeBrief,
} from "./rubric";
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
  options: { degraded?: boolean; hasWebEvidence?: boolean } = {},
  briefInput?: BriefSnapshot,
): VerdictResult {
  const brief = normalizeBrief(briefInput ?? { idea, targetUser });
  const zh = detectAppLocale(brief.idea, brief.targetUser) === "zh-CN";
  // The deterministic fallback cannot semantically bind counter-evidence to a
  // specific failed gate. In a contradictory packet it therefore cites NONE
  // and must stay at TEST; only a validated live assessment may issue PIVOT/KILL.
  const founderRef = brief.evidenceDirection === "contradicts" ? "[NONE]" : "[F1]";
  const summaryRef =
    brief.evidenceSummary && brief.evidenceDirection !== "contradicts" ? "[F1]" : "[NONE]";
  const alternativeRef =
    brief.currentAlternative && brief.evidenceDirection !== "contradicts" ? "[F1]" : "[NONE]";
  const rawProfile = {
    customerProblem: brief.targetUser ? 1 : 0,
    valueBehavior: brief.evidenceSummary ? 1 : 0,
    feasibility: brief.idea ? 1 : 0,
    viability: brief.evidenceSummary ? 1 : 0,
    advantage: brief.currentAlternative ? 1 : 0,
  };
  const rationales = {
    customerProblem: zh
      ? `${founderRef} 确定性 fallback 只能确认你描述了目标用户；它不能验证问题是否反复发生。`
      : `${founderRef} The deterministic fallback can only see a named user; it cannot validate a recurring problem.`,
    valueBehavior: zh
      ? `${summaryRef} fallback 不会把自述、关键词或文本长度升级为真实用户行为。`
      : `${summaryRef} The fallback never upgrades self-report, keywords, or text length into observed behavior.`,
    feasibility: zh
      ? `${founderRef} 简报只证明存在构想；没有执行实验时，交付风险最多记为 E1。`
      : `${founderRef} A brief establishes a concept, not a delivery test, so feasibility stays at E1 at most.`,
    viability: zh
      ? `${summaryRef} 没有经过解析的付款、渠道或成本实验，商业模式证据最多为 E1。`
      : `${summaryRef} No parsed pricing, channel, or cost experiment is available, so viability stays at E1 at most.`,
    advantage: zh
      ? `${alternativeRef} 命名替代方案只是比较起点，不证明用户会切换或优势难复制。`
      : `${alternativeRef} Naming an alternative starts a comparison; it does not prove switching or a durable advantage.`,
  };
  const { assessment, verdict } = buildVentureAssessment({
    brief,
    rawProfile,
    rationales,
    hasWebEvidence: options.hasWebEvidence ?? false,
  });
  return {
    provenance: { ...DEMO_PROVENANCE, degraded: options.degraded ?? false },
    verdict,
    brutalTruth:
      verdict === "KILL"
        ? zh ? "高等级反证击穿了当前核心假设；停止当前假设，而不是宣判公司必死。" : "High-grade counter-evidence breaks the current core hypothesis. Stop that hypothesis, not the company."
        : verdict === "PIVOT"
          ? zh ? "观察到的反证要求你改变当前假设；下一步必须测试一个明确的新方向。" : "Observed counter-evidence requires a different hypothesis. Test one explicit new direction next."
          : verdict === "BUILD"
            ? zh ? "当前阶段的五个证据门槛均已满足；BUILD 只表示可以进入下一项受限实验。" : "All five evidence gates for this stage pass. BUILD only authorizes the next bounded experiment."
            : zh ? "当前证据不足以支持 BUILD，也不足以推出 PIVOT 或 KILL。先测试，不要用文案填补证据。" : "The evidence cannot support BUILD and cannot justify PIVOT or KILL. Test before replacing evidence with rhetoric.",
    assessment,
    scorecard: compatibilityScorecard(assessment.profile),
    scoreRationales: compatibilityRationales(assessment.rationales),
    evidence: DEMO_EVIDENCE,
    recommendedPivot: zh
      ? `让 5 位“${brief.targetUser || "目标用户"}”完成一次可观察任务，并提前写下通过与失败阈值。`
      : `Observe 5 ${brief.targetUser || "target users"} completing one real task, with pass and fail thresholds written in advance.`,
    nextExperiment: {
      hypothesis: zh
        ? `${brief.targetUser || "目标用户"}会在没有提示的情况下选择该方案完成核心任务。`
        : `${brief.targetUser || "The target user"} will choose the proposed workflow to complete the core job without prompting.`,
      method: zh ? "5 人任务测试，记录实际行为而非购买意向。" : "A 5-person task test that records behavior rather than stated intent.",
      metric: zh ? "独立完成核心任务的人数。" : "Number of participants who complete the core job independently.",
      passThreshold: zh ? "至少 3/5 人完成并主动选择再次使用。" : "At least 3 of 5 complete the task and independently choose to use it again.",
      failThreshold: zh ? "少于 2/5 人完成，或全部依赖主持人提示。" : "Fewer than 2 of 5 complete it, or everyone requires moderator prompting.",
      timebox: zh ? "7 天" : "7 days",
    },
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
