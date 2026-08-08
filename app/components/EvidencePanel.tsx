"use client";

import {
  ArrowSquareOut,
  ArrowsSplit,
  Buildings,
  ChatsCircle,
  CurrencyDollar,
} from "@phosphor-icons/react";
import { useState } from "react";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import type { EvidenceItem, Provenance } from "@/lib/types";
import styles from "../home.module.css";

interface EvidencePanelProps {
  evidence: EvidenceItem[];
  provenance: Provenance;
  locale?: AppLocale;
}

const SOURCE_ICON = {
  competitor: Buildings,
  forum: ChatsCircle,
  substitute: ArrowsSplit,
  pricing: CurrencyDollar,
};

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Source unavailable";
  }
}

export function EvidencePanel({ evidence, provenance, locale = "en" }: EvidencePanelProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const zh = isChineseLocale(locale);
  const cached = provenance.evidenceMode === "cached-demo";
  const sourceMode = cached ? (zh ? "示例证据" : "Sample set") : (zh ? "实时网页搜索" : "Live web search");

  return (
    <aside className={styles.evidencePanel} aria-label={zh ? "证据来源" : "Evidence provenance"}>
      <div className={styles.sectionHeading}>
        <span>{zh ? "证据来源" : "Evidence provenance"}</span>
        <strong>{sourceMode}</strong>
      </div>
      <p className={styles.evidenceDisclaimer}>
        {cached
          ? zh
            ? "当前为旅行领域示例，只用于展示来源界面，不计入本项目的证据等级。部署配置搜索服务后，会改用针对本次想法的网页摘要。"
            : "Travel-vertical samples for interface demonstration only; they do not raise this project's evidence level. Per-idea snippets replace them when search is configured."
          : zh
            ? "这些是尚未逐条独立核验的实时网页摘要，仅作为线索，任何审查域最高只能提升到 E1。"
            : "These live web snippets are leads, not independently verified facts. They can raise any domain to E1 at most."}
      </p>
      <ol className={styles.evidenceList}>
        {evidence.map((item, index) => {
          const Icon = SOURCE_ICON[item.sourceType];
          return (
            <li key={`${item.url}-${item.title}`} data-active={activeIndex === index || undefined}>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                onPointerEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
              >
                <Icon size={17} weight="regular" aria-hidden="true" />
                <span className={styles.evidenceCopy}>
                  <span>{item.sourceType}</span>
                  <strong>{item.title}</strong>
                  <p>{item.claim}</p>
                  <small>{hostname(item.url)}</small>
                </span>
                <ArrowSquareOut
                  className={styles.externalIcon}
                  size={16}
                  weight="regular"
                  aria-hidden="true"
                />
              </a>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
