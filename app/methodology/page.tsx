import type { Metadata } from "next";
import { AppHeader } from "@/app/components/AppHeader";
import { isChineseLocale, localeFromQuery } from "@/lib/locale";
import { RUBRIC_VERSION } from "@/lib/types";
import styles from "./methodology.module.css";

export const metadata: Metadata = {
  title: "Scoring methodology | PitchSlayer",
  description:
    "The public PitchSlayer rehearsal rubric, score weights, defense formula, and limitations.",
  alternates: { canonical: "/methodology" },
};

const DIMENSIONS = [
  {
    key: "Pain",
    weight: "25%",
    en: "Severity, frequency, and urgency of the problem for the named user. The rubric instructs the model not to exceed 6/10 for an assumed problem with no observed signal.",
    zh: "目标用户问题的严重度、频率与紧迫性。只有假设、没有观察信号时，rubric 要求模型不要超过 6/10。",
  },
  {
    key: "Differentiation",
    weight: "25%",
    en: "A meaningful advantage over named alternatives. Without a concrete comparison, the rubric instructs the model not to exceed 5/10.",
    zh: "相对明确替代方案的实质优势。没有具体比较时，rubric 要求模型不要超过 5/10。",
  },
  {
    key: "Feasibility",
    weight: "20%",
    en: "Whether a small team can build and test the scope despite technical, operational, legal, and distribution dependencies.",
    zh: "小团队能否在技术、运营、法规与获客依赖下完成并测试承诺范围。",
  },
  {
    key: "Substitution resistance",
    weight: "20%",
    en: "Why users would leave a free or incumbent substitute, and how difficult the wedge is to copy. Without a mechanism, the rubric instructs the model not to exceed 4/10.",
    zh: "用户为什么离开免费或成熟替代品，以及切入口有多难复制。没有具体机制时，rubric 要求模型不要超过 4/10。",
  },
  {
    key: "Demo potential",
    weight: "10%",
    en: "Whether the core claim can be shown as a visible, testable closed loop. This measures demo readiness, not market demand.",
    zh: "核心主张能否形成可见、可测试的闭环。它衡量演示准备度，不代表市场需求。",
  },
];

const ANCHORS = [
  { range: "0–3", en: "Unsupported, contradictory, or structurally weak", zh: "无证据、相互矛盾或结构性薄弱" },
  { range: "4–6", en: "Plausible, but driven mainly by assumptions", zh: "听起来合理，但主要依赖假设" },
  { range: "7–8", en: "Supported by credible, specific, checkable evidence", zh: "有可信、具体、可核验的证据" },
  { range: "9–10", en: "Repeated validation or unusually strong proof", zh: "重复验证或非常强的证明" },
];

interface MethodologyPageProps {
  searchParams: Promise<{ lang?: string | string[] }>;
}

