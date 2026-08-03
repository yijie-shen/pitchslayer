"use client";

import { ThumbsDown, ThumbsUp } from "@phosphor-icons/react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { postFeedback } from "@/lib/api-client";
import type { EvidenceMode } from "@/lib/types";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "../arena/arena.module.css";

const FEEDBACK_EVENT = "pitchslayer-feedback";

function feedbackStorageKey(runId: string | undefined, round: number): string | null {
  return runId ? `ps_feedback:${runId}:${round}` : null;
}

function wasFeedbackSent(key: string | null): boolean {
  if (!key || typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(key) === "sent";
  } catch {
    return false;
  }
}

function subscribeFeedback(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(FEEDBACK_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(FEEDBACK_EVENT, callback);
  };
}

interface CritiqueFeedbackProps {
  round: number;
  score: number;
  runId?: string;
  sessionToken?: string;
  evidenceMode: EvidenceMode;
  locale?: AppLocale;
}

export function CritiqueFeedback({
  round,
  score,
  runId,
  sessionToken,
  evidenceMode,
  locale = "en",
}: CritiqueFeedbackProps) {
  const zh = isChineseLocale(locale);
  const storageKey = feedbackStorageKey(runId, round);
  const storedSent = useSyncExternalStore(
    subscribeFeedback,
    useCallback(() => wasFeedbackSent(storageKey), [storageKey]),
    () => false,
  );
  const [localState, setLocalState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const state = storedSent ? "sent" : localState;
  const lockedRef = useRef(false);

  async function send(helpful: boolean) {
    if (lockedRef.current || state === "sending" || state === "sent") return;
    lockedRef.current = true;
    setLocalState("sending");
    const delivered = await postFeedback({
      round,
      score,
      helpful,
      runId,
      sessionToken,
      evidenceMode,
    });
    if (delivered) {
      try {
        if (storageKey) {
          window.sessionStorage.setItem(storageKey, "sent");
          window.dispatchEvent(new Event(FEEDBACK_EVENT));
        }
      } catch {
        // The visible success state still prevents another vote in this tab.
      }
    }
    setLocalState(delivered ? "sent" : "error");
    if (!delivered) lockedRef.current = false;
  }

  const statusCopy =
    state === "sending"
      ? zh ? "正在保存…" : "Saving rating…"
      : state === "error"
        ? zh ? "未保存，请重试。" : "Not saved. Try again."
        : zh ? "评价准确吗？" : "Fair call?";

  return (
    <div
      className={styles.critiqueFeedback}
      aria-label={zh ? "评价本轮评语" : "Rate this critique"}
      aria-busy={state === "sending"}
    >
      {state === "sent" ? (
        <span className={styles.feedbackNoted} role="status" aria-live="polite">
          {zh ? "已记录。" : "Noted."}
        </span>
      ) : (
        <>
          <span
            role={state === "error" ? "alert" : state === "sending" ? "status" : undefined}
            aria-live={state === "sending" ? "polite" : undefined}
          >
            {statusCopy}
          </span>
          <button
            type="button"
            onClick={() => void send(true)}
            aria-label={zh ? "评语准确" : "Critique was fair"}
            disabled={state === "sending"}
          >
            <ThumbsUp size={15} weight="regular" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void send(false)}
            aria-label={zh ? "评语不准确" : "Critique missed the point"}
            disabled={state === "sending"}
          >
            <ThumbsDown size={15} weight="regular" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
