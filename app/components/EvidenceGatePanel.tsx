"use client";

import Link from "next/link";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type {
  BriefSnapshot,
  EvidenceDomain,
  NextExperiment,
  VentureAssessment,
} from "@/lib/types";
import { normalizeBrief } from "@/lib/rubric";
import styles from "../home.module.css";

const LABELS: Record<EvidenceDomain, { en: string; zh: string }> = {
  customerProblem: { en: "Customer problem", zh: "客户问题" },
  valueBehavior: { en: "Value & behavior", zh: "价值与行为" },
  feasibility: { en: "Feasibility", zh: "可行性" },
  viability: { en: "Business viability", zh: "商业可持续性" },
  advantage: { en: "Competitive advantage", zh: "竞争优势" },
};

interface EvidenceGatePanelProps {
  assessment: VentureAssessment;
  brief: BriefSnapshot;
  nextExperiment?: NextExperiment;
  locale: AppLocale;
}

const EVIDENCE_KIND_LABELS = {
  claim: { en: "Claim only", zh: "只有主张" },
  secondary: { en: "Secondary research", zh: "二手资料" },
  interview: { en: "First-hand interview", zh: "一手访谈" },
  behavior: { en: "Observed behavior", zh: "观察行为" },
  commitment: { en: "Economic commitment", zh: "经济承诺" },
} as const;

const EVIDENCE_DIRECTION_LABELS = {
  untested: { en: "Untested", zh: "尚未测试" },
  supports: { en: "Supports hypothesis", zh: "支持当前假设" },
  mixed: { en: "Mixed / uncertain", zh: "混合 / 不确定" },
  contradicts: { en: "Contradicts hypothesis", zh: "反驳当前假设" },
} as const;

const EVIDENCE_LEVELS = [0, 1, 2, 3, 4] as const;

