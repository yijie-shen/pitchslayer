"use client";

import Link from "next/link";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type { Scorecard, ScorecardKey, ScoreRationales } from "@/lib/types";
import styles from "../home.module.css";

const ROWS: Array<{ key: ScorecardKey; en: string; zh: string }> = [
  { key: "pain", en: "Pain", zh: "痛点" },
  { key: "differentiation", en: "Differentiation", zh: "差异化" },
  { key: "feasibility", en: "Feasibility", zh: "可行性" },
  { key: "substitutionResistance", en: "Substitution resistance", zh: "抗替代性" },
  { key: "demoPotential", en: "Demo potential", zh: "演示潜力" },
];

interface ScoreRationalePanelProps {
  scorecard: Scorecard;
  rationales?: ScoreRationales;
  locale: AppLocale;
}

export function ScoreRationalePanel({
  scorecard,
  rationales,
  locale,
}: ScoreRationalePanelProps) {
  const zh = isChineseLocale(locale);
  return (
    <details className={styles.scoreRationalePanel}>
      <summary>{zh ? "为什么这样打分？" : "Why these scores?"}</summary>
      <ol>
        {ROWS.map((row) => (
          <li key={row.key}>
            <div>
              <strong>{zh ? row.zh : row.en}</strong>
              <span>{scorecard[row.key]}/10</span>
            </div>
            <p>
              {rationales?.[row.key] ??
                (zh
                  ? "此旧版结果没有保存逐项理由；请按当前 rubric 重新运行后再判断。"
                  : "This legacy result did not save a per-dimension reason; rerun it under the current rubric before relying on it.")}
            </p>
          </li>
        ))}
      </ol>
      <p className={styles.scoreRationaleCaveat}>
        {zh
          ? "这些理由来自演练 rubric 和当前可见证据，不是事实认证，也不是创业成功概率。"
          : "These reasons apply the rehearsal rubric to visible evidence. They are not fact certification or a probability of startup success."}
      </p>
      <Link className={styles.methodologyLink} href={zh ? "/methodology?lang=zh-CN" : "/methodology"}>
        {zh ? "查看完整 rubric、权重与限制" : "See the full rubric, weights, and limitations"}
      </Link>
    </details>
  );
}
