"use client";

import { motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppHeader } from "@/app/components/AppHeader";
import { LandingHero } from "@/app/components/LandingHero";
import { IdeaIntakeForm } from "@/app/components/IdeaIntakeForm";
import { LoadingStage } from "@/app/components/LoadingStage";
import { useCourtroomScene } from "@/app/components/CourtroomExperience";
import {
  EmptyVerdictStage,
  VerdictStage,
} from "@/app/components/VerdictStage";
import {
  useVerdictSession,
  VERDICT_STAGES,
} from "@/app/hooks/useVerdictSession";
import { useHydrated } from "@/app/hooks/useHydrated";
import { useDocumentLocale } from "@/app/hooks/useDocumentLocale";
import {
  detectAppLocale,
  isChineseLocale,
  localizedRuntimeError,
  type AppLocale,
} from "@/lib/locale";
import { AGENTS } from "@/lib/types";
import styles from "./home.module.css";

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

export default function Home() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const mounted = useHydrated();
  const { state, updateScene, focusJudge } = useCourtroomScene();
  const verdictHeadingRef = useRef<HTMLHeadingElement>(null);
  const session = useVerdictSession();
  const requestedLocale = useSyncExternalStore(
    subscribeQueryLocale,
    queryLocaleSnapshot,
    queryLocaleServerSnapshot,
  );
  const locale =
    requestedLocale ?? detectAppLocale(session.idea, session.targetUser);
  const zh = isChineseLocale(locale);
  useDocumentLocale(locale);
  const workflow = zh ? ["想法录入", "判决", "答辩"] : ["Idea intake", "Verdict", "Defense"];
  const intakePanel = [
    { id: "vc", name: AGENTS[0], lens: zh ? "市场与壁垒" : "Market & moat" },
    { id: "customer", name: AGENTS[1], lens: zh ? "紧迫性与切换" : "Urgency & switching" },
    { id: "pm", name: AGENTS[2], lens: zh ? "范围与交付" : "Scope & delivery" },
  ] as const;
  const previousStatusRef = useRef(session.status);

  useEffect(() => {
    const previousStatus = previousStatusRef.current;
    previousStatusRef.current = session.status;
    if (
      session.status !== "intake" ||
      (previousStatus !== "loading" && previousStatus !== "verdict")
    ) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      document.getElementById("idea")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [session.status]);

  useEffect(() => {
    if (session.status !== "verdict") return;
    const frame = window.requestAnimationFrame(() => verdictHeadingRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [session.status]);

  function enterDefense() {
    if (!session.sessionContext) return;
    window.sessionStorage.setItem("ps_ctx", JSON.stringify(session.sessionContext));
    window.dispatchEvent(new Event("pitchslayer-session"));
    router.push(zh ? "/arena?lang=zh-CN" : "/arena");
  }

  const currentStep = session.status === "verdict" ? 1 : 0;
  const sceneScore = session.result
    ? (session.result.assessment?.readiness ??
      (Object.values(session.result.scorecard).reduce((total, value) => total + value, 0) /
        Object.values(session.result.scorecard).length) *
        10)
    : undefined;
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };
  const shouldAnimateState = mounted && !reduceMotion;

  useEffect(() => {
    updateScene({
      phase: session.status,
      score: sceneScore,
      analysisStage: session.stage,
      signal:
        session.status === "loading"
          ? session.stage + 1
          : session.status === "verdict"
            ? 10
            : 0,
      signalDirection: 0,
    });
  }, [sceneScore, session.stage, session.status, updateScene]);

  return (
    <main id="main-content" className={styles.page} data-phase={session.status} lang={locale}>
      <LandingHero locale={locale} />
      <div className={styles.roomFrame} id="pressure-test">
        <AppHeader
          section={zh ? "压力测试" : "Pressure test"}
          provenance={session.result?.provenance}
          tone="courtroom"
          locale={locale}
        />

        <nav className={styles.workflow} aria-label={zh ? "PitchSlayer 流程" : "PitchSlayer workflow"}>
          <ol>
            {workflow.map((label, index) => (
              <li
                key={label}
                aria-current={index === currentStep ? "step" : undefined}
                data-state={
                  index < currentStep ? "complete" : index === currentStep ? "current" : "pending"
                }
              >
                <span>{index + 1}</span>
                {label}
              </li>
            ))}
          </ol>
        </nav>

        {session.status === "loading" ? (
          <motion.div
            className={styles.stateLayer}
            key="loading"
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
            <LoadingStage
              brief={{ idea: session.idea.trim(), targetUser: session.targetUser.trim() }}
              stage={session.stage}
              onCancel={session.cancel}
              locale={locale}
            />
          </motion.div>
        ) : session.status === "verdict" && session.result && session.validatedBrief ? (
          <motion.div
            className={styles.stateLayer}
            key="verdict"
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
            {shouldAnimateState ? (
              <div
                className={styles.verdictFlood}
                data-verdict={session.result.verdict.toLowerCase()}
                key={`flood-${session.result.runId ?? session.result.verdict}`}
                aria-hidden="true"
              />
            ) : null}
            <VerdictStage
              result={session.result}
              brief={session.validatedBrief}
              onEnterDefense={enterDefense}
              onEditBrief={session.editBrief}
              headingRef={verdictHeadingRef}
              locale={locale}
            />
          </motion.div>
        ) : (
          <motion.section
            className={styles.intakeWorkspace}
            key="intake"
            initial={shouldAnimateState ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={transition}
          >
            <IdeaIntakeForm
              idea={session.idea}
              targetUser={session.targetUser}
              currentAlternative={session.currentAlternative}
              ventureStage={session.ventureStage}
              evidenceKind={session.evidenceKind}
              evidenceCount={session.evidenceCount}
              evidenceDirection={session.evidenceDirection}
              evidenceSummary={session.evidenceSummary}
              error={localizedRuntimeError(locale, session.error, "verdict")}
              onIdeaChange={session.setIdea}
              onTargetUserChange={session.setTargetUser}
              onCurrentAlternativeChange={session.setCurrentAlternative}
              onVentureStageChange={session.setVentureStage}
              onEvidenceKindChange={session.setEvidenceKind}
              onEvidenceCountChange={session.setEvidenceCount}
              onEvidenceDirectionChange={session.setEvidenceDirection}
              onEvidenceSummaryChange={session.setEvidenceSummary}
              onSubmit={() => void session.validate()}
              onLoadSample={session.loadSample}
              onReset={session.reset}
              locale={locale}
            />
            <aside className={styles.intakeDocket} aria-label={zh ? "案件录入卷宗" : "Case intake docket"}>
              <div className={styles.docketMeta}>
                <span>{zh ? "录入卷宗" : "Intake docket"}</span>
                <strong>{zh ? "案件 01" : "Case 01"}</strong>
              </div>
              <div className={styles.docketLead}>
                <span>{zh ? "进入评审前" : "Before the panel"}</span>
                <strong>{zh ? "先把一个核心主张写进记录。" : "Put one claim on the record."}</strong>
                <p>
                  {zh
                    ? "说清产品、关键约束，以及谁会在意到愿意切换。"
                    : "Name the product, the constraint, and the person who would care enough to switch."}
                </p>
              </div>
              <div className={styles.docketPanel}>
                <span>{zh ? "指定评审团" : "Assigned panel"}</span>
                <ol>
                  {intakePanel.map((member, index) => (
                    <li key={member.name}>
                      <button
                        type="button"
                        aria-pressed={state.activeJudge === member.id}
                        data-active={state.activeJudge === member.id || undefined}
                        onClick={() =>
                          focusJudge(state.activeJudge === member.id ? null : member.id)
                        }
                      >
                        <i data-shape={index} aria-hidden="true" />
                        <span>
                          <strong>{member.name}</strong>
                          <small>{member.lens}</small>
                        </span>
                        <b aria-hidden="true">↗</b>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
              <div className={styles.docketStandard}>
                <span>{zh ? "判决标准" : "Standard of review"}</span>
                <strong>Build / Test / Pivot / Kill</strong>
                <i aria-hidden="true">{zh ? "案件开启" : "Open case"}</i>
              </div>
            </aside>
            <EmptyVerdictStage idea={session.idea} targetUser={session.targetUser} locale={locale} />
          </motion.section>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {session.status === "loading"
              ? zh
                ? `正在分析。第 ${session.stage + 1}/${VERDICT_STAGES.length} 步。`
                : `Analyzing. ${session.stage + 1} of ${VERDICT_STAGES.length}: ${VERDICT_STAGES[session.stage]}`
              : session.status === "verdict" && session.result
                ? zh
                  ? `判决已生成：${session.result.verdict}`
                  : `Verdict ready: ${session.result.verdict}`
                : zh
                  ? "等待输入简报"
                  : "Brief ready for input"}
        </p>
      </div>
    </main>
  );
}