export default async function MethodologyPage({ searchParams }: MethodologyPageProps) {
  const params = await searchParams;
  const locale = localeFromQuery(params.lang);
  const zh = isChineseLocale(locale);

  return (
    <main id="main-content" className={styles.page} lang={locale}>
      <div className={styles.shell}>
        <AppHeader
          section={zh ? "评分方法" : "Scoring methodology"}
          showHomeLink
          tone="courtroom"
          locale={locale}
        />

        <header className={styles.hero}>
          <span>{RUBRIC_VERSION}</span>
          <h1>{zh ? "这个分数凭什么成立？" : "What gives this score any standing?"}</h1>
          <p>
            {zh
              ? "PitchSlayer 的分数是公开规则下的演练启发式，不是公司估值、融资建议、成功概率，也不是事实认证。它的用途是让主张与证据之间的缺口更早暴露。"
              : "A PitchSlayer score is a rehearsal heuristic under a published rubric. It is not a valuation, investment advice, a probability of success, or fact certification. Its purpose is to expose gaps between claims and evidence earlier."}
          </p>
        </header>

        <section className={styles.section} aria-labelledby="dimensions-title">
          <div className={styles.sectionHeading}>
            <span>01</span>
            <h2 id="dimensions-title">{zh ? "五个分项与权重" : "Five dimensions and weights"}</h2>
          </div>
          <div className={styles.dimensionGrid}>
            {DIMENSIONS.map((dimension) => (
              <article key={dimension.key}>
                <div>
                  <h3>{dimension.key}</h3>
                  <strong>{dimension.weight}</strong>
                </div>
                <p>{zh ? dimension.zh : dimension.en}</p>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="anchors-title">
          <div className={styles.sectionHeading}>
            <span>02</span>
            <h2 id="anchors-title">{zh ? "证据锚点" : "Evidence anchors"}</h2>
          </div>
          <ol className={styles.anchorList}>
            {ANCHORS.map((anchor) => (
              <li key={anchor.range}>
                <strong>{anchor.range}</strong>
                <span>{zh ? anchor.zh : anchor.en}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.section} aria-labelledby="formula-title">
          <div className={styles.sectionHeading}>
            <span>03</span>
            <h2 id="formula-title">{zh ? "判决与答辩公式" : "Verdict and defense formulas"}</h2>
          </div>
          <div className={styles.formulaGrid}>
            <article>
              <h3>{zh ? "初次判决" : "Initial verdict"}</h3>
              <code>overall = .25P + .25D + .20F + .20S + .10M</code>
              <p>
                {zh
                  ? "overall ≥ 7.5 为 BUILD；≥ 4.5 为 PIVOT；否则为 KILL。答辩入场分为 round(overall × 10)，并限制在 30–70。"
                  : "overall ≥ 7.5 is BUILD; ≥ 4.5 is PIVOT; otherwise KILL. The defense entry score is round(overall × 10), clamped to 30–70."}
              </p>
            </article>
            <article>
              <h3>{zh ? "每轮答辩" : "Each defense round"}</h3>
              <code>after = round((before × prior + answer × 10 × weight) / (prior + weight))</code>
              <p>
                {zh
                  ? "入场结果先视为 2 个观测；前五轮各计 1 个观测；第六轮总结陈词计 2 个。回答分沿用上面的 0–10 证据锚点。"
                  : "The entry result starts as two prior observations; rounds 1–5 count once; the closing sixth round counts twice. Answer grades use the same 0–10 evidence anchors."}
              </p>
            </article>
          </div>
          <p className={styles.assumptionNote}>
            {zh
              ? "这些权重、BUILD/PIVOT/KILL 分界、30–70 入场限制、45/80 分段和终局双倍权重，都是为了演练体验而设定的产品假设；它们没有从专家标注或真实创业结果中拟合出来。"
              : "These weights, BUILD/PIVOT/KILL cutoffs, the 30–70 entry clamp, the 45/80 bands, and the double-weight closing round are product-design assumptions for rehearsal. They were not fitted from expert labels or real startup outcomes."}
          </p>
          <div className={styles.choiceGrid}>
            <article>
              <strong>{zh ? "为什么 25 / 25 / 20 / 20 / 10？" : "Why 25 / 25 / 20 / 20 / 10?"}</strong>
              <p>{zh ? "痛点与差异化优先，因为没有值得解决的问题或相对优势，做得出来也不构成产品；可行性与抗替代性次之；演示潜力只占 10%，避免把课程展示效果误当商业质量。" : "Pain and differentiation lead because a buildable product still fails without a worthwhile problem or relative advantage. Feasibility and substitution resistance follow. Demo potential stays at 10% so course-showcase quality does not dominate commercial reasoning."}</p>
            </article>
            <article>
              <strong>{zh ? "为什么 4.5 / 7.5？" : "Why 4.5 / 7.5?"}</strong>
              <p>{zh ? "7.5 代表多数维度已有具体可信信号，适合继续构建；4.5 代表核心仍可挽救但需要收窄或改方向；更低则先修复结构性缺口。这是可争论的决策规则，不是统计边界。" : "7.5 represents credible signals across most dimensions and a case to keep building. 4.5 marks a salvageable core that needs a narrower direction. Lower scores flag structural gaps first. These are contestable decision rules, not statistical boundaries."}</p>
            </article>
            <article>
              <strong>{zh ? "为什么限制在 30–70？" : "Why clamp entry to 30–70?"}</strong>
              <p>{zh ? "让初次简报影响答辩起点，但不让一次模型判断提前锁死结局；后续回答仍能显著改变结果。" : "The brief should influence the starting point without letting one model judgment lock the outcome before the defense. Later answers can still change the result materially."}</p>
            </article>
            <article>
              <strong>{zh ? "为什么终局双倍权重？" : "Why double-weight the close?"}</strong>
              <p>{zh ? "终局要求综合前五轮信息并提出可执行方案，因此刻意强调综合能力；45/80 只是把报告分成三种反馈状态。两者都需要未来用真实测试者校准。" : "The closing round must synthesize the prior challenges into an actionable case, so the product deliberately emphasizes it. The 45/80 bands only create three feedback states. Both choices still need calibration with real testers."}</p>
            </article>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="limits-title">
          <div className={styles.sectionHeading}>
            <span>04</span>
            <h2 id="limits-title">{zh ? "它仍然不能证明什么" : "What it still cannot prove"}</h2>
          </div>
          <ul className={styles.limitList}>
            <li>{zh ? "没有专家标注集或真实创业结果校准；67 分不等于 67% 成功率。" : "There is no expert-labeled calibration set or startup-outcome calibration; 67 is not a 67% success probability."}</li>
            <li>{zh ? "实时证据来自网页搜索摘要；链接会展示，但系统不会逐条完成事实核验。" : "Live evidence comes from web-search snippets. Sources are shown, but the system does not independently fact-check every claim."}</li>
            <li>{zh ? "模型版本会更新，同一输入重复运行可能不同；逐项理由是模型解释，不是证明。" : "Model versions change and reruns can differ. Per-dimension reasons are model explanations, not proof."}</li>
            <li>{zh ? "确定性 demo fallback 只用关键词、文本长度与数字等规则，适合演示稳定性，不适合市场判断。" : "The deterministic demo fallback uses keywords, text length, and simple evidence cues. It exists for demo reliability, not market judgment."}</li>
            <li>{zh ? "演示潜力是课程/产品展示维度，不应被当作商业质量。" : "Demo potential is a course/product-showcase dimension and should not be confused with commercial quality."}</li>
          </ul>
        </section>

        <footer className={styles.footer}>
          <p>
            {zh
              ? "最有价值的用法不是接受分数，而是逐项反驳：指出错误证据、提交可核验材料、再看分数是否合理变化。"
              : "The useful move is not to accept the score. Challenge it dimension by dimension, identify bad evidence, provide checkable proof, and see whether the score changes for the right reason."}
          </p>
          <span>{zh ? "方法版本：2026-08-03" : "Method version: 2026-08-03"}</span>
        </footer>
      </div>
    </main>
  );
}
