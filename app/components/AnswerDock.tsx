"use client";

import { PaperPlaneTilt } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { INPUT_LIMITS } from "@/lib/validation";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "../arena/arena.module.css";

interface AnswerDockProps {
  answer: string;
  busy: boolean;
  error: string;
  onAnswerChange: (answer: string) => void;
  onSubmit: () => void;
  locale?: AppLocale;
  finalRound?: boolean;
}

export function AnswerDock({
  answer,
  busy,
  error,
  onAnswerChange,
  onSubmit,
  locale = "en",
  finalRound = false,
}: AnswerDockProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const zh = isChineseLocale(locale);
  const previousErrorRef = useRef("");

  useEffect(() => {
    if (!error) {
      previousErrorRef.current = "";
      return;
    }
    if (busy || error === previousErrorRef.current) return;
    inputRef.current?.focus();
    previousErrorRef.current = error;
  }, [busy, error]);

  return (
    <div className={styles.answerArea}>
      {error ? (
        <div id="answer-error" className={styles.errorBanner} role="alert">
          {error}
        </div>
      ) : null}

      <form
        className={styles.answerDock}
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="arena-answer">{zh ? "你的回答" : "Your answer"}</label>
        {finalRound ? (
          <p className={styles.finalRoundHint}>
            {zh
              ? "结案陈词 —— 本轮双倍计分。"
              : "Closing argument — this round counts double."}
          </p>
        ) : null}
        <div className={styles.answerControls}>
          <div className={styles.textareaShell}>
            <textarea
              ref={inputRef}
              id="arena-answer"
              name="answer"
              value={answer}
              maxLength={INPUT_LIMITS.answer}
              disabled={busy}
              aria-invalid={error ? true : undefined}
              aria-describedby={
                error
                  ? "answer-error answer-count answer-shortcut"
                  : "answer-count answer-shortcut"
              }
              placeholder={zh ? "用名字、数字、证据和取舍来回答。" : "Defend with names, numbers, and tradeoffs. 中文回答也可以。"}
              onChange={(event) => onAnswerChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  onSubmit();
                }
              }}
            />
            <span id="answer-count" className={styles.answerCount}>
              {answer.length} / {INPUT_LIMITS.answer}
            </span>
          </div>
          <button
            className={styles.scoreButton}
            type="submit"
            disabled={busy || !answer.trim()}
          >
            <PaperPlaneTilt size={18} weight="bold" aria-hidden="true" />
            {busy ? (zh ? "评分中" : "Scoring") : (zh ? "提交评分" : "Score answer")}
          </button>
        </div>
        <span id="answer-shortcut" className={styles.shortcutHint}>
          {zh ? "Ctrl 或 Command + Enter 提交 · 支持中文或 English" : "Ctrl or Command + Enter to score · English or 中文"}
        </span>
      </form>
    </div>
  );
}
