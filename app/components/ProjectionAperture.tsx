"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "./ProjectionAperture.module.css";

interface ProjectionApertureProps {
  idea: string;
  targetUser: string;
  headingId: string;
  locale?: AppLocale;
}

function signalLabel(readiness: number, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (readiness === 2) return zh ? "简报已锁定" : "Brief locked";
  if (readiness === 1) return zh ? "已记录想法" : "Idea captured";
  return zh ? "等待输入" : "Awaiting input";
}

export function ProjectionAperture({
  idea,
  targetUser,
  headingId,
  locale = "en",
}: ProjectionApertureProps) {
  const readiness = Number(Boolean(idea.trim())) + Number(Boolean(targetUser.trim()));
  const reduceMotion = useReducedMotion();
  const apertureRef = useRef<HTMLDivElement>(null);
  const previousReadinessRef = useRef(readiness);
  const [lockPulse, setLockPulse] = useState(false);
  const zh = isChineseLocale(locale);

  useEffect(() => {
    const previous = previousReadinessRef.current;
    previousReadinessRef.current = readiness;
    if (previous >= 2 || readiness !== 2) return;
    const start = window.setTimeout(() => setLockPulse(true), 0);
    const end = window.setTimeout(() => setLockPulse(false), 950);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(end);
    };
  }, [readiness]);

  function trackPointer(event: PointerEvent<HTMLDivElement>) {
    if (reduceMotion || event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 6;
    const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 6;
    apertureRef.current?.style.setProperty("--case-x", `${x.toFixed(2)}px`);
    apertureRef.current?.style.setProperty("--case-y", `${y.toFixed(2)}px`);
  }

  function resetPointer() {
    apertureRef.current?.style.setProperty("--case-x", "0px");
    apertureRef.current?.style.setProperty("--case-y", "0px");
  }

  return (
    <div
      ref={apertureRef}
      className={styles.aperture}
      data-readiness={readiness}
      data-lock-pulse={lockPulse || undefined}
      lang={locale}
      onPointerMove={trackPointer}
      onPointerLeave={resetPointer}
    >
      <header className={styles.hud}>
        <span>{zh ? "工作简报" : "Working brief"}</span>
        <span className={styles.signal} role="status" aria-live="polite">
          <i aria-hidden="true" />
          {signalLabel(readiness, locale)}
        </span>
      </header>

      <div className={styles.viewport}>
        <article className={styles.caseFile}>
          <div className={styles.caseMeta}>
            <span>{zh ? "案件记录" : "Case note"}</span>
            <span>{readiness}/2 {zh ? "项" : "fields"}</span>
          </div>
          <span className={styles.eyebrow}>
            {idea.trim() ? (zh ? "已识别简报" : "Brief detected") : (zh ? "等待你的想法" : "Awaiting your idea")}
          </span>
          <h2 id={headingId}>
            {idea.trim() || (zh ? "你的工作简报会出现在这里。" : "The working brief will appear here.")}
          </h2>
          <p>{targetUser.trim() || (zh ? "补充目标用户，完成案件简报。" : "Add a target user to complete the case file.")}</p>
          <span className={styles.lockSeal} aria-hidden="true">
            {zh ? "已锁定" : "LOCKED"}
          </span>
          <div className={styles.signalBars} aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <span key={index} data-active={index < (readiness === 0 ? 2 : readiness === 1 ? 5 : 8) || undefined} />
            ))}
          </div>
        </article>
      </div>

      <ol className={styles.channelRail} aria-label={zh ? "简报完成进度" : "Projection readiness"}>
        <li data-active={Boolean(idea.trim()) || undefined}>
          <span>01</span> {zh ? "简报" : "Brief"}
        </li>
        <li data-active={Boolean(targetUser.trim()) || undefined}>
          <span>02</span> {zh ? "用户" : "Audience"}
        </li>
        <li>
          <span>03</span> {zh ? "判决" : "Verdict"}
        </li>
      </ol>
    </div>
  );
}
