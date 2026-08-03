"use client";

import { FilePdf } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { isChineseLocale } from "@/lib/locale";
import {
  buildPdfReport,
  pdfReportFilename,
  type PdfReportData,
} from "@/lib/pdf-report";
import styles from "./PdfReportButton.module.css";

interface PdfReportButtonProps extends PdfReportData {
  className?: string;
}

const MOBILE_SHARE_TIMEOUT_MS = 30_000;

type ExportState = "idle" | "working" | "downloaded" | "shared" | "ready";
type MobileShareResult = "shared" | "aborted" | "failed" | "timeout";

interface PdfFallback {
  url: string;
  filename: string;
}

function isMobileDevice(): boolean {
  const mobileUserAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const iPadDesktopMode = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return mobileUserAgent || iPadDesktopMode;
}

function isTouchDevice(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function isWeChat(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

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
      const testOverride = (window as typeof window & { __pitchPdfShareTimeoutMs?: number })
        .__pitchPdfShareTimeoutMs;
      window.setTimeout(
        () => resolve("timeout"),
        typeof testOverride === "number" ? testOverride : MOBILE_SHARE_TIMEOUT_MS,
      );
    }),
  ]);
}

export function PdfReportButton({ className, ...reportData }: PdfReportButtonProps) {
  const zh = isChineseLocale(reportData.locale);
  const [state, setState] = useState<ExportState>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fallback, setFallback] = useState<PdfFallback | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resetTimerRef = useRef<number | null>(null);
  const fallbackUrlRef = useRef<string | null>(null);

  const closeFallback = useCallback(() => {
    if (dialogRef.current?.open) dialogRef.current.close();
    if (fallbackUrlRef.current) URL.revokeObjectURL(fallbackUrlRef.current);
    fallbackUrlRef.current = null;
    setFallback(null);
    setState("idle");
  }, []);

  useEffect(() => {
    if (!fallback) return;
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
  }, [fallback]);

  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (fallbackUrlRef.current) URL.revokeObjectURL(fallbackUrlRef.current);
    },
    [],
  );

  function scheduleReset(): void {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => {
      setState((current) => current === "ready" ? current : "idle");
      resetTimerRef.current = null;
    }, 2_600);
  }

  function showFallback(blob: Blob, filename: string): void {
    if (fallbackUrlRef.current) URL.revokeObjectURL(fallbackUrlRef.current);
    const url = URL.createObjectURL(blob);
    fallbackUrlRef.current = url;
    setFallback({ url, filename });
    setState("ready");
  }

  async function exportPdf(): Promise<void> {
    if (state === "working") return;
    setErrorMessage("");
    setState("working");
    try {
      const blob = await buildPdfReport(reportData);
      const filename = pdfReportFilename(reportData.brief.idea);
      const file = new File([blob], filename, { type: "application/pdf" });

      if (
        !isWeChat() &&
        isMobileDevice() &&
        typeof navigator.share === "function" &&
        navigator.canShare?.({ files: [file] })
      ) {
        const result = await shareOnMobile(
          file,
          zh ? "PitchSlayer 创意答辩报告" : "PitchSlayer idea defense report",
        );
        if (result === "shared") {
          setState("shared");
          return;
        }
        if (result === "aborted") {
          setState("idle");
          return;
        }
        showFallback(blob, filename);
        return;
      }

      if (isWeChat() || isTouchDevice()) {
        showFallback(blob, filename);
        return;
      }

      downloadBlob(blob, filename);
      setState("downloaded");
    } catch {
      setErrorMessage(zh ? "PDF 生成失败，请重试。" : "Couldn't create the PDF. Try again.");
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
        onClick={() => void exportPdf()}
        disabled={state === "working"}
      >
        <FilePdf size={19} weight="bold" aria-hidden="true" />
        {state === "downloaded"
          ? zh ? "PDF 已下载" : "PDF downloaded"
          : state === "shared"
            ? zh ? "PDF 已分享" : "PDF shared"
            : state === "ready"
              ? zh ? "PDF 已生成" : "PDF ready"
              : state === "working"
                ? zh ? "正在生成 PDF…" : "Creating PDF..."
                : zh ? "导出 PDF" : "Download PDF"}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === "working"
          ? zh ? "正在生成两页答辩报告" : "Creating the two-page defense report"
          : state === "downloaded"
            ? zh ? "PDF 报告已下载" : "PDF report downloaded"
            : state === "shared"
              ? zh ? "PDF 报告已分享" : "PDF report shared"
              : state === "ready"
                ? zh ? "PDF 报告已生成，可以打开或保存" : "PDF report is ready to open or save"
                : ""}
      </span>
      {errorMessage ? (
        <span className={styles.errorMessage} role="alert">
          {errorMessage}
        </span>
      ) : null}
      {fallback ? (
        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-labelledby="pdf-fallback-title"
          aria-describedby="pdf-fallback-instructions"
          onCancel={(event) => {
            event.preventDefault();
            closeFallback();
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const inside =
              event.clientX >= bounds.left &&
              event.clientX <= bounds.right &&
              event.clientY >= bounds.top &&
              event.clientY <= bounds.bottom;
            if (!inside) closeFallback();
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
              <p className={styles.eyebrow}>{zh ? "移动端 PDF" : "Mobile PDF"}</p>
              <h2 id="pdf-fallback-title">
                {zh ? "你的两页答辩报告已生成。" : "Your two-page defense report is ready."}
              </h2>
              <p id="pdf-fallback-instructions" className={styles.hint}>
                {zh ? "打开 PDF 后，使用浏览器的分享或保存功能。" : "Open the PDF, then use your browser's share or save action."}
              </p>
              <p className={styles.hintSub}>
                {zh ? "微信内若无法打开，请用右上角菜单在浏览器中打开。" : "If an in-app browser blocks it, open this page in Safari or Chrome."}
              </p>
            </div>
            <div className={styles.dialogActions}>
              <a
                className={styles.openButton}
                href={fallback.url}
                download={fallback.filename}
                target="_blank"
                rel="noreferrer"
              >
                {zh ? "打开或保存 PDF" : "Open or save PDF"}
              </a>
              <button
                ref={closeRef}
                type="button"
                className={styles.closeButton}
                onClick={closeFallback}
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
