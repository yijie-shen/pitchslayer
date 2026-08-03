"use client";

import { ArrowDown, CornersOut, HandGrabbing } from "@phosphor-icons/react";
import { preload } from "react-dom";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCourtroomScene } from "@/app/components/CourtroomExperience";
import type { CourtroomJudge } from "@/app/components/ProjectionRoomScene";
import { useHydrated } from "@/app/hooks/useHydrated";
import { isChineseLocale, type AppLocale } from "@/lib/locale";
import styles from "./LandingHero.module.css";

type IntroState = "loading" | "playing" | "interactive" | "failed";
const FILM_START_TIMEOUT_MS = 7_000;

const PANEL: Array<{
  id: CourtroomJudge;
  name: string;
  roleEn: string;
  roleZh: string;
}> = [
  { id: "vc", name: "Marcus", roleEn: "Venture lens", roleZh: "资本视角" },
  {
    id: "customer",
    name: "Priya",
    roleEn: "Customer truth",
    roleZh: "客户真相",
  },
  { id: "pm", name: "Dev", roleEn: "Delivery risk", roleZh: "交付风险" },
];

function subscribeReducedMotion(callback: () => void): () => void {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function reducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function reducedMotionServerSnapshot(): boolean {
  return false;
}

export function LandingHero({ locale }: { locale: AppLocale }) {
  // The poster is the landing LCP element; fetch it ahead of the video pipeline.
  preload("/assets/courtroom-hero-poster.jpg", { as: "image", fetchPriority: "high" });
  const zh = isChineseLocale(locale);
  const hydrated = useHydrated();
  const systemReduceMotion = useSyncExternalStore(
    subscribeReducedMotion,
    reducedMotionSnapshot,
    reducedMotionServerSnapshot,
  );
  const reduceMotion = hydrated && systemReduceMotion;
  const { state, focusJudge } = useCourtroomScene();
  const [introState, setIntroState] = useState<IntroState>("loading");
  const filmRef = useRef<HTMLVideoElement>(null);
  const filmFailed = introState === "failed";
  const interactive = reduceMotion || introState === "interactive" || filmFailed;

  useEffect(() => {
    const film = filmRef.current;
    if (!film) return;

    if (interactive) {
      film.pause();
      return;
    }

    const visibility = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        void film
          .play()
          .then(() => {
            setIntroState((current) =>
              current === "loading" ? "playing" : current,
            );
          })
          .catch(() => {
            setIntroState((current) =>
              current === "interactive" ? current : "failed",
            );
          });
      } else {
        film.pause();
      }
    });
    const startWatchdog = window.setTimeout(() => {
      setIntroState((current) => {
        if (current !== "loading") return current;
        return film.currentTime > 0 && !film.paused ? "playing" : "failed";
      });
    }, FILM_START_TIMEOUT_MS);
    visibility.observe(film);
    return () => {
      window.clearTimeout(startWatchdog);
      visibility.disconnect();
    };
  }, [interactive]);

  const introLabel = reduceMotion
    ? zh
      ? "静态 3D 模式 · 点击评审探索"
      : "Static 3D mode · select a judge"
    : filmFailed
      ? zh
        ? "视频不可用 · 已安全进入 3D 审判庭"
        : "Film unavailable · interactive court is ready"
      : interactive
        ? zh
          ? "3D 审判庭已接管 · 移动光标探索"
          : "Interactive court live · move to explore"
        : introState === "playing"
          ? zh
            ? "开场片 · 仅播放一次"
            : "Opening film · plays once"
          : zh
            ? "正在载入开场片"
            : "Loading opening film";

  function enterInteractive() {
    setIntroState("interactive");
  }

  function beginTest() {
    enterInteractive();
    focusJudge(null);
    document.getElementById("pressure-test")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }

  return (
    <section
      className={styles.hero}
      aria-labelledby="landing-title"
      data-entered={interactive || undefined}
      data-film-failed={filmFailed || undefined}
      data-interactive={interactive || undefined}
      data-intro-state={reduceMotion ? "reduced" : introState}
      data-landing-hero=""
      data-reduced-motion={reduceMotion || undefined}
    >
      <div className={styles.filmLayer} data-cinematic-intro="" aria-hidden="true">
        <video
          ref={filmRef}
          autoPlay={!reduceMotion}
          muted
          playsInline
          poster="/assets/courtroom-hero-poster.jpg"
          preload="auto"
          tabIndex={-1}
          onEnded={enterInteractive}
          onError={() =>
            setIntroState((current) =>
              current === "interactive" ? current : "failed",
            )
          }
          onPlaying={() =>
            setIntroState((current) =>
              current === "loading" ? "playing" : current,
            )
          }
        >
          <source
            media="(min-width: 2560px)"
            src="/assets/courtroom-hero-4k.mp4"
            type="video/mp4"
          />
          <source src="/assets/courtroom-hero-1080.mp4" type="video/mp4" />
        </video>
      </div>

      <div className={styles.introControls} aria-live="polite">
        <span>
          <i aria-hidden="true" />
          {introLabel}
        </span>
        {!interactive ? (
          <button type="button" onClick={enterInteractive}>
            {zh ? "直接进入 3D" : "Skip to 3D"}
            <b aria-hidden="true">↗</b>
          </button>
        ) : null}
      </div>

      <div className={styles.topline}>
        <a className={styles.brand} href="#landing-title" aria-label={zh ? "PitchSlayer 开场" : "PitchSlayer opening"}>
          Pitch<span>Slayer</span>
        </a>
        <span>{zh ? "AI 创业审判庭 / 公开测试" : "AI venture court / public session"}</span>
        <span>PS—001 / 2026</span>
      </div>

      <div className={styles.copy}>
        <span className={styles.eyebrow}>{zh ? "把想法送上证人席" : "Put the idea on the stand"}</span>
        <h1 id="landing-title">
          {zh ? (
            <>
              想法上庭。
              <br />
              <em>现场答辩。</em>
            </>
          ) : (
            <>
              Pitch on trial.
              <br />
              <em>Defend it live.</em>
            </>
          )}
        </h1>
        <p>
          {zh
            ? "三位 AI 评审会质疑市场、客户与交付。你得到的不只是一张分数，而是一场可以反复演练的真实答辩。"
            : "Three AI judges test market, customer, and delivery. Not a vanity score—a live defense you can rehearse."}
        </p>
        <p className={styles.dataNotice}>
          {zh
            ? "请勿提交机密信息。实时模式会把简报交给已配置的 AI 服务分析；证据搜索会使用由简报生成的查询词。"
            : "Don't submit confidential information. In live mode, your brief may be sent to the configured AI provider for analysis; evidence search may use a query derived from your brief."}
        </p>
        <button className={styles.primaryAction} type="button" onClick={beginTest}>
          <span>{zh ? "提交案件" : "Submit the case"}</span>
          <ArrowDown size={19} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div className={styles.panelControls} aria-label={zh ? "聚焦评审" : "Focus a judge"}>
        <div className={styles.panelHeading}>
          <span>{zh ? "指定评审团" : "Assigned panel"}</span>
          <small>
            {interactive
              ? zh
                ? "点击聚焦"
                : "Tap to focus"
              : zh
                ? "片尾开启"
                : "Opens after film"}
          </small>
        </div>
        {PANEL.map((judge, index) => (
          <button
            key={judge.id}
            type="button"
            data-judge={judge.id}
            data-active={state.activeJudge === judge.id || undefined}
            aria-pressed={state.activeJudge === judge.id}
            disabled={!interactive}
            onClick={() => focusJudge(state.activeJudge === judge.id ? null : judge.id)}
          >
            <i aria-hidden="true">0{index + 1}</i>
            <span>
              <strong>{judge.name}</strong>
              <small>{zh ? judge.roleZh : judge.roleEn}</small>
            </span>
            <CornersOut size={17} aria-hidden="true" />
          </button>
        ))}
      </div>

      <div className={styles.dragHint} aria-hidden="true">
        <HandGrabbing size={18} />
        <span>
          {interactive
            ? zh
              ? "移动光标 · 聚焦评审 · 拖动案件卷宗"
              : "Move · focus a judge · drag the case file"
            : zh
              ? "片尾自动进入可交互 3D"
              : "Interactive 3D takes over after the film"}
        </span>
      </div>

      <div className={styles.edgeIndex} aria-hidden="true">
        <span>01</span>
        <i />
        <span>03</span>
      </div>
    </section>
  );
}
