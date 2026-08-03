"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  CourtroomJudge,
  ProjectionRoomPhase,
  ProjectionRoomSceneProps,
} from "@/app/components/ProjectionRoomScene";
import styles from "./CourtroomExperience.module.css";

const ProjectionRoomScene = dynamic(
  () =>
    import("@/app/components/ProjectionRoomScene").then(
      (module) => module.ProjectionRoomScene,
    ),
  { ssr: false },
);

export interface CourtroomSceneState {
  phase: ProjectionRoomPhase;
  score?: number;
  analysisStage: number;
  activeJudge: CourtroomJudge | null;
  signal: number;
  signalDirection: -1 | 0 | 1;
}

interface CourtroomSceneContextValue {
  state: CourtroomSceneState;
  updateScene: (next: Partial<CourtroomSceneState>) => void;
  focusJudge: (judge: CourtroomJudge | null) => void;
}

const INITIAL_STATE: CourtroomSceneState = {
  phase: "intake",
  analysisStage: 0,
  activeJudge: null,
  signal: 0,
  signalDirection: 0,
};

const CourtroomSceneContext = createContext<CourtroomSceneContextValue | null>(
  null,
);

function sceneStateChanged(
  current: CourtroomSceneState,
  next: CourtroomSceneState,
): boolean {
  return (
    current.phase !== next.phase ||
    current.score !== next.score ||
    current.analysisStage !== next.analysisStage ||
    current.activeJudge !== next.activeJudge ||
    current.signal !== next.signal ||
    current.signalDirection !== next.signalDirection
  );
}

export function CourtroomExperience({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<CourtroomSceneState>(INITIAL_STATE);
  const sceneVisible = pathname === "/" || pathname.startsWith("/arena");

  const updateScene = useCallback((next: Partial<CourtroomSceneState>) => {
    setState((current) => {
      const merged = { ...current, ...next };
      return sceneStateChanged(current, merged) ? merged : current;
    });
  }, []);

  const focusJudge = useCallback((judge: CourtroomJudge | null) => {
    setState((current) =>
      current.activeJudge === judge ? current : { ...current, activeJudge: judge },
    );
  }, []);

  const value = useMemo(
    () => ({ state, updateScene, focusJudge }),
    [focusJudge, state, updateScene],
  );

  const sceneProps: ProjectionRoomSceneProps = {
    ...state,
    active: true,
    onFocusJudge: focusJudge,
  };

  return (
    <CourtroomSceneContext.Provider value={value}>
      <div className={styles.shell}>
        {sceneVisible ? <ProjectionRoomScene {...sceneProps} /> : null}
        <div className={styles.content}>{children}</div>
      </div>
    </CourtroomSceneContext.Provider>
  );
}

export function useCourtroomScene(): CourtroomSceneContextValue {
  const context = useContext(CourtroomSceneContext);
  if (!context) {
    throw new Error("useCourtroomScene must be used inside CourtroomExperience");
  }
  return context;
}
