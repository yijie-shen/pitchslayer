"use client";

import { WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type { Provenance } from "@/lib/types";
import styles from "./AppHeader.module.css";

const FEEDBACK_URL =
  process.env.NEXT_PUBLIC_FEEDBACK_URL ||
  "https://github.com/yijie-shen/pitchslayer/issues/new?template=feedback.yml";

interface AppHeaderProps {
  section: string;
  provenance?: Provenance;
  round?: string;
  showHomeLink?: boolean;
  tone?: "paper" | "courtroom";
  locale?: AppLocale;
}

function provenanceLabel(provenance: Provenance, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (provenance.degraded) return zh ? "备用评审" : "Offline panel";
  if (provenance.generationMode === "live") {
    if (provenance.provider === "deepseek") {
      if (provenance.model === "deepseek-v4-flash") return "DeepSeek V4 Flash";
      if (provenance.model === "deepseek-v4-pro") return "DeepSeek V4 Pro";
      return zh ? "DeepSeek 实时" : "DeepSeek live";
    }
    if (provenance.provider === "anthropic") return zh ? "Claude 实时" : "Claude live";
    return zh ? "实时模型" : "Live model";
  }
  return zh ? "演示模式" : "Demo mode";
}

export function AppHeader({
  section,
  provenance,
  round,
  showHomeLink = false,
  tone = "paper",
  locale = "en",
}: AppHeaderProps) {
  const zh = isChineseLocale(locale);
  return (
    <header className={styles.header} data-tone={tone}>
      <Link className={styles.brand} href={zh ? "/?lang=zh-CN" : "/"} aria-label={zh ? "PitchSlayer 首页" : "PitchSlayer home"}>
        <span>Pitch</span>
        <strong>Slayer</strong>
      </Link>
      <div className={styles.context}>
        <span>{section}</span>
        {round ? <span className={styles.round}>{round}</span> : null}
      </div>
      <div className={styles.actions}>
        {provenance ? (
          <span className={styles.status} data-degraded={provenance.degraded || undefined}>
            {provenance.degraded ? <WarningCircle size={16} weight="regular" /> : null}
            {provenanceLabel(provenance, locale)}
          </span>
        ) : null}
        <a className={styles.feedbackLink} href={FEEDBACK_URL} target="_blank" rel="noreferrer">
          {zh ? "反馈" : "Feedback"}
        </a>
        {showHomeLink ? (
          <Link className={styles.homeLink} href={zh ? "/?lang=zh-CN" : "/"}>
            {zh ? "新想法" : "New idea"}
          </Link>
        ) : null}
      </div>
    </header>
  );
}