export function EvidenceGatePanel({
  assessment,
  brief,
  nextExperiment,
  locale,
}: EvidenceGatePanelProps) {
  const zh = isChineseLocale(locale);
  const submitted = normalizeBrief(brief);
  const stageLabel =
    submitted.ventureStage === "explore"
      ? "Explore"
      : submitted.ventureStage === "validate"
        ? "Validate"
        : "Commit";
  const kindLabel = EVIDENCE_KIND_LABELS[submitted.evidenceKind];
  const directionLabel = EVIDENCE_DIRECTION_LABELS[submitted.evidenceDirection];

  return (
    <div className={styles.evidenceAssessment}>
      <section
        className={styles.nextExperiment}
        aria-labelledby="submitted-evidence-snapshot-title"
        data-testid="submitted-evidence-snapshot"
      >
        <span>{zh ? "提交证据快照" : "Submitted evidence snapshot"}</span>
        <h3 id="submitted-evidence-snapshot-title">
          {zh ? "F1 · 创始人自述 · 已冻结用于本次判决" : "F1 · Self-reported · Frozen for this verdict"}
        </h3>
        <p>
          {zh
            ? "以下内容按提交时原样记录，未经 PitchSlayer 独立核验；分享前请检查机密或可识别信息。"
            : "Recorded as submitted and not independently verified by PitchSlayer; review confidential or identifying details before sharing."}
        </p>
        <dl>
          <div>
            <dt>{zh ? "阶段" : "Stage"}</dt>
            <dd>{stageLabel}</dd>
          </div>
          <div>
            <dt>{zh ? "证据类型" : "Evidence type"}</dt>
            <dd>{zh ? kindLabel.zh : kindLabel.en} (E{assessment.founderEvidenceLevel})</dd>
          </div>
          <div>
            <dt>{zh ? "独立数据点" : "Independent data points"}</dt>
            <dd>{submitted.evidenceCount}</dd>
          </div>
          <div>
            <dt>{zh ? "结果方向" : "Direction"}</dt>
            <dd>{zh ? directionLabel.zh : directionLabel.en}</dd>
          </div>
          <div>
            <dt>{zh ? "当前替代方案" : "Current alternative"}</dt>
            <dd>{submitted.currentAlternative || (zh ? "未提交" : "Not submitted")}</dd>
          </div>
          <div>
            <dt>{zh ? "观察摘要" : "Evidence summary"}</dt>
            <dd>{submitted.evidenceSummary || (zh ? "未提交观察结果" : "No observation submitted")}</dd>
          </div>
        </dl>
      </section>

      <div className={styles.evidenceAssessmentSummary}>
        <div>
          <span>{zh ? "阶段门槛完成率" : "Stage-gate completion"}</span>
          <strong>{assessment.readiness}%</strong>
          <small>
            {assessment.passedGates}/{assessment.totalGates} {zh ? "项通过" : "gates passed"}
          </small>
        </div>
        <dl>
          <div>
            <dt>{zh ? "阶段" : "Stage"}</dt>
            <dd>{stageLabel}</dd>
          </div>
          <div>
            <dt>{zh ? "证据上限" : "Evidence ceiling"}</dt>
            <dd>E{assessment.evidenceCap}</dd>
          </div>
          <div>
            <dt>{zh ? "稳健性" : "Robustness"}</dt>
            <dd>{assessment.robustness === "stable" ? (zh ? "稳定" : "Stable") : (zh ? "敏感" : "Sensitive")}</dd>
          </div>
        </dl>
      </div>

      <section className={styles.evidenceGapMap} aria-labelledby="evidence-gap-map-title">
        <div className={styles.evidenceGapHeader}>
          <div>
            <span>{zh ? "可视化证据审计" : "Visual evidence audit"}</span>
            <h3 id="evidence-gap-map-title">{zh ? "证据缺口图" : "Evidence gap map"}</h3>
          </div>
          <div className={styles.evidenceGapLegend} aria-label={zh ? "图例" : "Legend"}>
            <span data-marker="observed">{zh ? "已观察" : "Observed"}</span>
            <span data-marker="required">{zh ? "阶段要求" : "Required"}</span>
          </div>
        </div>
        <ol className={styles.evidenceGateList} data-testid="evidence-gap-map">
          {assessment.gateResults.map((gate) => {
            const label = LABELS[gate.domain];
            return (
              <li
                key={gate.domain}
                data-domain={gate.domain}
                data-observed-level={gate.observedLevel}
                data-required-level={gate.requiredLevel}
                data-passed={gate.passed || undefined}
              >
                <div>
                  <strong>{zh ? label.zh : label.en}</strong>
                  <span>{gate.passed ? (zh ? "通过" : "PASS") : (zh ? "缺口" : "GAP")}</span>
                </div>
                <div className={styles.evidenceLevelMap} aria-hidden="true">
                  {EVIDENCE_LEVELS.map((level) => (
                    <span
                      key={level}
                      data-observed={level === gate.observedLevel || undefined}
                      data-required={level === gate.requiredLevel || undefined}
                    >
                      <i />
                      <small>E{level}</small>
                    </span>
                  ))}
                </div>
                <p>
                  E{gate.observedLevel} {zh ? "已观察" : "observed"} · E{gate.requiredLevel}{" "}
                  {zh ? "阶段要求" : "required"}
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      <details className={styles.scoreRationalePanel}>
        <summary>{zh ? "查看逐项证据引用" : "Inspect evidence references"}</summary>
        <ol>
          {assessment.gateResults.map((gate) => {
            const label = LABELS[gate.domain];
            return (
              <li key={gate.domain}>
                <div>
                  <strong>{zh ? label.zh : label.en}</strong>
                  <span>E{gate.observedLevel}</span>
                </div>
                <p>{assessment.rationales[gate.domain]}</p>
              </li>
            );
          })}
        </ol>
        <p className={styles.scoreRationaleCaveat}>
          {zh
            ? "F1 是创始人自述证据；W1–W8 是未独立核验的网页摘要。证据等级不是成功概率。"
            : "F1 is founder-declared evidence; W1–W8 are independently unverified web snippets. Evidence level is not a success probability."}
        </p>
      </details>

      {nextExperiment ? (
        <article className={styles.nextExperiment}>
          <span>{zh ? "下一项预注册实验" : "Next precommitted experiment"}</span>
          <h3>{nextExperiment.hypothesis}</h3>
          <p>{nextExperiment.method}</p>
          <dl>
            <div>
              <dt>{zh ? "指标" : "Metric"}</dt>
              <dd>{nextExperiment.metric}</dd>
            </div>
            <div>
              <dt>{zh ? "通过" : "Pass"}</dt>
              <dd>{nextExperiment.passThreshold}</dd>
            </div>
            <div>
              <dt>{zh ? "失败" : "Fail"}</dt>
              <dd>{nextExperiment.failThreshold}</dd>
            </div>
            <div>
              <dt>{zh ? "时限" : "Timebox"}</dt>
              <dd>{nextExperiment.timebox}</dd>
            </div>
          </dl>
        </article>
      ) : null}

      <Link className={styles.methodologyLink} href={zh ? "/methodology?lang=zh-CN" : "/methodology"}>
        {zh ? "查看来源、E0–E4 与决策规则" : "See sources, E0–E4, and decision rules"}
      </Link>
    </div>
  );
}
