"use client";

import {
  ArrowCounterClockwise,
  ArrowLeft,
  WarningDiamond,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect } from "react";
import styles from "./error.module.css";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.roomGlow} aria-hidden="true" />
      <div className={styles.shell}>
        <div className={styles.brand}>
          Pitch<strong>Slayer</strong>
        </div>
        <section className={styles.panel} aria-labelledby="error-title">
          <WarningDiamond size={28} weight="regular" aria-hidden="true" />
          <span>Recoverable system state</span>
          <h1 id="error-title">The projection dropped.</h1>
          <p>Your brief is still safe. Restart this view or return to intake.</p>
          <div className={styles.actions}>
            <button type="button" onClick={reset}>
              <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
              Retry projection
            </button>
            <Link href="/">
              <ArrowLeft size={18} weight="regular" aria-hidden="true" />
              Back to intake
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
