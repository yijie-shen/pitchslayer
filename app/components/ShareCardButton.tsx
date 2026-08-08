"use client";

import { ShareNetwork } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type { Provenance, QA, Verdict } from "@/lib/types";
import styles from "./ShareCardButton.module.css";

interface ShareCardButtonProps {
  score: number;
  label: string;
  rounds: number;
  weakest?: QA;
  provenance: Provenance;
  entryScore: number;
  scorePath: number[];
  idea: string;
  ventureVerdict: Verdict;
  locale: AppLocale;
  className?: string;
}

const CARD_W = 1080;
const CARD_H = 1350;
// Give people time to choose a destination in the native sheet. The timeout is
// only a recovery path for webviews whose share promise never settles.
const MOBILE_SHARE_TIMEOUT_MS = 30_000;

const NO_LINE_START = /^[，。！？：；、）》】”’％,.!?;:)]/;
const NO_LINE_END = /[（《【“‘(]$/;

function textTokens(text: string, locale: AppLocale): string[] {
  if (isChineseLocale(locale)) {
    const Segmenter = Intl.Segmenter;
    if (Segmenter) {
      return Array.from(new Segmenter("zh-CN", { granularity: "grapheme" }).segment(text), (item) => item.segment);
    }
    return Array.from(text);
  }
  return text.split(/(\s+)/).filter(Boolean);
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  locale: AppLocale,
): string[] {
  const lines: string[] = [];
  let current = "";
  const tokens = textTokens(text.trim(), locale);
  const pending = [...tokens];
  let truncated = false;

  while (pending.length > 0) {
    const token = pending.shift()!;
    const candidate = `${current}${token}`;
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (NO_LINE_START.test(token) && current && context.measureText(candidate).width <= maxWidth + 18) {
      current = candidate;
      continue;
    }

    if (!current) {
      const graphemes = Array.from(token);
      let fitting = "";
      while (
        graphemes.length > 0 &&
        context.measureText(`${fitting}${graphemes[0]}`).width <= maxWidth
      ) {
        fitting += graphemes.shift();
      }
      if (!fitting) fitting = graphemes.shift() ?? "";
      lines.push(fitting);
      const remainder = graphemes.join("");
      if (remainder) pending.unshift(remainder);
      if (lines.length >= maxLines) {
        truncated = pending.length > 0;
        break;
      }
      continue;
    }

    if (NO_LINE_END.test(current)) {
      const opener = current.slice(-1);
      current = current.slice(0, -1);
      if (current) lines.push(current.trimEnd());
      current = opener;
      pending.unshift(token);
    } else {
      lines.push(current.trimEnd());
      current = "";
      const trimmedToken = token.trimStart();
      if (trimmedToken) pending.unshift(trimmedToken);
    }
    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
  }

  if (current && lines.length < maxLines) lines.push(current.trim());
  if ((truncated || pending.length > 0) && lines.length > 0) {
    let last = lines[lines.length - 1].replace(/[，。！？：；、,.!?;:\s]+$/, "");
    while (last && context.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

interface ShareModeCopy {
  badge: string;
  summary: string;
  altLabel: string;
}

export function shareModeCopy(provenance: Provenance, locale: AppLocale = "en"): ShareModeCopy {
  const zh = isChineseLocale(locale);
  if (provenance.degraded) {
    return {
      badge: zh ? "备用评分" : "DEMO FALLBACK",
      summary: zh ? "实时请求已降级为确定性备用评审，本轮未计入。" : "Live request fell back to a deterministic rehearsal panel; the fallback round was not scored.",
      altLabel: zh ? "确定性备用评审" : "deterministic demo fallback",
    };
  }
  if (provenance.generationMode === "live") {
    return {
      badge: zh ? "实时 AI 评审" : "LIVE AI PANEL",
      summary: zh ? "由实时 AI 答辩评审团完成压力测试。" : "Pressure-tested by a live AI rehearsal panel.",
      altLabel: zh ? "实时 AI 评审团" : "live AI panel",
    };
  }
  return {
    badge: zh ? "确定性演示" : "DETERMINISTIC DEMO",
    summary: zh ? "由确定性演示评审团完成压力测试。" : "Pressure-tested by a deterministic demo panel.",
    altLabel: zh ? "确定性演示评审团" : "deterministic demo panel",
  };
}

export function shareCardAlt(props: ShareCardButtonProps): string {
  const mode = shareModeCopy(props.provenance, props.locale);
  const weakest = props.weakest?.critique.trim();
  if (isChineseLocale(props.locale)) {
    const weakestSummary = weakest
      ? ` 关键评语：${weakest.slice(0, 180)}${weakest.length > 180 ? "…" : ""}`
      : "";
    return `PitchSlayer 报告：创业证据判定 ${props.ventureVerdict}。答辩演练：${props.label}，入场 ${props.entryScore} 分，经过 ${props.rounds} 轮后最终 ${props.score}/100，${mode.altLabel}。${weakestSummary}`;
  }
  const weakestSummary = weakest
    ? ` Weakest critique: ${weakest.slice(0, 180)}${weakest.length > 180 ? "…" : ""}`
    : "";
  return `PitchSlayer report: venture evidence verdict ${props.ventureVerdict}. Defense rehearsal: ${props.label}, entry ${props.entryScore}, final ${props.score} out of 100 after ${props.rounds} rounds, ${mode.altLabel}.${weakestSummary}`;
}

function cssFont(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value ? `${value}, ${fallback}` : fallback;
}

export function defenseStamp(score: number, locale: AppLocale = "en"): string {
  const zh = isChineseLocale(locale);
  if (score >= 80) return zh ? "答辩分 ≥ 80" : "DEFENSE ≥ 80";
  if (score >= 45) return zh ? "继续排练" : "KEEP REHEARSING";
  return zh ? "答辩仍需打磨" : "DEFENSE NEEDS WORK";
}

async function renderCard(props: ShareCardButtonProps): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas unsupported");

  try {
    await document.fonts.ready;
  } catch {
    // Draw with fallback fonts.
  }

  const zh = isChineseLocale(props.locale);
  const mono = cssFont("--font-ibm-plex-mono", '"SF Mono", Menlo, monospace');
  const latinSans = cssFont("--font-instrument-sans", '"Helvetica Neue", Arial, sans-serif');
  const cjk = cssFont("--font-noto-sans-sc", '"PingFang SC", "Microsoft YaHei", sans-serif');
  const body = zh ? cjk : latinSans;
  const mode = shareModeCopy(props.provenance, props.locale);
  const ink = "#171512";
  const muted = "#6f685f";
  const red = "#bd3328";
  const paper = "#f4efe4";
  const trajectory = props.scorePath.length > 0 ? props.scorePath : [props.entryScore, props.score];

  context.fillStyle = "#11100e";
  context.fillRect(0, 0, CARD_W, CARD_H);
  context.strokeStyle = "#38332e";
  context.lineWidth = 2;
  context.strokeRect(28, 28, CARD_W - 56, CARD_H - 56);
  context.fillStyle = paper;
  context.fillRect(54, 54, CARD_W - 108, CARD_H - 108);
  context.strokeStyle = "#b9b0a3";
  context.lineWidth = 1;
  context.strokeRect(68, 68, CARD_W - 136, CARD_H - 136);
  context.fillStyle = red;
  context.fillRect(68, 68, 8, CARD_H - 136);

  context.fillStyle = ink;
  context.font = `700 42px ${latinSans}`;
  context.textBaseline = "top";
  context.fillText("PITCH", 92, 96);
  const pitchWidth = context.measureText("PITCH").width;
  context.fillStyle = red;
  context.fillText("SLAYER", 92 + pitchWidth, 96);

  context.fillStyle = muted;
  context.font = `500 22px ${mono}`;
  context.textAlign = "right";
  context.fillText(zh ? "案件答辩记录 · 终局" : "CASE DEFENSE RECORD · FINAL", 972, 108);
  context.textAlign = "left";

  context.fillStyle = muted;
  context.font = `500 23px ${mono}`;
  context.fillText(zh ? "案件 / 产品" : "CASE / PRODUCT", 108, 190);
  context.fillStyle = ink;
  context.font = `700 ${zh ? 44 : 48}px ${body}`;
  const ideaLines = wrapText(context, props.idea || (zh ? "未命名提案" : "Untitled pitch"), 790, 2, props.locale);
  ideaLines.forEach((line, index) => context.fillText(line, 108, 228 + index * 58));

  const scoresTop = ideaLines.length > 1 ? 374 : 338;
  context.strokeStyle = "#cec5b8";
  context.beginPath();
  context.moveTo(108, scoresTop);
  context.lineTo(972, scoresTop);
  context.stroke();
  context.fillStyle = muted;
  context.font = `500 21px ${mono}`;
  context.fillText(zh ? "答辩入场分" : "DEFENSE ENTRY", 108, scoresTop + 34);
  context.fillText(zh ? "答辩最终分" : "DEFENSE FINAL", 362, scoresTop + 34);
  context.fillStyle = ink;
  context.font = `700 92px ${latinSans}`;
  context.fillText(String(props.entryScore), 104, scoresTop + 62);
  context.fillStyle = red;
  context.font = `400 46px ${latinSans}`;
  context.fillText("→", 264, scoresTop + 89);
  context.fillStyle = ink;
  context.font = `700 92px ${latinSans}`;
  context.fillText(String(props.score), 354, scoresTop + 62);
  context.fillStyle = muted;
  context.font = `500 25px ${mono}`;
  context.fillText("/100", 470, scoresTop + 118);

  context.fillStyle = muted;
  context.font = `500 20px ${mono}`;
  context.fillText(zh ? "创业证据判定" : "VENTURE VERDICT", 650, scoresTop + 28);
  context.fillStyle = ink;
  context.font = `800 46px ${latinSans}`;
  context.fillText(props.ventureVerdict, 650, scoresTop + 58);

  context.save();
  context.translate(780, scoresTop + 163);
  context.rotate(-0.055);
  context.strokeStyle = red;
  context.lineWidth = 4;
  context.strokeRect(-172, -39, 344, 78);
  context.strokeRect(-162, -30, 324, 60);
  context.fillStyle = red;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `800 ${zh ? 30 : 28}px ${body}`;
  context.fillText(defenseStamp(props.score, props.locale), 0, 1);
  context.restore();
  context.textAlign = "left";
  context.textBaseline = "top";

  const trackTop = scoresTop + 220;
  context.fillStyle = muted;
  context.font = `500 21px ${mono}`;
  context.fillText(zh ? `六轮轨迹 · ${mode.badge}` : `${props.rounds}-ROUND TRAJECTORY · ${mode.badge}`, 108, trackTop);
  const trackStart = 128;
  const trackEnd = 950;
  const trackY = trackTop + 76;
  context.strokeStyle = "#9e9588";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(trackStart, trackY);
  context.lineTo(trackEnd, trackY);
  context.stroke();
  trajectory.forEach((value, index) => {
    const x = trajectory.length === 1 ? trackStart : trackStart + (index / (trajectory.length - 1)) * (trackEnd - trackStart);
    context.beginPath();
    context.arc(x, trackY, index === trajectory.length - 1 ? 10 : 7, 0, Math.PI * 2);
    context.fillStyle = index === trajectory.length - 1 ? red : ink;
    context.fill();
    context.fillStyle = muted;
    context.font = `600 19px ${mono}`;
    context.textAlign = "center";
    context.fillText(String(value), x, trackY + 24);
  });
  context.textAlign = "left";

  if (props.weakest) {
    const quoteTop = trackTop + 148;
    context.fillStyle = "#e9e2d6";
    context.fillRect(108, quoteTop, 844, 226);
    context.fillStyle = red;
    context.fillRect(108, quoteTop, 6, 226);
    context.fillStyle = muted;
    context.font = `500 20px ${mono}`;
    context.fillText(zh ? "关键评语" : "KEY PANEL NOTE", 142, quoteTop + 30);
    context.fillStyle = ink;
    context.font = `500 ${zh ? 32 : 34}px ${body}`;
    const lines = wrapText(context, props.weakest.critique, 770, 3, props.locale);
    lines.forEach((line, index) => {
      context.fillText(line, 142, quoteTop + 75 + index * 45);
    });
  }

  context.fillStyle = ink;
  context.font = `600 25px ${body}`;
  context.fillText(mode.summary, 108, 1128);
  context.fillStyle = muted;
  context.font = `500 18px ${mono}`;
  context.fillText(
    zh
      ? "证据门槛判定 + 答辩演练分 · 不构成投资建议"
      : "EVIDENCE-GATE VERDICT + DEFENSE SCORE · NOT INVESTMENT ADVICE",
    108,
    1177,
  );
  context.fillStyle = red;
  context.font = `600 23px ${mono}`;
  context.fillText(window.location.host || "pitchslayer.vercel.app", 108, 1220);

  return canvas;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("blob failed"));
    }, "image/png");
  });
}

