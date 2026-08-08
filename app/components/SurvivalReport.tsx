"use client";

import { ArrowLeft, ChartLineUp, Repeat, Trophy } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PdfReportButton } from "@/app/components/PdfReportButton";
import { ShareCardButton } from "@/app/components/ShareCardButton";
import { recordSession, type SessionRecordResult } from "@/lib/history";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type { BriefSnapshot, Provenance, QA, VerdictResult } from "@/lib/types";
import styles from "../arena/arena.module.css";

interface SurvivalReportProps {
  score: number;
  history: QA[];
  weakest: QA[];
  onReplay: () => void;
  historyScope: string;
  runId?: string;
  provenance: Provenance;
  entryScore: number;
  scorePath: number[];
  brief: BriefSnapshot;
  verdict: VerdictResult;
  locale: AppLocale;
}

function scoreBand(score: number): "strong" | "mixed" | "weak" {
  if (score >= 80) return "strong";
  if (score >= 45) return "mixed";
  return "weak";
}

function outcome(score: number, locale: AppLocale): { label: string; summary: string } {
  const zh = isChineseLocale(locale);
  if (score >= 80) {
    return {
      label: zh ? "达到演练阈值" : "Rehearsal threshold met",
      summary: zh
        ? "你的回答经受住了这轮压力测试。这个答辩分不改变创业证据判定；继续补强最低分回答，并由真实导师或用户复核。"
        : "Your answers held up in this rehearsal. This defense score does not change the venture-evidence decision; tighten the weakest answer and have a real mentor or user review it.",
    };
  }
  if (score >= 45) {
    return {
      label: zh ? "仍然站得住" : "Still standing",
      summary: zh
        ? "这次答辩仍然站得住，但部分回答依赖假设。它衡量论证表现，不是项目成功率。"
        : "The defense still stands, but some answers rely on assumptions. This measures argument quality, not venture success.",
    };
  }
  return {
    label: zh ? "上桌前继续排练" : "Rehearse before the room",
    summary: zh
      ? "核心论证在压力下失守。先修复最薄弱的证据，再次发起答辩。"
      : "The core argument broke under pressure. Repair the weakest evidence before you pitch again.",
  };
}

export function SurvivalReport({
  score,
  history,
  weakest,
  onReplay,
  historyScope,
  runId,
  provenance,
  entryScore,
  scorePath,
  brief,
  verdict,
  locale,
}: SurvivalReportProps) {
  const zh = isChineseLocale(locale);
  const reduceMotion = useReducedMotion();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const recordedRef = useRef(false);
  const [personal, setPersonal] = useState<SessionRecordResult | null>(null);
  const band = scoreBand(score);
  const result = outcome(score, locale);
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.48, ease: [0.22, 1, 0.36, 1] as const };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => headingRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    setPersonal(recordSession(score, historyScope, runId));
  }, [historyScope, runId, score]);

  const personalCopy = !personal
    ? null
    : personal.previous === null
      ? score >= 100
        ? zh
          ? "首次记录完成。满分——下次试试更难的想法。"
          : "Run 1 logged. A perfect score — defend a harder idea next."
        : zh
          ? `首次记录完成。下一次目标：超过 ${score}/100。`
          : `Run 1 logged. ${score}/100 is the score to beat.`
      : personal.isNewBest
        ? zh
          ? `新的个人最佳——此前为 ${personal.previous}。`
          : `New personal best — previous was ${personal.previous}.`
        : personal.best === score
          ? zh
            ? `追平个人最佳 ${personal.best}。`
            : `Matched your personal best of ${personal.best}.`
          : zh
            ? `个人最佳 ${personal.best}，还差 ${personal.best - score} 分。`
            : `Personal best ${personal.best}. ${personal.best - score} points to beat it.`;

  return (
    <motion.section
      className={styles.report}
      data-band={band}
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={transition}
      aria-labelledby="survival-report-title"
    >
      <div className={styles.reportLead}>
        <div className={styles.sectionHeading}>
          <span>{zh ? "答辩报告" : "Survival report"}</span>
          <span>{zh ? `${history.length} 轮已完成` : `${history.length} rounds complete`}</span>
        </div>
        <ChartLineUp className={styles.reportIcon} size={28} weight="regular" aria-hidden="true" />
        <p className={styles.reportEyebrow}>{zh ? "最终演练分" : "Final rehearsal score"}</p>
        <div
          className={styles.reportScore}
          role="meter"
          aria-label={zh ? "最终演练分" : "Final rehearsal score"}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={score}
        >
          <strong>{score}</strong>
          <span>/100</span>
        </div>
        <h1 ref={headingRef} id="survival-report-title" tabIndex={-1}>
          {result.label}
        </h1>
        <p>{result.summary}</p>
        <p className={styles.reportScoreCaveat}>
          {zh
            ? "45 与 80 只是答辩表现反馈分段；它们不参与 BUILD/TEST/PIVOT/KILL，也不是融资准备度或成功概率。"
            : "45 and 80 are defense-performance feedback bands. They do not affect BUILD/TEST/PIVOT/KILL and are not funding-readiness or success probabilities."}
        </p>
        {personalCopy ? (
          <p className={styles.personalBest} data-new={personal?.isNewBest || undefined}>
            <Trophy size={15} weight="regular" aria-hidden="true" />
            {personalCopy}
          </p>
        ) : null}
        <div className={styles.reportActions}>
          <PdfReportButton
            className={styles.primaryAction}
            score={score}
            label={result.label}
            history={history}
            weakest={weakest}
            provenance={provenance}
            entryScore={entryScore}
            scorePath={scorePath}
            brief={brief}
            verdict={verdict}
            locale={locale}
            runId={runId}
          />
          <ShareCardButton
            className={styles.secondaryAction}
            score={score}
            label={result.label}
            rounds={history.length}
            weakest={weakest[0]}
            provenance={provenance}
            entryScore={entryScore}
            scorePath={scorePath}
            idea={brief.idea}
            ventureVerdict={verdict.verdict}
            locale={locale}
          />
          <button type="button" className={styles.secondaryAction} onClick={onReplay}>
            <Repeat size={18} weight="bold" aria-hidden="true" />
            {zh ? "重新答辩" : "Rehearse again"}
          </button>
          <Link href={zh ? "/?lang=zh-CN" : "/"} className={styles.secondaryAction}>
            <ArrowLeft size={18} weight="bold" aria-hidden="true" />
            {zh ? "测试新想法" : "Test a new idea"}
          </Link>
        </div>
      </div>

      <div className={styles.reportFindings}>
        <div className={styles.sectionHeading}>
          <span>{zh ? "最薄弱的答辩" : "Weakest defenses"}</span>
          <span>{zh ? `最低 ${Math.min(3, weakest.length)} 项` : `Bottom ${Math.min(3, weakest.length)}`}</span>
        </div>
        {weakest.length > 0 ? (
          <ol className={styles.weakestList}>
            {weakest.map((item, index) => (
              <li key={`${item.question}-${index}`}>
                <div>
                  <span>{item.agent}</span>
                  <strong>{item.score}/10</strong>
                </div>
                <h2>{item.question}</h2>
                <p>{item.critique}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.noFindings}>
            {zh ? "本报告没有可恢复的已评分回答。" : "No scored answers were recovered for this report."}
          </p>
        )}
      </div>
    </motion.section>
  );
}
