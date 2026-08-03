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
      {cached ? (
        <p className={styles.evidenceDisclaimer}>
          {zh
            ? "当前为旅行领域示例证据。部署配置搜索服务后，会改用针对本次想法的实时网页证据。"
            : "Curated sample sources from the travel vertical. Live per-idea web search replaces this set when a search key is configured for the deployment."}
        </p>
      ) : null}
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
