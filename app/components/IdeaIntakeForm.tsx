"use client";

import {
  ArrowCounterClockwise,
  ArrowRight,
  FolderOpen,
  Scales,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import type { CSSProperties, FormEvent, PointerEvent } from "react";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "../home.module.css";

interface IdeaIntakeFormProps {
  idea: string;
  targetUser: string;
  error: string;
  onIdeaChange: (value: string) => void;
  onTargetUserChange: (value: string) => void;
  onSubmit: () => void;
  onLoadSample: () => void;
  onReset: () => void;
  locale?: AppLocale;
}

export function IdeaIntakeForm({
  idea,
  targetUser,
  error,
  onIdeaChange,
  onTargetUserChange,
  onSubmit,
  onLoadSample,
  onReset,
  locale = "en",
}: IdeaIntakeFormProps) {
  const zh = isChineseLocale(locale);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  function trackSpotlight(event: PointerEvent<HTMLFormElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - bounds.top}px`);
    event.currentTarget.style.setProperty("--spot-opacity", "1");
  }

  return (
    <form
      className={styles.intakeForm}
      onSubmit={submit}
      onPointerMove={trackSpotlight}
      onPointerLeave={(event) => event.currentTarget.style.setProperty("--spot-opacity", "0")}
      style={{ "--spot-opacity": 0 } as CSSProperties}
      aria-describedby="intake-help intake-privacy"
    >
      <div className={styles.intakeDocumentMeta} aria-hidden="true">
        <span>Case 01</span>
        <strong>{zh ? "待审简报" : "Brief for review"}</strong>
        <span>PS / 2026</span>
      </div>
      <div className={styles.intakeIntro}>
        <h1>{zh ? "让想法先经受质询。" : "Pressure-test the brief."}</h1>
        <p id="intake-help">
          {zh
            ? "说明产品与目标用户。PitchSlayer 会先锁定简报，再开始评分。"
            : "Describe the idea and who it serves. PitchSlayer validates the brief before scoring."}
        </p>
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="idea">{zh ? "你的创业想法" : "Your startup idea"}</label>
        <textarea
          id="idea"
          name="idea"
          value={idea}
          onChange={(event) => onIdeaChange(event.target.value)}
          placeholder={zh ? "说明产品、关键约束，以及它为什么值得存在。" : "Describe the product, the constraint, and why it matters."}
          maxLength={600}
          rows={7}
          required
        />
        <span className={styles.characterCount} aria-live="polite">
          {idea.length} / 600
        </span>
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="target-user">{zh ? "目标用户" : "Target user"}</label>
        <input
          id="target-user"
          name="targetUser"
          type="text"
          value={targetUser}
          onChange={(event) => onTargetUserChange(event.target.value)}
          placeholder={zh ? "谁是最主要的用户或付费者？" : "Who is the primary user or customer?"}
          maxLength={240}
        />
      </div>

      {error ? (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      ) : null}

      <div id="intake-privacy" className={styles.privacyNotice}>
        <WarningCircle size={17} weight="regular" aria-hidden="true" />
        <p>
          {zh
            ? "请勿提交机密信息。使用实时模式前，请先查看本页顶部的数据使用说明。"
            : "Don't submit confidential information. Review the data-use notice at the top of this page before using live mode."}
        </p>
      </div>

      <div className={styles.formActions}>
        <button className={styles.primaryButton} type="submit" disabled={!idea.trim()}>
          <span>{zh ? "生成判决" : "Run verdict"}</span>
          <ArrowRight size={18} weight="bold" aria-hidden="true" />
        </button>
        <button className={styles.secondaryButton} type="button" onClick={onLoadSample}>
          <FolderOpen size={18} weight="regular" aria-hidden="true" />
          <span>{zh ? "载入示例" : "Load sample"}</span>
        </button>
        <button className={styles.secondaryButton} type="button" onClick={onReset}>
          <ArrowCounterClockwise size={18} weight="regular" aria-hidden="true" />
          <span>{zh ? "重置" : "Reset"}</span>
        </button>
      </div>

      <Link className={styles.hallLink} href={zh ? "/hall?lang=zh-CN" : "/hall"}>
        <Scales size={16} weight="regular" aria-hidden="true" />
        <span>{zh ? "查看四个历史压力测试案例" : "Explore four illustrative historical stress tests"}</span>
        <ArrowRight size={15} weight="bold" aria-hidden="true" />
      </Link>

      <div className={styles.intakeDocumentFooter} aria-hidden="true">
        <span>{zh ? "先看证据，再谈信心。" : "Evidence before confidence."}</span>
        <strong>PitchSlayer panel</strong>
      </div>
    </form>
  );
}
