"use client";

import {
  ArrowRight,
  LockSimple,
  PencilSimple,
  ShieldCheck,
  WarningCircle,
} from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import type { Ref } from "react";
import {
  AGENTS,
  defenseEntryScore,
  type BriefSnapshot,
  type VerdictResult,
} from "@/lib/types";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import { EvidencePanel } from "./EvidencePanel";
import { EvidenceGatePanel } from "./EvidenceGatePanel";
import { ProjectionAperture } from "./ProjectionAperture";
import { ScoreRationalePanel } from "./ScoreRationalePanel";
import styles from "../home.module.css";

const SCORE_ROWS: [keyof VerdictResult["scorecard"], string][] = [
  ["pain", "Pain"],
  ["differentiation", "Differentiation"],
  ["feasibility", "Feasibility"],
  ["substitutionResistance", "Substitution resistance"],
  ["demoPotential", "Demo potential"],
];

const PANEL_LENSES = [
  { name: AGENTS[0], role: "Venture capitalist", lens: "Market & moat" },
  { name: AGENTS[1], role: "Target customer", lens: "Urgency & switching" },
  { name: AGENTS[2], role: "Product lead", lens: "Scope & delivery" },
] as const;

function scoreRowBand(value: number): "high" | "mid" | "low" {
  if (value >= 7) return "high";
  if (value >= 4) return "mid";
  return "low";
}

interface VerdictStageProps {
  result: VerdictResult;
  brief: BriefSnapshot;
  onEnterDefense: () => void;
  onEditBrief: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  locale?: AppLocale;
}

function provenanceSummary(result: VerdictResult, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  const { provenance } = result;
  if (provenance.degraded) return zh ? "实时请求已降级为确定性演示输出" : "Live request fell back to deterministic demo output";
  if (provenance.generationMode === "live") {
    const provider =
      provenance.provider === "deepseek"
        ? provenance.model === "deepseek-v4-flash"
          ? "DeepSeek V4 Flash"
          : provenance.model === "deepseek-v4-pro"
            ? "DeepSeek V4 Pro"
            : "DeepSeek"
        : provenance.provider === "anthropic"
          ? "Claude"
          : "Live model";
    return provenance.evidenceMode === "cached-demo"
      ? zh ? `${provider} 分析；缓存示例未计入证据等级` : `${provider} analysis; cached samples did not raise evidence levels`
      : zh ? `${provider} 分析，使用最高 E1 的实时网页摘要` : `${provider} analysis with live web snippets capped at E1`;
  }
  if (provenance.evidenceMode === "live-search") {
    return zh
      ? "确定性 fallback；实时网页摘要最高只允许 E1"
      : "Deterministic fallback; live web snippets are capped at E1";
  }
  return zh ? "确定性 fallback；缓存示例未计入证据等级" : "Deterministic fallback; cached samples did not raise evidence levels";
}

