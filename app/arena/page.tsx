"use client";

import {
  CaretDown,
  ShieldWarning,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatedScore } from "@/app/components/AnimatedScore";
import { AnswerDock } from "@/app/components/AnswerDock";
import { AppHeader } from "@/app/components/AppHeader";
import { useCourtroomScene } from "@/app/components/CourtroomExperience";
import { DefenseTranscript } from "@/app/components/DefenseTranscript";
import { SurvivalReport } from "@/app/components/SurvivalReport";
import { useCombatSession, type StorageStatus } from "@/app/hooks/useCombatSession";
import { useHydrated } from "@/app/hooks/useHydrated";
import { useDocumentLocale } from "@/app/hooks/useDocumentLocale";
import { detectAppLocale, isChineseLocale, localizedRuntimeError, type AppLocale } from "@/lib/locale";
import { AGENTS, MAX_ROUNDS, RUBRIC_VERSION, SCORE_MODEL, type BriefSnapshot, type Provenance, type QA } from "@/lib/types";
import type { CourtroomJudge } from "@/app/components/ProjectionRoomScene";
import styles from "./arena.module.css";

function initials(agent: string): string {
  return agent
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function courtroomJudge(agent?: string): CourtroomJudge | null {
  if (!agent) return null;
  if (agent.includes("Marcus") || agent.includes("VC")) return "vc";
  if (agent.includes("Priya") || agent.includes("Customer")) return "customer";
  return "pm";
}

function subscribeQueryLocale(callback: () => void): () => void {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function queryLocaleSnapshot(): AppLocale | null {
  const value = new URLSearchParams(window.location.search).get("lang");
  return value === "zh" || value === "zh-CN" ? "zh-CN" : null;
}

function queryLocaleServerSnapshot(): AppLocale | null {
  return null;
}

function agentRole(agent: string, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (agent.includes("VC")) return zh ? "风险投资人" : "Venture capitalist";
  if (agent.includes("Customer")) return zh ? "目标用户" : "Target customer";
  return zh ? "产品负责人" : "Product lead";
}

function scoreBand(score: number, history: QA[]): "neutral" | "strong" | "mixed" | "weak" {
  if (history.length === 0) return "neutral";
  if (score >= 80) return "strong";
  if (score >= 45) return "mixed";
  return "weak";
}

function survivalLabel(score: number, history: QA[], locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (history.length === 0) return zh ? "尚未评分" : "Unscored";
  if (score >= 80) return zh ? "达到演练阈值" : "Rehearsal threshold met";
  if (score >= 45) return zh ? "仍在场上" : "Still standing";
  return zh ? "需要继续演练" : "Needs rehearsal";
}

function modeLabel(provenance: Provenance, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (provenance.degraded) return zh ? "备用评分" : "Offline";
  if (provenance.generationMode !== "live") return zh ? "演示评分" : "Demo grading";
  if (provenance.provider === "deepseek") return zh ? "DeepSeek 实时" : "DeepSeek live";
  if (provenance.provider === "anthropic") return zh ? "Claude 实时" : "Claude live";
  return zh ? "实时评分" : "Live grading";
}

interface BriefContentProps {
  brief: BriefSnapshot;
  provenance: Provenance;
  round: number;
  activeAgent?: string;
  locale: AppLocale;
  onFocusAgent?: (agent: string) => void;
}

function BriefContent({
  brief,
  provenance,
  round,
  activeAgent,
  locale,
  onFocusAgent,
}: BriefContentProps) {
  const [expanded, setExpanded] = useState(false);
  const zh = isChineseLocale(locale);
  const canExpand = `${brief.idea}${brief.targetUser}`.length > 180;
  return (
    <>
      <div className={styles.briefCopy} data-expanded={expanded || undefined}>
        <span>{zh ? "案件简报" : "Case brief"}</span>
        <strong>{brief.idea}</strong>
        <p>{brief.targetUser || (zh ? "未填写目标用户。" : "No target user specified.")}</p>
        {canExpand ? (
          <button
            className={styles.briefToggle}
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? (zh ? "收起" : "Collapse") : (zh ? "展开完整简报" : "Expand full brief")}
          </button>
        ) : null}
      </div>

      <div className={styles.rosterBlock}>
        <span className={styles.railLabel}>{zh ? "评审名单" : "Panel roster"}</span>
        <ul className={styles.roster} data-panel-active={activeAgent ? true : undefined}>
          {AGENTS.map((agent) => (
            <li key={agent} data-active={activeAgent === agent || undefined}>
              <button
                type="button"
                aria-pressed={activeAgent === agent}
                onClick={() => onFocusAgent?.(agent)}
              >
                <span className={styles.avatar} data-agent={agent} aria-hidden="true">
                  {initials(agent)}
                </span>
                <span className={styles.agentCopy}>
                  <strong>{agent}</strong>
                  <small>{agentRole(agent, locale)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <dl className={styles.briefStats}>
        <div>
          <dt>{zh ? "轮次" : "Round"}</dt>
          <dd>
            {round}/{MAX_ROUNDS}
          </dd>
        </div>
        <div>
          <dt>{zh ? "模式" : "Mode"}</dt>
          <dd>{modeLabel(provenance, locale)}</dd>
        </div>
      </dl>
    </>
  );
}

interface ScoreRailProps {
  score: number;
  history: QA[];
  weakest: QA[];
  entryScore: number;
  scorePath: number[];
  locale: AppLocale;
}

function ScoreRail({ score, history, weakest, entryScore, scorePath, locale }: ScoreRailProps) {
  const band = scoreBand(score, history);
  const zh = isChineseLocale(locale);
  const activeTicks = Math.max(0, Math.min(10, Math.ceil(score / 10)));
  const latestDelta = scorePath.length > 1 ? scorePath.at(-1)! - scorePath.at(-2)! : 0;
  // The latest critique already has its own panel in the transcript; only
  // surface a weakest point here once it is a different, older answer.
  const latest = history[history.length - 1];
  const weakPoint =
    history.length >= 2 && weakest[0] !== latest ? weakest[0] : undefined;

  return (
    <aside className={styles.scoreRail} data-band={band} aria-label={zh ? "评审总分" : "Panel score"}>
      <div className={styles.sectionHeading}>
        <span>{zh ? "评审总分" : "Panel score"}</span>
        <span>{survivalLabel(score, history, locale)}</span>
      </div>
      <div
        className={styles.scoreValue}
        role="meter"
        aria-label={zh ? "当前评审总分" : "Current panel score"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
      >
        <AnimatedScore value={score} />
        <span>/100</span>
      </div>
      <div className={styles.scoreTicks} aria-hidden="true">
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} data-active={index < activeTicks || undefined} />
        ))}
      </div>
      <div className={styles.scoreTrajectory} aria-label={zh ? "答辩分数轨迹" : "Defense score trajectory"}>
        <div>
          <span>{zh ? "入场" : "Entry"} {entryScore}</span>
          {history.length > 0 ? (
            <strong data-delta={latestDelta < 0 ? "down" : latestDelta > 0 ? "up" : "held"}>
              {zh ? "本轮" : "Round"} {latestDelta > 0 ? `+${latestDelta}` : latestDelta}
            </strong>
          ) : null}
        </div>
        <ol aria-hidden="true">
          {scorePath.map((value, index) => (
            <li key={`${index}-${value}`}>
              <i />
              <span>{value}</span>
            </li>
          ))}
        </ol>
      </div>
      {history.length > 0 ? (
        <span className="sr-only" role="status" aria-live="polite">
          {zh
            ? `本轮${latestDelta > 0 ? `加 ${latestDelta}` : latestDelta < 0 ? `减 ${Math.abs(latestDelta)}` : "持平"}，当前 ${score}/100。`
            : `Round ${latestDelta > 0 ? `plus ${latestDelta}` : latestDelta < 0 ? `minus ${Math.abs(latestDelta)}` : "held"}; current score ${score} out of 100.`}
        </span>
      ) : null}
      <div className={styles.weakPoint}>
        <span className={styles.railLabel}>{zh ? "最薄弱处" : "Weakest point"}</span>
        {weakPoint ? (
          <>
            <strong>{weakPoint.agent}</strong>
            <p>{weakPoint.critique}</p>
          </>
        ) : (
          <p>
            {history.length === 0
              ? zh ? "还没有已评分回答。" : "No answer has been scored yet."
              : zh ? "随着轮次推进，这里会记录你的最低分回答。" : "Your lowest-scoring answer is tracked here as rounds accumulate."}
          </p>
        )}
      </div>
    </aside>
  );
}

interface SessionBoundaryProps {
  status: StorageStatus;
  onClear: () => void;
  locale: AppLocale;
}

function SessionBoundary({ status, onClear, locale }: SessionBoundaryProps) {
  const zh = isChineseLocale(locale);
  const hydrating = status === "hydrating";
  const invalid = status === "invalid";

  return (
    <section className={styles.statePanel} aria-labelledby="arena-state-title" aria-busy={hydrating}>
      {invalid ? (
        <WarningCircle size={28} weight="regular" aria-hidden="true" />
      ) : (
        <ShieldWarning size={28} weight="regular" aria-hidden="true" />
      )}
      <span>
        {hydrating
          ? zh ? "正在恢复会话" : "Restoring session"
          : invalid
            ? zh ? "会话无效" : "Invalid session"
            : zh ? "尚未载入简报" : "No brief loaded"}
      </span>
      <h1 id="arena-state-title">
        {hydrating
          ? zh ? "正在重新打开答辩室。" : "Reopening the defense room."
          : invalid
            ? zh ? "无法读取已保存的简报。" : "The saved brief could not be read."
            : zh ? "请先验证想法，再进入答辩。" : "Validate an idea before entering defense."}
      </h1>
      <p>
        {hydrating
          ? zh ? "正在检查已验证简报和证据快照。" : "Checking the validated brief and evidence snapshot."
          : invalid
            ? zh ? "损坏的浏览器会话已被拒绝，避免评审团对错误简报评分。" : "The damaged browser session was rejected so the panel cannot grade the wrong brief."
            : zh ? "答辩室只接受完成判决后生成的不可变快照。" : "The arena only accepts the immutable snapshot created by a completed verdict."}
      </p>
      {!hydrating ? (
        <Link
          className={styles.primaryAction}
          href={zh ? "/?lang=zh-CN" : "/"}
          onClick={onClear}
        >
          {zh ? "返回想法录入" : "Return to intake"}
        </Link>
      ) : null}
    </section>
  );
}

export default function ArenaPage() {
  const reduceMotion = useReducedMotion();
  const mounted = useHydrated();
  const { updateScene, focusJudge } = useCourtroomScene();
  const session = useCombatSession();
  const requestedLocale = useSyncExternalStore(
    subscribeQueryLocale,
    queryLocaleSnapshot,
    queryLocaleServerSnapshot,
  );
  const locale =
    requestedLocale ??
    detectAppLocale(session.context?.brief.idea, session.context?.brief.targetUser);
  const zh = isChineseLocale(locale);
  useDocumentLocale(locale);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const focusedQuestionRef = useRef("");
  const pendingQuestion = session.pending?.question;
  const ready = session.storageStatus === "ready" && Boolean(session.context);
  const opening = ready && session.thread.length === 0 && !session.pending && !session.done;
  const openingFailed = opening && Boolean(session.error) && !session.busy;
  const displayedError = localizedRuntimeError(locale, session.error, "combat");
  const band = scoreBand(session.score, session.history);

  useEffect(() => {
    if (
      !pendingQuestion ||
      session.busy ||
      session.error ||
      focusedQuestionRef.current === pendingQuestion
    ) {
      return;
    }
    focusedQuestionRef.current = pendingQuestion;
    const frame = window.requestAnimationFrame(() => questionRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [pendingQuestion, session.busy, session.error]);

  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const };
  const shouldAnimateState = mounted && !reduceMotion;
  const latestScoreDelta =
    session.scorePath.length > 1
      ? session.scorePath.at(-1)! - session.scorePath.at(-2)!
      : 0;

  useEffect(() => {
    updateScene({
      phase: session.done ? "report" : "arena",
      score: session.score,
      activeJudge: courtroomJudge(session.pending?.agent),
      analysisStage: session.round - 1,
      signal:
        session.scorePath.length * 10 + (session.busy ? 1 : 0) + (session.done ? 100 : 0),
      signalDirection: latestScoreDelta > 0 ? 1 : latestScoreDelta < 0 ? -1 : 0,
    });
  }, [
    latestScoreDelta,
    session.busy,
    session.done,
    session.pending?.agent,
    session.round,
    session.score,
    session.scorePath.length,
    updateScene,
  ]);

  return (
    <main
      id="main-content"
      className={styles.page}
      data-phase={session.done ? "report" : "arena"}
      lang={locale}
    >
      <div
        className={styles.roomFrame}
        onClickCapture={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          const link = target.closest('a[href="/"]');
          const label = link?.textContent?.trim();
          if (
            label === "New idea" ||
            label === "Test a new idea" ||
            label === "新想法" ||
            label === "测试新想法"
          ) {
            session.clearStoredSession();
          }
        }}
      >
        <AppHeader
          section={session.done ? (zh ? "答辩报告" : "Survival report") : (zh ? "答辩室" : "Defense arena")}
          provenance={ready ? session.provenance : undefined}
          round={ready && !session.done ? `Q${session.round}/${MAX_ROUNDS}` : undefined}
          showHomeLink={ready}
          tone="courtroom"
          locale={locale}
        />

        {!ready ? (
          <motion.div
            className={styles.stateLayer}
            key={session.storageStatus}
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
            <SessionBoundary
              status={session.storageStatus}
              onClear={session.clearStoredSession}
              locale={locale}
            />
          </motion.div>
        ) : session.done && session.context ? (
          <motion.div
            className={styles.stateLayer}
            key="report"
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
            <SurvivalReport
              score={session.score}
              history={session.history}
              weakest={session.weakest}
              historyScope={`${RUBRIC_VERSION}\u0000${SCORE_MODEL}\u0000${session.provenance.generationMode}\u0000${session.provenance.provider ?? "none"}\u0000${session.provenance.model ?? "none"}\u0000${session.provenance.evidenceMode}\u0000${session.context.brief.idea}\u0000${session.context.brief.targetUser}`}
              runId={session.context.verdict.runId}
              provenance={session.provenance}
              onReplay={session.replay}
              entryScore={session.entryScore}
              scorePath={session.scorePath}
              brief={session.context.brief}
              verdict={session.context.verdict}
              locale={locale}
            />
          </motion.div>
        ) : session.context ? (
          <motion.section
            className={styles.arenaGrid}
            key="arena"
            aria-busy={session.busy}
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
              <aside className={styles.briefRail} aria-label={zh ? "已锁定案件简报" : "Validated case brief"}>
                <div className={styles.sectionHeading}>
                  <span>{zh ? "已锁定简报" : "Validated brief"}</span>
                  <span>{zh ? "锁定" : "Locked"}</span>
                </div>
                <BriefContent
                  brief={session.context.brief}
                  provenance={session.provenance}
                  round={session.round}
                  activeAgent={session.pending?.agent}
                  locale={locale}
                  onFocusAgent={(agent) => focusJudge(courtroomJudge(agent))}
                />
              </aside>

              <div className={styles.arenaCore}>
                <div className={styles.mobileStats} data-band={band} aria-label={zh ? "答辩状态" : "Arena status"}>
                  <div>
                    <span>{zh ? "轮次" : "Round"}</span>
                    <strong>
                      {session.round}/{MAX_ROUNDS}
                    </strong>
                  </div>
                  <div>
                    <span>{zh ? "分数" : "Score"}</span>
                    <strong>{session.score}/100</strong>
                  </div>
                  <div>
                    <span>{zh ? "模式" : "Mode"}</span>
                    <strong>{modeLabel(session.provenance, locale)}</strong>
                  </div>
                </div>

                <DefenseTranscript
                  thread={session.thread}
                  pending={session.pending}
                  busy={session.busy}
                  runId={session.context.verdict.runId}
                  sessionToken={session.sessionToken}
                  evidenceMode={session.provenance.evidenceMode}
                  questionRef={questionRef}
                  locale={locale}
                />

                {openingFailed ? (
                  <div className={styles.openingFailure} role="alert">
                    <WarningCircle size={22} weight="regular" aria-hidden="true" />
                    <div>
                      <strong>
                        {session.restoringSaved
                          ? zh ? "已保存的答辩无法恢复。" : "The saved defense could not be restored."
                          : zh ? "评审团未能开启。" : "The panel did not open."}
                      </strong>
                      <p>{displayedError}</p>
                    </div>
                    <button
                      className={styles.retryButton}
                      type="button"
                      onClick={session.retryOpening}
                    >
                      {session.restoringSaved
                        ? zh ? "重试恢复" : "Retry restoration"
                        : zh ? "重试评审" : "Retry panel"}
                    </button>
                  </div>
                ) : null}

                {session.pending ? (
                  <>
                    <details className={styles.mobileDetails}>
                      <summary>
                        <UsersThree size={22} weight="regular" aria-hidden="true" />
                        {zh ? "简报与评审团" : "Brief and panel"}
                        <CaretDown size={18} weight="bold" aria-hidden="true" />
                      </summary>
                      <div className={styles.detailContent}>
                        <BriefContent
                          brief={session.context.brief}
                          provenance={session.provenance}
                          round={session.round}
                          activeAgent={session.pending?.agent}
                          locale={locale}
                          onFocusAgent={(agent) => focusJudge(courtroomJudge(agent))}
                        />
                      </div>
                    </details>
                    <AnswerDock
                      answer={session.answer}
                      busy={session.busy}
                      error={displayedError}
                      onAnswerChange={session.setAnswer}
                      onSubmit={() => void session.submit()}
                      locale={locale}
                      finalRound={session.round >= MAX_ROUNDS}
                    />
                  </>
                ) : null}
              </div>

              <ScoreRail
                score={session.score}
                history={session.history}
                weakest={session.weakest}
                entryScore={session.entryScore}
                scorePath={session.scorePath}
                locale={locale}
              />
            </motion.section>
          ) : null}

        <p className="sr-only" role="status" aria-live="polite">
          {session.storageStatus === "hydrating"
            ? zh ? "正在恢复已验证会话。" : "Restoring the validated session."
            : session.done
              ? zh ? `答辩完成。最终得分 ${session.score}/100。` : `Defense complete. Final score ${session.score} out of 100.`
              : session.busy && session.thread.length > 0
                ? zh ? "评审团正在评分。" : "The panel is scoring your answer."
                : session.pending
                  ? zh ? `第 ${session.round} 轮，${session.pending.agent} 正在提问。` : `Round ${session.round} question from ${session.pending.agent}.`
                  : openingFailed
                    ? zh ? "评审团开启失败。" : "The panel failed to open."
                    : zh ? "正在开启答辩评审。" : "Opening the defense panel."}
        </p>
      </div>
    </main>
  );
}
