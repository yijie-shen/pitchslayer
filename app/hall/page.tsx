import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { Metadata } from "next";
import { AppHeader } from "@/app/components/AppHeader";
import { HALL, type HallCase } from "@/lib/hall";
import { isChineseLocale, localeFromQuery } from "@/lib/locale";
import styles from "./hall.module.css";

const HALL_TITLE = "Hall of Verdicts | PitchSlayer";
const HALL_DESCRIPTION =
  "Illustrative historical stress tests showing how PitchSlayer responds to four hand-selected strategic scenarios.";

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
        alt: "PitchSlayer verdict desk with a warm judgment paper and red PIVOT stamp",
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
        <AppHeader section={zh ? "判决档案馆" : "Hall of Verdicts"} showHomeLink tone="courtroom" locale={locale} />

        <section className={styles.intro}>
          <span className={styles.eyebrow}>{zh ? "示例历史压力测试" : "Illustrative historical stress tests"}</span>
          <h1>{zh ? "判决引擎如何回应典型的战略失败与成功？" : "How does the verdict engine react to familiar strategic failures and wins?"}</h1>
          <p>
            {zh
              ? "这四个手工挑选的案例隐藏了公司名称，但保留了可识别线索。历史背景专为本次展示整理，每个模型回答只生成一次并固定保存。"
              : "These four hand-selected prompts conceal company names, but still contain recognizable clues. Their historical context was written for this showcase, then each model response was generated once and frozen."}
          </p>
          <p>
            {zh
              ? "这是产品演示，不是盲测基准、准确率研究，也不能证明该引擎可以预测商业结果。"
              : "This is a product demonstration, not a blind benchmark, accuracy study, or proof that the engine predicts business outcomes."}
          </p>
          <div className={styles.meta}>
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
              ? "手工选择的案例可能受到后见之明和选择偏差影响。固定的判决与分数只是演练启发式结果，不是中立评测集或投资建议。"
              : "Hand-selected scenarios can reflect hindsight and selection bias. Frozen verdicts and scores are rehearsal heuristics, not a neutral evaluation set or investment advice."}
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
