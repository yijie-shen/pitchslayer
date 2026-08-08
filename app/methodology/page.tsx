import type { Metadata } from "next";
import { AppHeader } from "@/app/components/AppHeader";
import { isChineseLocale, localeFromQuery } from "@/lib/locale";
import { EVIDENCE_DOMAINS, STAGE_REQUIREMENTS } from "@/lib/rubric";
import { RUBRIC_VERSION, type EvidenceDomain, type VentureStage } from "@/lib/types";
import styles from "./methodology.module.css";

export const metadata: Metadata = {
  title: "Evidence-gated methodology | PitchSlayer",
  description:
    "PitchSlayer's source-linked venture evidence rubric, E0-E4 ladder, stage gates, decision rules, and limitations.",
  alternates: { canonical: "/methodology" },
};

const DOMAINS: Record<EvidenceDomain, { en: string; zh: string; detailEn: string; detailZh: string }> = {
  customerProblem: {
    en: "Customer problem & market",
    zh: "客户问题与市场",
    detailEn: "A named segment, a material recurring job or pain, existing behavior, and market context.",
    detailZh: "明确细分用户、重要且反复发生的任务或痛点、现有行为与市场背景。",
  },
  valueBehavior: {
    en: "Value & observed behavior",
    zh: "价值与真实行为",
    detailEn: "Whether the proposed value changes what target users actually do or achieve—not what they say they might do.",
    detailZh: "方案是否改变目标用户真实做法或结果，而不是他们口头说以后可能会做什么。",
  },
  feasibility: {
    en: "Feasibility & execution",
    zh: "可行性与执行",
    detailEn: "Tested technical, operational, legal, distribution, team, and resource constraints.",
    detailZh: "经过测试的技术、运营、法规、渠道、团队与资源约束。",
  },
  viability: {
    en: "Business-model viability",
    zh: "商业模式可持续性",
    detailEn: "Payer, pricing, channel, cost, revenue, and unit-economic evidence.",
    detailZh: "付费者、定价、渠道、成本、收入与单位经济证据。",
  },
  advantage: {
    en: "Competitive advantage & risk",
    zh: "竞争优势与风险",
    detailEn: "A measured reason to switch from named alternatives and a mechanism that is difficult to copy.",
    detailZh: "相对具名替代方案的可测切换理由，以及难以复制的机制。",
  },
};

const EVIDENCE_LEVELS = [
  { level: "E0", en: "Claim only: founder text, pitch copy, or model inference with no relevant evidence.", zh: "只有主张：创始人文字、pitch 文案或模型推断，没有相关证据。" },
  { level: "E1", en: "Secondary evidence: credible sources, competitor/pricing pages, search snippets, or opinions.", zh: "二手证据：可信资料、竞品/价格页面、搜索摘要或意见。" },
  { level: "E2", en: "First-hand qualitative evidence: relevant interviews or observation grounded in past facts, with sample and counterexamples.", zh: "一手定性证据：与目标人群相关、基于过去事实的访谈或观察，并保留样本与反例。" },
  { level: "E3", en: "Observed behavior: target users act in a real task, prototype, landing-page test, or pilot.", zh: "真实行为：目标用户在真实任务、原型、落地页实验或试点中产生可观察行为。" },
  { level: "E4", en: "Economic or repeated behavior: payment, preorder, repeat use, retention, renewal, or another real commitment.", zh: "经济或重复行为：付款、预购、复用、留存、续费或其他真实承诺。" },
];

const SOURCES = [
  {
    name: "IDEO Design Thinking",
    href: "https://designthinking.ideo.com/introduction",
    en: "Supports balancing human desirability, technical feasibility, and economic viability.",
    zh: "支持同时审视人的需求、技术可行性与经济可持续性。",
  },
  {
    name: "NSF I-Corps",
    href: "https://www.nsf.gov/funding/opportunities/nsf-national-innovation-corps-teams-nsf-national-i-corps-tm/nsf25-549/solicitation",
    en: "Supports customer discovery, business-model assessment, first-hand evidence for or against product-market fit, and a clear path forward. PitchSlayer does not copy the program's participation or interview requirements as product thresholds.",
    zh: "支持客户发现、商业模式评估、关于产品市场匹配的一手正反证据，以及明确的下一步。PitchSlayer 没有把该项目的参与或访谈要求复制成产品门槛。",
  },
  {
    name: "Strategyzer Innovation Project Scorecard",
    href: "https://www.strategyzer.com/library/business-testing-is-your-hypothesis-really-validated",
    en: "Supports scoring risk reduction from evidence type and amount, and treating observed behavior as stronger than stated intent.",
    zh: "支持按证据类型与数量衡量风险降低，并明确真实行为强于口头意向。",
  },
  {
    name: "NSF Seed Fund merit review",
    href: "https://seedfund.nsf.gov/solicitation-merit-review/",
    en: "Supports reviewing market opportunity, durable competitive advantage, business model, and execution team.",
    zh: "支持审查市场机会、持久竞争优势、商业模式与执行团队。",
  },
];

