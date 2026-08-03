"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./AnimatedScore.module.css";

interface AnimatedScoreProps {
  value: number;
  duration?: number;
}

interface DeltaChip {
  id: number;
  amount: number;
}

function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

export function AnimatedScore({ value, duration = 650 }: AnimatedScoreProps) {
  const [displayed, setDisplayed] = useState(value);
  const [pulse, setPulse] = useState<"up" | "down" | null>(null);
  const [chip, setChip] = useState<DeltaChip | null>(null);
  const previousRef = useRef(value);
  const frameRef = useRef(0);
  const chipIdRef = useRef(0);

  useEffect(() => {
    const from = previousRef.current;
    if (from === value) return;
    previousRef.current = value;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delta = value - from;

    if (reduceMotion) {
      const settleTimer = window.setTimeout(() => setDisplayed(value), 0);
      return () => window.clearTimeout(settleTimer);
    }

    setPulse(delta < 0 ? "down" : "up");
    chipIdRef.current += 1;
    setChip({ id: chipIdRef.current, amount: delta });

    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setDisplayed(Math.round(from + (value - from) * easeOutCubic(progress)));
      if (progress < 1) {
        frameRef.current = window.requestAnimationFrame(step);
      }
    };
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = window.requestAnimationFrame(step);

    // Hidden or throttled tabs never fire rAF; guarantee the final value lands.
    const settleTimer = window.setTimeout(() => {
      window.cancelAnimationFrame(frameRef.current);
      setDisplayed(value);
    }, duration + 80);
    const pulseTimer = window.setTimeout(() => setPulse(null), 660);
    const chipTimer = window.setTimeout(() => setChip(null), 1000);
    return () => {
      window.cancelAnimationFrame(frameRef.current);
      window.clearTimeout(settleTimer);
      window.clearTimeout(pulseTimer);
      window.clearTimeout(chipTimer);
    };
  }, [duration, value]);

  return (
    <span className={styles.wrap}>
      <strong className={styles.value} data-pulse={pulse ?? undefined}>
        {displayed}
      </strong>
      {chip ? (
        <span
          key={chip.id}
          className={styles.delta}
          data-kind={chip.amount < 0 ? "down" : "up"}
          aria-hidden="true"
        >
          {chip.amount > 0 ? `+${chip.amount}` : chip.amount}
        </span>
      ) : null}
    </span>
  );
}
