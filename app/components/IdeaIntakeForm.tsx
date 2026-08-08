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
import type {
  EvidenceDirection,
  FounderEvidenceKind,
  VentureStage,
} from "@/lib/types";
import styles from "../home.module.css";

interface IdeaIntakeFormProps {
  idea: string;
  targetUser: string;
  currentAlternative: string;
  ventureStage: VentureStage;
  evidenceKind: FounderEvidenceKind;
  evidenceCount: number;
  evidenceDirection: EvidenceDirection;
  evidenceSummary: string;
  error: string;
  onIdeaChange: (value: string) => void;
  onTargetUserChange: (value: string) => void;
  onCurrentAlternativeChange: (value: string) => void;
  onVentureStageChange: (value: VentureStage) => void;
  onEvidenceKindChange: (value: FounderEvidenceKind) => void;
  onEvidenceCountChange: (value: number) => void;
  onEvidenceDirectionChange: (value: EvidenceDirection) => void;
  onEvidenceSummaryChange: (value: string) => void;
  onSubmit: () => void;
  onLoadSample: () => void;
  onReset: () => void;
  locale?: AppLocale;
}

export function IdeaIntakeForm({
  idea,
  targetUser,
  currentAlternative,
  ventureStage,
  evidenceKind,
  evidenceCount,
  evidenceDirection,
  evidenceSummary,
  error,
  onIdeaChange,
  onTargetUserChange,
  onCurrentAlternativeChange,
  onVentureStageChange,
  onEvidenceKindChange,
  onEvidenceCountChange,
  onEvidenceDirectionChange,
  onEvidenceSummaryChange,
  onSubmit,
  onLoadSample,
  onReset,
  locale = "en",
}: IdeaIntakeFormProps) {
  const zh = isChineseLocale(locale);
  const hasStructuredEvidence = evidenceKind !== "claim";
  const evidenceCountIsInvalid =
    hasStructuredEvidence &&
    (!Number.isInteger(evidenceCount) || evidenceCount < 1 || evidenceCount > 10_000);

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

      <details className={styles.evidencePacket} open>
        <summary>
          <span>{zh ? "证据包" : "Evidence packet"}</span>
          <small>{zh ? "没有结构化证据时只能得到 TEST" : "No structured evidence means TEST"}</small>
        </summary>
        <p className={styles.evidencePacketIntro}>
          {zh
            ? "以下内容由创始人自述，系统不会把它自动当成已核验事实。网页搜索摘要最高只算 E1。"
            : "This is founder-declared evidence, not independently verified fact. Web-search snippets are capped at E1."}
        </p>

        <div className={styles.evidenceFieldGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="venture-stage">{zh ? "当前决策阶段" : "Decision stage"}</label>
            <select
              id="venture-stage"
              name="ventureStage"
              value={ventureStage}
              onChange={(event) => onVentureStageChange(event.target.value as VentureStage)}
            >
              <option value="explore">{zh ? "Explore — 是否值得做下一项实验" : "Explore — run the next experiment?"}</option>
              <option value="validate">{zh ? "Validate — 是否值得继续验证 MVP" : "Validate — continue MVP validation?"}</option>
              <option value="commit">{zh ? "Commit — 是否值得投入更多资源" : "Commit — invest more resources?"}</option>
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="current-alternative">{zh ? "用户当前替代方案" : "Current alternative"}</label>
            <input
              id="current-alternative"
              name="currentAlternative"
              type="text"
              value={currentAlternative}
              onChange={(event) => onCurrentAlternativeChange(event.target.value)}
              placeholder={zh ? "例如：Excel、ChatGPT、人工流程或不解决" : "e.g. Excel, ChatGPT, a manual workflow, or doing nothing"}
              maxLength={240}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="evidence-kind">{zh ? "最强证据类型" : "Strongest evidence type"}</label>
            <select
              id="evidence-kind"
              name="evidenceKind"
              value={evidenceKind}
              onChange={(event) => onEvidenceKindChange(event.target.value as FounderEvidenceKind)}
            >
              <option value="claim">E0 · {zh ? "只有主张 / 尚未测试" : "Claim only / untested"}</option>
              <option value="secondary">E1 · {zh ? "二手资料或意见" : "Secondary research or opinions"}</option>
              <option value="interview">E2 · {zh ? "一手访谈或观察事实" : "First-hand interview or observation"}</option>
              <option value="behavior">E3 · {zh ? "真实任务、原型或试点行为" : "Observed task, prototype, or pilot behavior"}</option>
              <option value="commitment">E4 · {zh ? "付款、重复使用或经济承诺" : "Payment, repeat use, or economic commitment"}</option>
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="evidence-count">{zh ? "独立数据点数量" : "Independent data points"}</label>
            <input
              id="evidence-count"
              name="evidenceCount"
              type="number"
              min={hasStructuredEvidence ? 1 : 0}
              max={10000}
              step={1}
              value={evidenceCount}
              onChange={(event) => onEvidenceCountChange(Number(event.target.value || 0))}
              disabled={!hasStructuredEvidence}
              required={hasStructuredEvidence}
              aria-invalid={evidenceCountIsInvalid || undefined}
              aria-describedby="evidence-count-help"
            />
            <small
              id="evidence-count-help"
              className={styles.fieldHelp}
              data-error={evidenceCountIsInvalid || undefined}
              aria-live="polite"
            >
              {hasStructuredEvidence
                ? zh
                  ? "非主张类证据需填写 1–10,000 的整数。"
                  : "Evidence beyond a claim requires a whole number from 1–10,000."
                : zh
                  ? "只有主张时固定为 0。"
                  : "Locked at 0 for claim-only evidence."}
            </small>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="evidence-direction">{zh ? "观察结果方向" : "Observed direction"}</label>
            <select
              id="evidence-direction"
              name="evidenceDirection"
              value={evidenceDirection}
              onChange={(event) => onEvidenceDirectionChange(event.target.value as EvidenceDirection)}
              disabled={evidenceKind === "claim"}
            >
              <option value="untested">{zh ? "尚未形成结果" : "Untested"}</option>
              <option value="supports">{zh ? "支持当前假设" : "Supports the hypothesis"}</option>
              <option value="mixed">{zh ? "混合 / 不确定" : "Mixed / uncertain"}</option>
              <option value="contradicts">{zh ? "反驳当前假设" : "Contradicts the hypothesis"}</option>
            </select>
          </div>
        </div>

        <div className={styles.fieldGroup}>
          <label htmlFor="evidence-summary">{zh ? "观察到了什么" : "What was actually observed"}</label>
          <textarea
            id="evidence-summary"
            name="evidenceSummary"
            value={evidenceSummary}
            onChange={(event) => onEvidenceSummaryChange(event.target.value)}
            placeholder={zh ? "写事实、样本和反例，不要写“大家都很喜欢”。" : "Record facts, sample, and counterexamples—not “everyone loved it.”"}
            maxLength={800}
            rows={4}
            disabled={evidenceKind === "claim"}
            required={evidenceKind !== "claim"}
          />
          <span className={styles.characterCount} aria-live="polite">
            {evidenceSummary.length} / 800
          </span>
        </div>
      </details>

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
        <span>
          {zh
            ? "查看 Legacy weighted-v2 旧版档案（四个历史案例）"
            : "Explore the Legacy weighted-v2 archive (four historical cases)"}
        </span>
        <ArrowRight size={15} weight="bold" aria-hidden="true" />
      </Link>

      <div className={styles.intakeDocumentFooter} aria-hidden="true">
        <span>{zh ? "先看证据，再谈信心。" : "Evidence before confidence."}</span>
        <strong>PitchSlayer panel</strong>
      </div>
    </form>
  );
}