const STAGES: VentureStage[] = ["explore", "validate", "commit"];

interface MethodologyPageProps {
  searchParams: Promise<{ lang?: string | string[] }>;
}

function stageName(stage: VentureStage): string {
  return stage[0].toUpperCase() + stage.slice(1);
}

export default async function MethodologyPage({ searchParams }: MethodologyPageProps) {
  const params = await searchParams;
  const locale = localeFromQuery(params.lang);
  const zh = isChineseLocale(locale);

  return (
    <main id="main-content" className={styles.page} lang={locale}>
      <div className={styles.shell}>
        <AppHeader
          section={zh ? "证据门槛方法" : "Evidence-gated methodology"}
          showHomeLink
          tone="courtroom"
          locale={locale}
        />

        <header className={styles.hero}>
          <span>{RUBRIC_VERSION}</span>
          <h1>{zh ? "不再给想法一个虚假的总分。" : "No more false precision for an idea."}</h1>
          <p>
            {zh
              ? "PitchSlayer 现在衡量的是：哪些关键风险已经被什么等级的证据降低。模型负责归类和解释；服务器负责封顶与决策门槛。它不预测创业成功。"
              : "PitchSlayer now asks which critical risks have been reduced by what grade of evidence. The model classifies and explains; the server caps levels and applies decision gates. It does not predict startup success."}
          </p>
        </header>

        <section className={styles.section} aria-labelledby="source-title">
          <div className={styles.sectionHeading}>
            <span>01</span>
            <h2 id="source-title">{zh ? "哪些部分有外部依据" : "What is externally grounded"}</h2>
          </div>
          <div className={styles.dimensionGrid}>
            {SOURCES.map((source) => (
              <article key={source.name}>
                <div>
                  <h3>{source.name}</h3>
                  <strong>{zh ? "框架来源" : "FRAMEWORK SOURCE"}</strong>
                </div>
                <p>{zh ? source.zh : source.en}</p>
                <a href={source.href} target="_blank" rel="noreferrer">
                  {zh ? "查看原始来源" : "Open original source"}
                </a>
              </article>
            ))}
          </div>
          <p className={styles.assumptionNote}>
            {zh
              ? "这些来源支持框架选择，不代表 IDEO、NSF、Strategyzer、Berkeley 或 DeepSeek 对 PitchSlayer 背书；下面的阶段门槛是公开、版本化、仍待校准的 PitchSlayer policy。"
              : "These sources support the framework choices. They do not imply endorsement by IDEO, NSF, Strategyzer, Berkeley, or DeepSeek. The stage gates below are a published, versioned PitchSlayer policy that still needs calibration."}
          </p>
        </section>

        <section className={styles.section} aria-labelledby="domain-title">
          <div className={styles.sectionHeading}>
            <span>02</span>
            <h2 id="domain-title">{zh ? "五个非补偿式审查域" : "Five non-compensatory domains"}</h2>
          </div>
          <div className={styles.dimensionGrid}>
            {EVIDENCE_DOMAINS.map((domain) => (
              <article key={domain}>
                <div>
                  <h3>{zh ? DOMAINS[domain].zh : DOMAINS[domain].en}</h3>
                  <strong>GATE</strong>
                </div>
                <p>{zh ? DOMAINS[domain].detailZh : DOMAINS[domain].detailEn}</p>
              </article>
            ))}
          </div>
          <p className={styles.assumptionNote}>
            {zh
              ? "一项很强不能抵消另一项完全没证据。Demo 表现已移出商业判定；漂亮演示不能补偿没有客户或商业证据。"
              : "One strong domain cannot compensate for a completely unsupported one. Demo performance is outside the venture decision; a polished demo cannot repair missing customer or business evidence."}
          </p>
        </section>

        <section className={styles.section} aria-labelledby="level-title">
          <div className={styles.sectionHeading}>
            <span>03</span>
            <h2 id="level-title">{zh ? "统一证据等级 E0–E4" : "Shared evidence ladder E0–E4"}</h2>
          </div>
          <ol className={styles.anchorList}>
            {EVIDENCE_LEVELS.map((item) => (
              <li key={item.level}>
                <strong>{item.level}</strong>
                <span>{zh ? item.zh : item.en}</span>
              </li>
            ))}
          </ol>
          <p className={styles.assumptionNote}>
            {zh
              ? "创始人填写的证据包标为 F1，属于自述；网页摘要标为 W1–W8，最高 E1。系统会按证据类型和各域实际引用封顶，模型不能自行把访谈写成付款或留存，也不能仅凭样本数量自动升级证据等级。"
              : "Founder input is labeled F1 and remains self-reported. Web snippets are W1–W8 and capped at E1. The server caps each domain by its cited evidence type, so the model cannot turn interviews into payment or retention, and sample count alone never promotes an evidence level."}
          </p>
        </section>

        <section className={styles.section} aria-labelledby="gate-title">
          <div className={styles.sectionHeading}>
            <span>04</span>
            <h2 id="gate-title">{zh ? "阶段门槛与判定顺序" : "Stage gates and decision order"}</h2>
          </div>
          <div className={styles.formulaGrid}>
            {STAGES.map((stage) => (
              <article key={stage}>
                <h3>{stageName(stage)}</h3>
                <code>
                  {EVIDENCE_DOMAINS.map(
                    (domain) => `${zh ? DOMAINS[domain].zh : DOMAINS[domain].en}: E${STAGE_REQUIREMENTS[stage][domain]}`,
                  ).join("\n")}
                </code>
              </article>
            ))}
          </div>
          <div className={styles.choiceGrid}>
            <article>
              <strong>BUILD</strong>
              <p>{zh ? "证据方向明确支持当前假设，且当前阶段五个 gate 全部通过。意思是：允许进入下一项受限实验，不是“公司会成功”。" : "The evidence direction explicitly supports the hypothesis and all five gates for the selected stage pass. It authorizes the next bounded experiment—not a claim that the company will succeed."}</p>
            </article>
            <article>
              <strong>TEST</strong>
              <p>{zh ? "默认状态。缺证据就是 TEST，不再被迫误判为 PIVOT 或 KILL；系统必须给出下一实验、指标与预先承诺的通过/失败阈值。" : "The default. Missing evidence means TEST, not a forced PIVOT or KILL. The system must return a next experiment, metric, and precommitted pass/fail thresholds."}</p>
            </article>
            <article>
              <strong>PIVOT</strong>
              <p>{zh ? "某个未通过 gate 本身引用了至少 E3 的真实行为反证。它要求改变当前假设，不是因为均分低，也不能借用其他维度的强证据。" : "A failed gate itself cites at least E3 observed counter-evidence. It changes the hypothesis because of that evidence—not a low average or evidence borrowed from another domain."}</p>
            </article>
            <article>
              <strong>KILL</strong>
              <p>{zh ? "只在未通过的客户、价值或可行性核心 gate 本身引用 E4 付款/重复行为级反证时触发。含义是停止当前假设，不是宣判创始人或公司必死。" : "Only when a failed customer, value, or feasibility gate itself cites E4 economic/repeated-behavior counter-evidence can it trigger. Stop the current hypothesis—not the founder or company."}</p>
            </article>
          </div>
          <p className={styles.assumptionNote}>
            {zh
              ? "门槛完成率 = 通过 gate 数 / 5。它只是 checklist completion，不是加权创业分，更不是成功概率。任一证据下调一级会改变判定时，结果标为 sensitive。"
              : "Gate completion = passed gates / 5. It is checklist completion, not a weighted venture score or success probability. If downgrading any evidence level changes the decision, the result is marked sensitive."}
          </p>
        </section>

        <section className={styles.section} aria-labelledby="separation-title">
          <div className={styles.sectionHeading}>
            <span>05</span>
            <h2 id="separation-title">{zh ? "创业证据与答辩表现分开" : "Venture evidence is separate from defense performance"}</h2>
          </div>
          <div className={styles.formulaGrid}>
            <article>
              <h3>{zh ? "创业判定" : "Venture decision"}</h3>
              <code>evidence profile → stage gates → BUILD / TEST / PIVOT / KILL</code>
              <p>{zh ? "答辩中说得更好不会凭空创造客户访谈、真实行为、付款或留存，因此答辩分不能改变创业判定。" : "A better verbal defense cannot create interviews, behavior, payment, or retention, so the defense score cannot change the venture decision."}</p>
            </article>
            <article>
              <h3>{zh ? "答辩表现" : "Defense performance"}</h3>
              <code>neutral 50 → six answer grades → defense score</code>
              <p>{zh ? "0–100 只衡量回答是否具体、是否引用可核验证据、是否正面处理反例和取舍。它是课堂/排练反馈，不是商业分。" : "The 0–100 score measures whether answers are specific, cite checkable evidence, and confront counterexamples and tradeoffs. It is rehearsal feedback, not a business score."}</p>
              <p>{zh ? "单轮锚点：0–3 无依据或自相矛盾；4–5 看似合理但泛化；6 是具体未来计划但没有真实证据；7 有可信观察信号；8 有具名、可核验证据并处理取舍；9–10 需要重复验证或异常强的证据。" : "Round anchors: 0–3 unsupported or contradictory; 4–5 plausible but generic; 6 a concrete future plan without observed proof; 7 a credible observed signal; 8 named, checkable evidence plus a tradeoff; 9–10 repeated validation or unusually strong proof."}</p>
              <p>{zh ? "汇总规则：中性 50 作为两个先验观察；前五轮各计一个观察，终局计两个，按运行加权平均更新。45/80 只划分排练反馈带。这些锚点和权重是公开的 PitchSlayer policy，未由创业结果校准。" : "Aggregation: neutral 50 acts as two prior observations; the first five rounds add one observation each and the final adds two, using a running weighted mean. The 45/80 bands are rehearsal feedback only. These anchors and weights are published PitchSlayer policy, not calibrated to startup outcomes."}</p>
            </article>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="limits-title">
          <div className={styles.sectionHeading}>
            <span>06</span>
            <h2 id="limits-title">{zh ? "仍然不能声称什么" : "Claims this still cannot support"}</h2>
          </div>
          <ul className={styles.limitList}>
            <li>{zh ? "不是 Berkeley / UGBA 117 官方 rubric；本地 syllabus 没有给出这些维度或门槛。" : "It is not an official Berkeley or UGBA 117 rubric; the local syllabus does not publish these dimensions or gates."}</li>
            <li>{zh ? "不是 IDEO、NSF 或 Strategyzer 背书；PitchSlayer 只是明确标注自己的适配与 operating policy。" : "It is not an IDEO, NSF, or Strategyzer endorsement; PitchSlayer explicitly labels its adaptation and operating policy."}</li>
            <li>{zh ? "创始人自述仍可能夸大，网页摘要仍可能错误；当前没有逐条独立事实核验。" : "Founder declarations can be inflated and web snippets can be wrong; the system does not independently verify every claim."}</li>
            <li>{zh ? "没有专家盲评一致性数据、held-out 案例或真实创业结果校准，因此不能宣称预测有效性。" : "There is no expert blind-rating agreement study, held-out case set, or startup-outcome calibration, so predictive validity is not claimed."}</li>
            <li>{zh ? "下一次校准必须使用多位独立评审、分歧分析、敏感性测试与版本变更日志。" : "The next calibration step requires independent raters, disagreement analysis, sensitivity tests, and a versioned change log."}</li>
          </ul>
        </section>

        <footer className={styles.footer}>
          <p>
            {zh
              ? "权威不是让 AI 说得更肯定，而是让来源、证据等级、门槛、反证与未知项都能被用户逐项检查。"
              : "Authority does not come from a more confident model voice. It comes from inspectable sources, evidence levels, gates, counter-evidence, and explicit unknowns."}
          </p>
          <span>{RUBRIC_VERSION}</span>
        </footer>
      </div>
    </main>
  );
}