function isWeChat(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

function isTouchDevice(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function isMobileDevice(): boolean {
  const mobileUserAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const iPadDesktopMode = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return mobileUserAgent || iPadDesktopMode;
}

function downloadUrl(url: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "pitchslayer-report.png";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function downloadBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  downloadUrl(url);
  // Revoking in the same task can cancel the download in some WebKit builds.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

type MobileShareResult = "shared" | "aborted" | "failed" | "timeout";

async function shareOnMobile(file: File, title: string): Promise<MobileShareResult> {
  const shareAttempt = navigator
    .share({ files: [file], title })
    .then<MobileShareResult>(() => "shared")
    .catch<MobileShareResult>((error: unknown) =>
      error instanceof DOMException && error.name === "AbortError" ? "aborted" : "failed",
    );

  return Promise.race([
    shareAttempt,
    new Promise<MobileShareResult>((resolve) => {
      const testOverride = (window as typeof window & { __pitchShareTimeoutMs?: number })
        .__pitchShareTimeoutMs;
      window.setTimeout(
        () => resolve("timeout"),
        typeof testOverride === "number" ? testOverride : MOBILE_SHARE_TIMEOUT_MS,
      );
    }),
  ]);
}

export function ShareCardButton({ className, ...cardProps }: ShareCardButtonProps) {
  const zh = isChineseLocale(cardProps.locale);
  const [state, setState] = useState<"idle" | "working" | "downloaded" | "shared">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  // Data URL of the rendered card shown in the long-press-to-save modal.
  // WeChat's webview blocks both the Web Share API with files and <a download>,
  // so an in-page image the user long-presses is the only reliable path there.
  const [modalUrl, setModalUrl] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const resetTimerRef = useRef<number | null>(null);

  const closeModal = useCallback(() => {
    if (dialogRef.current?.open) dialogRef.current.close();
    setModalUrl(null);
  }, []);

  useEffect(() => {
    if (!modalUrl) return;
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog?.open) dialog.close();
      window.requestAnimationFrame(() => trigger?.focus());
    };
  }, [modalUrl]);

  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    },
    [],
  );

  function showSaveFallback(canvas: HTMLCanvasElement): void {
    setModalUrl(canvas.toDataURL("image/png"));
    setState("idle");
  }

  function scheduleReset(): void {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => {
      setState("idle");
      resetTimerRef.current = null;
    }, 2_600);
  }

  async function share() {
    if (state === "working") return;
    setErrorMessage("");
    setState("working");
    try {
      const canvas = await renderCard(cardProps);

      if (isWeChat()) {
        showSaveFallback(canvas);
        return;
      }

      const blob = await toBlob(canvas);
      const file = new File([blob], "pitchslayer-report.png", { type: "image/png" });

      if (
        isMobileDevice() &&
        typeof navigator.share === "function" &&
        navigator.canShare?.({ files: [file] })
      ) {
        const result = await shareOnMobile(
          file,
          zh ? "PitchSlayer 答辩报告" : "PitchSlayer rehearsal report",
        );
        if (result === "shared") {
          setState("shared");
          return;
        }
        if (result === "aborted") {
          setState("idle");
          return;
        }
        // A rejected or stuck native share remains recoverable: the rendered
        // card is still available to save from an in-page modal.
        showSaveFallback(canvas);
        return;
      }

      // In-app browsers (Weibo, QQ, random webviews) often silently drop
      // downloads too — on any touch device without file sharing, show the
      // long-press modal instead of a download that may go nowhere.
      if (isTouchDevice()) {
        showSaveFallback(canvas);
        return;
      }

      // Desktop always downloads directly. Opening the system share sheet here
      // can leave browsers stuck in a permanent "Rendering..." state.
      downloadBlob(blob);
      setState("downloaded");
    } catch {
      setErrorMessage(zh ? "分享卡生成失败，请重试。" : "Couldn't create the card. Try again.");
      setState("idle");
    } finally {
      scheduleReset();
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={className}
        onClick={() => void share()}
        disabled={state === "working"}
      >
        <ShareNetwork size={18} weight="bold" aria-hidden="true" />
        {state === "downloaded"
          ? zh ? "已下载" : "Downloaded"
          : state === "shared"
            ? zh ? "已分享" : "Shared"
            : state === "working"
              ? zh ? "生成中…" : "Rendering..."
              : zh ? "分享卡片" : "Share card"}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === "working"
          ? zh ? "正在生成分享卡片" : "Rendering share card"
          : state === "downloaded"
            ? zh ? "分享卡片已下载" : "Share card downloaded"
            : state === "shared"
              ? zh ? "分享卡片已分享" : "Share card shared"
              : ""}
      </span>
      {errorMessage ? (
        <span className={styles.errorMessage} role="alert">
          {errorMessage}
        </span>
      ) : null}
      {modalUrl ? (
        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-labelledby="share-card-dialog-title"
          aria-describedby="share-card-dialog-instructions"
          onCancel={(event) => {
            event.preventDefault();
            closeModal();
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const inside =
              event.clientX >= bounds.left &&
              event.clientX <= bounds.right &&
              event.clientY >= bounds.top &&
              event.clientY <= bounds.bottom;
            if (!inside) closeModal();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const controls = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
              ),
            );
            if (controls.length === 0) {
              event.preventDefault();
              return;
            }
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }}
        >
          <div className={styles.dialogBody}>
            <div className={styles.dialogCopy}>
              <p className={styles.eyebrow}>{zh ? "保存卡片" : "Save fallback"}</p>
              <h2 id="share-card-dialog-title">
                {zh ? "你的答辩卡片已生成。" : "Your rehearsal card is ready."}
              </h2>
              <p id="share-card-dialog-instructions" className={styles.hint}>
                {zh ? "长按图片保存" : "Long-press the image to save"}
              </p>
              <p className={styles.hintSub}>
                {zh ? "保存后即可分享到朋友圈或群聊" : "Save it, then share anywhere."}
              </p>
            </div>
            {/* A data URL is required here because WeChat blocks blob downloads. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={styles.cardImage}
              src={modalUrl}
              alt={shareCardAlt(cardProps)}
              width={CARD_W}
              height={CARD_H}
            />
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.downloadButton}
                onClick={() => downloadUrl(modalUrl)}
              >
                {zh ? "尝试下载" : "Try download"}
              </button>
              <button
                ref={closeRef}
                type="button"
                className={styles.closeButton}
                onClick={closeModal}
              >
                {zh ? "关闭" : "Close"}
              </button>
            </div>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
