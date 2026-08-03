"use client";

import { Check, LockSimple, X } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import type { BriefSnapshot } from "@/lib/types";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import { VERDICT_STAGES } from "../hooks/useVerdictSession";
import styles from "../home.module.css";

interface LoadingStageProps {
  brief: BriefSnapshot;
  stage: number;
  onCancel: () => void;
  locale?: AppLocale;
}

export function LoadingStage({ brief, stage, onCancel, locale = "en" }: LoadingStageProps) {
  const reduceMotion = useReducedMotion();
  const zh = isChineseLocale(locale);
  const stages = zh ? ["锁定问题", "核对证据", "形成判决"] : VERDICT_STAGES;

  return (
    <motion.section
      className={styles.loadingStage}
      aria-busy="true"
      aria-live="polite"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24 }}
    >
      <div className={styles.loadingLead}>
        <span>{zh ? "审理中…" : "Analyzing…"}</span>
        <p>{zh ? "正在读取简报、核对市场，并检验你的切入点。" : "Reading the brief, checking the market, and pressure-testing the wedge."}</p>
      </div>

      <ol className={styles.stageRail}>
        {stages.map((label, index) => {
          const state = index < stage ? "complete" : index === stage ? "active" : "pending";
          return (
            <li key={label} data-state={state}>
              <span className={styles.stageMarker}>
                {state === "complete" ? <Check size={15} weight="bold" /> : index + 1}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>

      <div className={styles.lockedBrief}>
        <div>
          <span>
            {zh ? "已锁定简报" : "Validated brief"} <LockSimple size={14} weight="regular" aria-hidden="true" />
          </span>
          <strong>{brief.idea}</strong>
        </div>
        <div>
          <span>{zh ? "目标用户" : "Target user"}</span>
          <strong>{brief.targetUser || (zh ? "未填写" : "Not specified")}</strong>
        </div>
        <button className={styles.secondaryButton} type="button" onClick={onCancel}>
          <X size={17} weight="regular" aria-hidden="true" />
          {zh ? "取消" : "Cancel"}
        </button>
      </div>
    </motion.section>
  );
}
