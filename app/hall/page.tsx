import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { Metadata } from "next";
import { AppHeader } from "@/app/components/AppHeader";
import { HALL, type HallCase } from "@/lib/hall";
import { isChineseLocale, localeFromQuery } from "@/lib/locale";
import styles from "./hall.module.css";

const HALL_TITLE = "Legacy weighted-v2 archive | PitchSlayer";
const HALL_DESCRIPTION =
  "Frozen July 2026 weighted-v2 examples retained as a legacy archive, not results from PitchSlayer's current evidence-gated rubric.";

export const metadata: Metadata = {
  title: HALL_TITLE,
  description: HALL_DESCRIPTION,
  alternates: { canonical: "/hall" },
  openGraph: {
    title: HALL_TITLE,
    description: HALL_DESCRIPTION,
    url: "/hall",
    siteName: "PitchSlayer",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "PitchSlayer evidence-gated pitch review and AI defense rehearsal",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: HALL_TITLE,
    description: HALL_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

const SCORE_ROWS: [keyof HallCase["scorecard"], string][] = [
  ["pain", "Pain"],
  ["differentiation", "Diff"],
  ["feasibility", "Feas"],
  ["substitutionResistance", "Sub"],
  ["demoPotential", "Demo"],
];

interface HallPageProps {
  searchParams: Promise<{ lang?: string | string[] }>;
}

export default async function HallPage({ searchParams }: HallPageProps) {
  const params = await searchParams;
  const locale = localeFromQuery(params.lang);
  const zh = isChineseLocale(locale);
  return (
    <main id="main-content" className={styles.page} lang={locale}>
      <div className={styles.shell}>
        <AppHeader section={zh ? "旧版 weighted-v2 档案" : "Legacy weighted-v2 archive"} showHomeLink tone="courtroom" locale={locale} />

        <section className={styles.intro}>
          <span className={styles.eyebrow}>{zh ? "Legacy weighted-v2 archive" : "LEGACY WEIGHTED-v2 ARCHIVE"}</span>
          <h1>{zh ? "退役的加权规则当时输出了什么？" : "What did the retired weighted rubric output at the time?"}</h1>
          <p>
            {zh
              ? "这四个手工挑选的案例保留自 2026 年 7 月的 weighted-v2 输出：旧版 1–10 分项、加权总分和 BUILD / PIVOT / KILL 三元标签。它们没有使用当前 E0–E4 证据门槛，也没有 TEST 默认状态。"
              : "These four hand-selected cases preserve weighted-v2 outputs from July 2026: retired 1–10 dimension scores, a weighted total, and three-way BUILD / PIVOT / KILL labels. They do not use the current E0–E4 evidence gates or the TEST default."}
          </p>
          <p>
            {zh
              ? "公司名称虽被隐去，但仍有可识别线索、后见之明和选择偏差。该档案不是当前方法的示例、盲测基准、准确率研究或商业结果预测。"
              : "Company names are concealed, but recognizable clues, hindsight, and selection bias remain. This archive is not an example of the current method, a blind benchmark, an accuracy study, or a prediction of business outcomes."}
          </p>
          <div className={styles.meta}>
            <span>{zh ? "旧版规则" : "Legacy rubric"}: weighted-v2</span>
            <span>{zh ? "模型快照" : "Model snapshot"}: {HALL.model}</span>
            <span>{zh ? "单次生成" : "Generated once"}: {HALL.generatedAt}</span>
            <span>{zh ? "示例案例" : "Illustrative cases"}: {HALL.cases.length}</span>
          </div>
        </section>

        <div className={styles.grid}>
          {HALL.cases.map((item) => (
            <article className={styles.card} key={item.id}>
              <div className={styles.brief}>
                <span>{zh ? "匿名案例提示" : "Scenario prompt, anonymized"}</span>
                <p>{item.brief}</p>
              </div>

              <div className={styles.verdictRow}>
                <span className={styles.word} data-verdict={item.verdict.toLowerCase()}>
                  {item.verdict}
                </span>
                <p className={styles.truth}>{item.brutalTruth}</p>
              </div>

              <dl className={styles.scores}>
                {SCORE_ROWS.map(([key, label]) => (
                  <div className={styles.score} key={key}>
                    <dt>{label}</dt>
                    <dd>{item.scorecard[key]}</dd>
                  </div>
                ))}
              </dl>

              <div className={styles.reveal}>
                <span>{zh ? "实际发生了什么" : "What actually happened"}</span>
                <strong>{item.reveal}</strong>
                <p>{item.outcome}</p>
                <a href={item.source.url} target="_blank" rel="noreferrer">
                  {zh ? "来源" : "Source"}: {item.source.label} · {zh ? "截至" : "as of"} {item.source.asOf}
                </a>
              </div>
            </article>
          ))}
        </div>

        <footer className={styles.footer}>
          <p>
            {zh
              ? "上方标签和分数是退役 weighted-v2 的历史记录，不应按当前证据门槛解读。它们不是中立评测集、投资建议或外部机构背书。"
              : "The labels and scores above are historical records from the retired weighted-v2 rubric and should not be read as current evidence-gated results. They are not a neutral evaluation set, investment advice, or an external endorsement."}
          </p>
          <Link className={styles.cta} href={zh ? "/?lang=zh-CN" : "/"}>
            {zh ? "压力测试你的想法" : "Pressure-test your own idea"}
            <ArrowRight size={18} weight="bold" aria-hidden="true" />
          </Link>
        </footer>
      </div>
    </main>
  );
}