export function VerdictStage({
  result,
  brief,
  onEnterDefense,
  onEditBrief,
  headingRef,
  locale = "en",
}: VerdictStageProps) {
  const reduceMotion = useReducedMotion();
  const zh = isChineseLocale(locale);
  const entryScore = defenseEntryScore(result);
  const reveal = reduceMotion
    ? undefined
    : {
        hidden: { opacity: 0, transform: "translate3d(0, 14px, 0)" },
        show: (index: number) => ({
          opacity: 1,
          transform: "translate3d(0, 0, 0)",
          transition: {
            duration: 0.48,
            delay: index * 0.05,
            ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
          },
        }),
      };

  return (
    <section className={styles.verdictStage} aria-labelledby="verdict-heading">
      <motion.div
        className={styles.verdictSummary}
        role="region"
        aria-label={zh ? "判决文书" : "Verdict document"}
        tabIndex={0}
        variants={reveal}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
        custom={0}
      >
        <div className={styles.documentMeta} aria-hidden="true">
          <span>{zh ? "案件 01" : "Case 01"}</span>
          <strong>{zh ? "演练判决" : "Rehearsal verdict"}</strong>
          <span>PS / 2026</span>
        </div>
        <span className={styles.panelLabel}>{zh ? "当前规则建议" : "The rubric suggests"}</span>
        <h1
          id="verdict-heading"
          ref={headingRef}
          tabIndex={-1}
          className={styles.verdictWord}
          data-verdict={result.verdict.toLowerCase()}
        >
          <motion.span
            style={{ display: "inline-block", transformOrigin: "50% 60%" }}
            initial={reduceMotion ? false : { scale: 2.4, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 430, damping: 26, mass: 0.9, delay: 0.16 }
            }
          >
            {result.verdict}
          </motion.span>
        </h1>
        <div className={styles.verdictCopy}>
          <span>{zh ? "残酷真相" : "Brutal truth"}</span>
          <p>{result.brutalTruth}</p>
        </div>
        <div className={styles.verdictCopy}>
          <span>{result.verdict === "PIVOT" ? (zh ? "转向指令" : "Pivot directive") : (zh ? "下一步" : "Next move")}</span>
          <p>{result.recommendedPivot}</p>
        </div>
        <div className={styles.documentSeal} aria-hidden="true">
          <span>{zh ? "已完成压力审查" : "Reviewed under pressure"}</span>
          <strong>{zh ? "PitchSlayer 评审团" : "PitchSlayer panel"}</strong>
          <i />
        </div>
      </motion.div>

      <motion.section
        className={styles.scorecard}
        aria-label={zh ? "判决评分表" : "Verdict scorecard"}
        variants={reveal}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
        custom={1}
      >
        <div className={styles.sectionHeading}>
          <span>
            {result.assessment
              ? zh
                ? "创业证据门槛"
                : "Venture evidence gates"
              : zh
                ? "旧版判决评分表"
                : "Legacy verdict scorecard"}
          </span>
          <strong>{zh ? "案件 01" : "Case 01"}</strong>
        </div>
        <div className={styles.entryScore}>
          <span>
            {result.assessment
              ? zh
                ? "答辩表现从中性 50 开始，不改变创业判定"
                : "Defense starts at neutral 50 and never changes the venture decision"
              : zh
                ? "旧版答辩入场分"
                : "Legacy survival entry score"}
          </span>
          <div
            className={styles.entryScoreValue}
            role="meter"
            aria-label={zh ? "答辩入场分" : "Survival entry score"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={entryScore}
          >
            <strong>{entryScore}</strong>
            <span>/100</span>
          </div>
          <div className={styles.entryScoreTrack} aria-hidden="true">
            <motion.span
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: entryScore / 100 }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }
              }
            />
          </div>
        </div>
        {result.assessment ? (
          <EvidenceGatePanel
            assessment={result.assessment}
            brief={brief}
            nextExperiment={result.nextExperiment}
            locale={locale}
          />
        ) : (
          <>
            <div className={styles.sectionHeading}>
              <span>{zh ? "旧版压力图谱" : "Legacy pressure map"}</span>
              <strong>{zh ? "满分 10" : "Out of 10"}</strong>
            </div>
            <dl>
              {SCORE_ROWS.map(([key, label], index) => (
                <div key={key} data-band={scoreRowBand(result.scorecard[key])}>
                  <dt>{zh ? ({ Pain: "痛点", Differentiation: "差异化", Feasibility: "可行性", "Substitution resistance": "抗替代性", "Demo potential": "演示潜力" } as Record<string, string>)[label] : label}</dt>
                  <dd>
                    <strong>{result.scorecard[key]}</strong>
                    <span>/10</span>
                  </dd>
                  <span className={styles.scoreTrack} aria-hidden="true">
                    <motion.span
                      className={styles.scoreFill}
                      initial={reduceMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: result.scorecard[key] / 10 }}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : {
                              duration: 0.58,
                              delay: 0.16 + index * 0.05,
                              ease: [0.22, 1, 0.36, 1],
                            }
                      }
                    />
                  </span>
                </div>
              ))}
            </dl>
            <ScoreRationalePanel
              scorecard={result.scorecard}
              rationales={result.scoreRationales}
              locale={locale}
            />
          </>
        )}
        <div className={styles.provenanceNote}>
          {result.provenance.degraded ? (
            <WarningCircle size={17} weight="regular" aria-hidden="true" />
          ) : (
            <ShieldCheck size={17} weight="regular" aria-hidden="true" />
          )}
          <span>
            {provenanceSummary(result, locale)} · {result.assessment
              ? zh
                ? "证据门槛判定；F1 为创始人自述；不是成功概率或投资建议"
                : "Evidence-gated decision; F1 is founder-declared; not a success probability or investment advice"
              : zh
                ? "旧版启发式演练评分；不构成投资建议"
                : "Legacy rehearsal heuristic; not investment advice"}
          </span>
        </div>
      </motion.section>

      <motion.div
        className={styles.evidenceRail}
        variants={reveal}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
        custom={2}
      >
        <div className={styles.juryHeading}>
          <div>
          <span>{zh ? "评审名单" : "Panel roster"}</span>
          <strong>{zh ? "三种视角，一次裁决。" : "Three lenses. One call."}</strong>
          </div>
          <span>03</span>
        </div>
        <ul className={styles.juryRoster}>
          {PANEL_LENSES.map((member) => (
            <li key={member.name} data-agent={member.name}>
              <span className={styles.jurorShape} aria-hidden="true" />
              <span className={styles.jurorCopy}>
                <strong>{member.name}</strong>
                <small>{zh ? (member.name.includes("VC") ? "风险投资人" : member.name.includes("Customer") ? "目标用户" : "产品负责人") : member.role}</small>
              </span>
              <span className={styles.jurorLens}>{zh ? (member.name.includes("VC") ? "市场与壁垒" : member.name.includes("Customer") ? "紧迫性与切换" : "范围与交付") : member.lens}</span>
            </li>
          ))}
        </ul>
        <EvidencePanel evidence={result.evidence} provenance={result.provenance} locale={locale} />
      </motion.div>

      <motion.footer
        className={styles.verdictCommand}
        variants={reveal}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
        custom={3}
      >
        <div className={styles.validatedBrief}>
          <span>
            {zh ? "已锁定简报" : "Validated brief"} <LockSimple size={14} weight="regular" aria-hidden="true" />
          </span>
          <strong>{brief.idea}</strong>
          <p>{brief.targetUser || (zh ? "未填写目标用户" : "Target user not specified")}</p>
        </div>
        <button className={styles.editButton} type="button" onClick={onEditBrief}>
          <PencilSimple size={17} weight="regular" aria-hidden="true" />
          {zh ? "编辑简报" : "Edit brief"}
        </button>
        <button className={styles.defenseButton} type="button" onClick={onEnterDefense}>
          <span>{zh ? "进入答辩室" : "Enter defense room"}</span>
          <ArrowRight size={19} weight="bold" aria-hidden="true" />
        </button>
      </motion.footer>
    </section>
  );
}

interface EmptyVerdictStageProps {
  idea: string;
  targetUser: string;
  locale?: AppLocale;
}

export function EmptyVerdictStage({ idea, targetUser, locale = "en" }: EmptyVerdictStageProps) {
  return (
    <section className={styles.emptyProjection} aria-labelledby="empty-projection-title">
      <ProjectionAperture
        idea={idea}
        targetUser={targetUser}
        headingId="empty-projection-title"
        locale={locale}
      />
    </section>
  );
}
