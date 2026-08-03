import { ArrowLeft, Scales } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { Metadata } from "next";
import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found | PitchSlayer",
  description: "The requested PitchSlayer case file could not be found.",
};

export default function NotFound() {
  return (
    <main id="main-content" className={styles.page}>
      <section className={styles.desk} aria-labelledby="not-found-title">
        <aside className={styles.rail} aria-label="Case status">
          <span>PitchSlayer</span>
          <div>
            <small>Case status</small>
            <strong>Not on file</strong>
          </div>
          <p>Requested route could not be entered into evidence.</p>
        </aside>

        <div className={styles.paper}>
          <div className={styles.meta} aria-hidden="true">
            <span>Error docket</span>
            <span>PS / 404</span>
          </div>
          <p className={styles.eyebrow}>The court finds</p>
          <h1 id="not-found-title">This page has no case file.</h1>
          <p className={styles.explanation}>
            The address may be outdated or mistyped. Return to intake to put a new brief on the
            record.
          </p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/">
              <ArrowLeft size={18} weight="bold" aria-hidden="true" />
              Return to intake
            </Link>
            <Link className={styles.secondary} href="/hall">
              <Scales size={17} weight="regular" aria-hidden="true" />
              View historical stress tests
            </Link>
          </div>
          <span className={styles.stamp} aria-hidden="true">
            404
          </span>
        </div>
      </section>
    </main>
  );
}
