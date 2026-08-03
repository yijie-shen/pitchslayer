"use client";

import { motion, useReducedMotion } from "motion/react";
import { ChatCenteredText } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CritiqueFeedback } from "@/app/components/CritiqueFeedback";
import type { EvidenceMode, PanelQuestion, ThreadItem } from "@/lib/types";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "../arena/arena.module.css";

interface DefenseTranscriptProps {
  thread: ThreadItem[];
  pending: PanelQuestion | null;
  busy: boolean;
  runId?: string;
  sessionToken?: string;
  evidenceMode: EvidenceMode;
  questionRef?: React.RefObject<HTMLHeadingElement | null>;
  locale?: AppLocale;
}

function critiqueBand(score: number): "strong" | "mixed" | "weak" {
  if (score >= 8) return "strong";
  if (score >= 5) return "mixed";
  return "weak";
}

function formatDelta(delta: number, locale: AppLocale, critique = ""): string {
  const zh = isChineseLocale(locale);
  if (critique.startsWith("[Fallback grading") || critique.startsWith("[备用评分")) {
    return zh ? "未计分" : "not counted";
  }
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return String(delta);
  return zh ? "持平" : "held";
}

function findCurrentQuestionIndex(
  thread: ThreadItem[],
  pending: PanelQuestion | null,
): number {
  if (!pending) return -1;

  for (let index = thread.length - 1; index >= 0; index -= 1) {
    const item = thread[index];
    if (
      item.kind === "question" &&
      item.agent === pending.agent &&
      item.text === pending.question
    ) {
      return index;
    }
  }

  return -1;
}

function DeliberatingStatus({ locale }: { locale: AppLocale }) {
  const reduceMotion = useReducedMotion();
  const zh = isChineseLocale(locale);
  const lines = zh
    ? [
        "评审团正在比对你的说法和证据",
        "Marcus 正在压测你给出的数字",
        "Priya 在想她自己会不会换用",
        "Dev 在估算你刚承诺的工作量",
      ]
    : [
        "The panel is checking your claim against the evidence",
        "Marcus is stress-testing your numbers",
        "Priya is asking herself if she would actually switch",
        "Dev is sizing the build you just promised",
      ];
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = window.setInterval(() => setStep((current) => current + 1), 1600);
    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  return (
    <p className={styles.deliberating} role="status">
      <span className="sr-only">
        {zh ? "评审团正在评分你的回答。" : "The panel is grading your answer."}
      </span>
      <span aria-hidden="true">
        {lines[step % lines.length]}
        <span>…</span>
      </span>
    </p>
  );
}

export function DefenseTranscript({
  thread,
  pending,
  busy,
  runId,
  sessionToken,
  evidenceMode,
  questionRef,
  locale = "en",
}: DefenseTranscriptProps) {
  const reduceMotion = useReducedMotion();
  const zh = isChineseLocale(locale);
  const endRef = useRef<HTMLDivElement>(null);
  const currentQuestionIndex = findCurrentQuestionIndex(thread, pending);
  const latestCritiqueIndex = useMemo(() => {
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      if (thread[index].kind === "critique") return index;
    }
    return -1;
  }, [thread]);
  const latestCritique =
    latestCritiqueIndex >= 0 && thread[latestCritiqueIndex].kind === "critique"
      ? thread[latestCritiqueIndex]
      : null;
  const critiqueRound = useMemo(
    () => thread.filter((item) => item.kind === "critique").length,
    [thread],
  );
  const transcript = thread.filter(
    (_, index) => index !== currentQuestionIndex && index !== latestCritiqueIndex,
  );

  useEffect(() => {
    if (transcript.length === 0) return;
    endRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
    });
  }, [reduceMotion, transcript.length]);

  const enter = reduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <section className={styles.transcript} aria-labelledby="defense-transcript-label" lang={locale}>
      <div className={styles.sectionHeading}>
        <span id="defense-transcript-label">{zh ? "答辩记录" : "Defense transcript"}</span>
        <span className={styles.liveLabel}>
          <i aria-hidden="true" /> {zh ? "实时" : "Live"}
        </span>
      </div>

      <motion.div
        className={styles.currentQuestion}
        data-agent={pending?.agent}
        key={pending ? `${pending.agent}:${pending.question}` : "opening"}
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={enter}
      >
        {pending ? (
          <>
            <span className={styles.agentName}>{pending.agent}</span>
            <h1 ref={questionRef} tabIndex={-1}>
              {pending.question}
            </h1>
          </>
        ) : (
          <div className={styles.openingCopy}>
            <ChatCenteredText size={24} weight="regular" aria-hidden="true" />
            <div>
              <span className={styles.agentName}>{zh ? "评审准备" : "Panel briefing"}</span>
              <h1 ref={questionRef} tabIndex={-1}>
                {zh ? "评审团正在阅读你的简报。" : "The panel is reviewing your brief."}
              </h1>
            </div>
          </div>
        )}
      </motion.div>

      {latestCritique ? (
        <motion.article
          className={styles.latestCritique}
          data-band={critiqueBand(latestCritique.score)}
          key={latestCritique.id}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={enter}
        >
          <div className={styles.critiqueHeading}>
            <span>{zh ? "最新评语" : "Latest critique"}</span>
            <span>
              {latestCritique.score}/10 · {formatDelta(latestCritique.delta, locale, latestCritique.text)}
            </span>
          </div>
          <p>{latestCritique.text}</p>
          <CritiqueFeedback
            key={latestCritique.id}
            round={critiqueRound}
            score={latestCritique.score}
            runId={runId}
            sessionToken={sessionToken}
            evidenceMode={evidenceMode}
            locale={locale}
          />
        </motion.article>
      ) : null}

      <div
        className={styles.threadLog}
        role="log"
        tabIndex={0}
        aria-live="polite"
        aria-relevant="additions text"
        aria-busy={busy}
        aria-label={zh ? "答辩对话" : "Defense conversation"}
      >
        {transcript.map((item) => {
          if (item.kind === "question") {
            return (
              <motion.article
                className={styles.questionTurn}
                data-agent={item.agent}
                key={item.id}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={enter}
              >
                <span>{item.agent}</span>
                <p>{item.text}</p>
              </motion.article>
            );
          }

          if (item.kind === "answer") {
            return (
              <motion.article
                className={styles.answerTurn}
                key={item.id}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={enter}
              >
                <span>{zh ? "创始人" : "Founder"}</span>
                <p>{item.text}</p>
              </motion.article>
            );
          }

          return (
            <motion.article
              className={styles.critiqueTurn}
              data-band={critiqueBand(item.score)}
              key={item.id}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={enter}
            >
              <div>
                <span>{zh ? "评审记录" : "Panel note"}</span>
                <span>
                  {item.score}/10 · {formatDelta(item.delta, locale, item.text)}
                </span>
              </div>
              <p>{item.text}</p>
            </motion.article>
          );
        })}

        {/* Mounting only while busy resets the first line for every round. */}
        {busy ? <DeliberatingStatus locale={locale} /> : null}
        <div ref={endRef} />
      </div>
    </section>
  );
}
