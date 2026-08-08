"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApiClientError, postCombat, postSessionVerification } from "@/lib/api-client";
import {
  MAX_ROUNDS,
  SCORE_MODEL,
  scorePathFromHistory,
  defenseEntryScore,
  type BriefSnapshot,
  type PanelQuestion,
  type Provenance,
  type QA,
  type SessionContextV1,
  type ScoreModel,
  type ThreadItem,
} from "@/lib/types";
import { parseSessionContextV1 } from "@/lib/validation";

export type StorageStatus = "hydrating" | "ready" | "missing" | "invalid";

const STORAGE_KEY = "ps_ctx";
const HYDRATING = "__pitchslayer_hydrating__";
const SESSION_EVENT = "pitchslayer-session";
const COMBAT_VERSION = 1;
const DEFAULT_PROVENANCE: Provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
};

interface CombatSnapshotBase {
  contextKey: string;
  score: number;
  history: QA[];
  pending: PanelQuestion | null;
  thread: ThreadItem[];
  answer: string;
  done: boolean;
  provenance: Provenance;
  sessionToken?: string;
}

interface CombatSnapshotV1 extends CombatSnapshotBase {
  version: 1;
}

interface CombatSnapshotV2 extends CombatSnapshotBase {
  version: 2;
  scoreModel: ScoreModel;
  scorePath: number[];
}

type CombatSnapshot = CombatSnapshotV1 | CombatSnapshotV2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function contextKey(context: SessionContextV1): string {
  return JSON.stringify([
    context.brief.idea,
    context.brief.targetUser,
    context.verdict.runId ?? "",
  ]);
}

function isProvenance(value: unknown): value is Provenance {
  if (!isRecord(value)) return false;
  return (
    (value.generationMode === "mock" || value.generationMode === "live") &&
    (value.evidenceMode === "cached-demo" || value.evidenceMode === "live-search") &&
    typeof value.degraded === "boolean" &&
    (value.provider === undefined ||
      value.provider === "anthropic" ||
      value.provider === "deepseek")
  );
}

function isPanelQuestion(value: unknown): value is PanelQuestion {
  return (
    isRecord(value) &&
    typeof value.agent === "string" &&
    value.agent.length > 0 &&
    typeof value.question === "string" &&
    value.question.length > 0
  );
}

function isHistoryItem(value: unknown): value is QA {
  return (
    isRecord(value) &&
    typeof value.agent === "string" &&
    typeof value.question === "string" &&
    typeof value.answer === "string" &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.critique === "string"
  );
}

function isThreadItem(value: unknown): value is ThreadItem {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.text !== "string") {
    return false;
  }
  if (value.kind === "answer") return true;
  if (value.kind === "question") return typeof value.agent === "string";
  return (
    value.kind === "critique" &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.delta === "number" &&
    Number.isFinite(value.delta)
  );
}

function isScorePath(value: unknown, historyLength: number, finalScore: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === historyLength + 1 &&
    value.every(
      (item) => Number.isInteger(item) && (item as number) >= 0 && (item as number) <= 100,
    ) &&
    value[value.length - 1] === finalScore
  );
}

function parseCombatSnapshot(value: unknown, expectedContextKey: string): CombatSnapshot | null {
  if (
    !isRecord(value) ||
    (value.version !== COMBAT_VERSION && value.version !== 2) ||
    value.contextKey !== expectedContextKey ||
    typeof value.score !== "number" ||
    !Number.isFinite(value.score) ||
    value.score < 0 ||
    value.score > 100 ||
    !Array.isArray(value.history) ||
    value.history.length > MAX_ROUNDS ||
    !value.history.every(isHistoryItem) ||
    (value.pending !== null && !isPanelQuestion(value.pending)) ||
    !Array.isArray(value.thread) ||
    !value.thread.every(isThreadItem) ||
    typeof value.answer !== "string" ||
    typeof value.done !== "boolean" ||
    !isProvenance(value.provenance) ||
    (value.sessionToken !== undefined && typeof value.sessionToken !== "string")
  ) {
    return null;
  }

  if (
    value.version === 2 &&
    ((value.scoreModel !== SCORE_MODEL && value.scoreModel !== "weighted-v2") ||
      !isScorePath(value.scorePath, value.history.length, value.score))
  ) {
    return null;
  }

  const base = {
    contextKey: value.contextKey,
    score: value.score,
    history: value.history,
    pending: value.pending,
    thread: value.thread,
    answer: value.answer,
    done: value.done,
    provenance: value.provenance,
    ...(typeof value.sessionToken === "string" ? { sessionToken: value.sessionToken } : {}),
  };

  return value.version === 2
    ? {
        ...base,
        version: 2,
        scoreModel: value.scoreModel as ScoreModel,
        scorePath: value.scorePath as number[],
      }
    : { ...base, version: 1 };
}

function removeCombatSnapshot(): void {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return;
    const contextOnly = { ...parsed };
    delete contextOnly.combat;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(contextOnly));
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // A malformed base context is handled by the existing session boundary.
  }
}

function subscribeStorage(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(SESSION_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SESSION_EVENT, callback);
  };
}

function getStorageSnapshot(): string | null {
  return window.sessionStorage.getItem(STORAGE_KEY);
}

function getServerSnapshot(): string {
  return HYDRATING;
}

function resolveStoredSession(raw: string | null): {
  status: StorageStatus;
  context: SessionContextV1 | null;
  combat: CombatSnapshot | null;
} {
  if (raw === HYDRATING) return { status: "hydrating", context: null, combat: null };
  if (raw === null) return { status: "missing", context: null, combat: null };

  try {
    const value: unknown = JSON.parse(raw);
    const parsed = parseSessionContextV1(value);
    const combat =
      parsed.ok && isRecord(value)
        ? parseCombatSnapshot(value.combat, contextKey(parsed.value))
        : null;
    return parsed.ok
      ? {
          status: "ready",
          context: parsed.value,
          combat,
        }
      : { status: "invalid", context: null, combat: null };
  } catch {
    return { status: "invalid", context: null, combat: null };
  }
}

function questionItem(question: PanelQuestion, id: string): ThreadItem {
  return { id, kind: "question", agent: question.agent, text: question.question };
}

function verifiedThread(
  history: QA[],
  pending: PanelQuestion | null,
  scorePath: number[],
): ThreadItem[] {
  const items: ThreadItem[] = [];
  let id = 0;
  for (const [index, turn] of history.entries()) {
    items.push({ id: `question-${++id}`, kind: "question", agent: turn.agent, text: turn.question });
    items.push({ id: `answer-${++id}`, kind: "answer", text: turn.answer });
    items.push({
      id: `critique-${++id}`,
      kind: "critique",
      score: turn.score,
      delta: (scorePath[index + 1] ?? scorePath[index] ?? 0) - (scorePath[index] ?? 0),
      text: turn.critique,
    });
  }
  if (pending) {
    items.push({ id: `question-${++id}`, kind: "question", agent: pending.agent, text: pending.question });
  }
  return items;
}

export function useCombatSession() {
  const rawStorage = useSyncExternalStore(
    subscribeStorage,
    getStorageSnapshot,
    getServerSnapshot,
  );
  const stored = useMemo(() => resolveStoredSession(rawStorage), [rawStorage]);
  const context = stored.context;
  // Current evidence-gated sessions start the separate defense rehearsal at
  // neutral 50. Legacy snapshots still derive their historical entry score.
  const startingScore = useMemo(
    () => (context ? defenseEntryScore(context.verdict) : 100),
    [context],
  );
  const [scoreState, setScoreState] = useState<number | null>(null);
  const score = scoreState ?? startingScore;
  const [scorePath, setScorePath] = useState<number[]>([startingScore]);
  const [scoreModel, setScoreModel] = useState<ScoreModel>(SCORE_MODEL);
  const [history, setHistory] = useState<QA[]>([]);
  const [pending, setPending] = useState<PanelQuestion | null>(null);
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [provenance, setProvenance] = useState<Provenance>(DEFAULT_PROVENANCE);
  const [sessionToken, setSessionToken] = useState<string | undefined>(undefined);
  const [combatReady, setCombatReady] = useState(false);
  const [error, setError] = useState("");
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const busyRef = useRef(false);
  const openedBriefRef = useRef("");
  const itemIdRef = useRef(0);
  const nextItemId = useCallback((prefix: string) => {
    itemIdRef.current += 1;
    return `${prefix}-${itemIdRef.current}`;
  }, []);

  useEffect(() => {
    if (stored.status === "invalid") {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  }, [stored.status]);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
    },
    [],
  );

  const openCombat = useCallback(
    async (
      brief: BriefSnapshot,
      runId?: string,
      token?: string,
      force = false,
    ) => {
      if (busyRef.current && !force) return;
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      busyRef.current = true;
      setBusy(true);
      setError("");

      try {
        const response = await postCombat(
          {
            ...brief,
            history: [],
            runId,
            sessionToken: token,
            currentScore: startingScore,
          },
          { signal: controller.signal },
        );
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setProvenance(response.provenance);
        if (response.sessionToken) setSessionToken(response.sessionToken);
        if (response.next) {
          setPending(response.next);
          setThread([questionItem(response.next, nextItemId("question"))]);
          setDone(false);
        } else {
          setPending(null);
          setDone(true);
        }
        setCombatReady(true);
      } catch (caught) {
        if (controller.signal.aborted || requestId !== requestIdRef.current) return;
        setError(
          caught instanceof ApiClientError
            ? caught.detail.message
            : "The panel failed to open. Return to intake or try again.",
        );
      } finally {
        if (requestId === requestIdRef.current) {
          controllerRef.current = null;
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [nextItemId, startingScore],
  );

  const briefKey = context ? contextKey(context) : "";

  useEffect(() => {
    if (stored.status !== "ready" || !context || openedBriefRef.current === briefKey) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      openedBriefRef.current = briefKey;
      if (stored.combat) {
        const restored = stored.combat;
        const restoredToken = restored.sessionToken ?? context.verdict.sessionToken;
        setCombatReady(false);
        setBusy(true);
        busyRef.current = true;
        void postSessionVerification({
          ...context.brief,
          history: restored.history,
          runId: context.verdict.runId,
          sessionToken: restoredToken,
          currentScore: restored.score,
          ...(restored.pending ? { pendingQuestion: restored.pending } : {}),
          completed: restored.done,
        })
          .then((verification) => {
            if (cancelled) return;
            const restoredScorePath =
              restored.version === 2
                ? restored.scorePath
                : scorePathFromHistory(restored.score, restored.history, "legacy-v1");
            const thread = verifiedThread(restored.history, restored.pending, restoredScorePath);
            setScoreState(restored.score);
            setScorePath(restoredScorePath);
            setScoreModel(
              restored.version === 2 ? restored.scoreModel : "weighted-v2",
            );
            setHistory(restored.history);
            setPending(restored.pending);
            setThread(thread);
            setAnswer(restored.answer);
            setDone(restored.done);
            setProvenance(verification.provenance);
            setSessionToken(restoredToken);
            setError("");
            itemIdRef.current = thread.length;
            busyRef.current = false;
            setBusy(false);
            setCombatReady(true);
          })
          .catch((caught) => {
            if (cancelled) return;
            const invalidSession =
              caught instanceof ApiClientError &&
              (caught.status === 401 || caught.detail.code === "INVALID_SESSION");
            if (!invalidSession) {
              setError(
                caught instanceof ApiClientError
                  ? `${caught.detail.message} Your saved defense is still here.`
                  : "The saved defense could not be checked. Your work is still here.",
              );
              busyRef.current = false;
              setBusy(false);
              return;
            }
            removeCombatSnapshot();
            setScoreState(null);
            setScorePath([startingScore]);
            setHistory([]);
            setPending(null);
            setThread([]);
            setAnswer("");
            setDone(false);
            setProvenance(context.provenance);
            setSessionToken(context.verdict.sessionToken);
            setError("");
            busyRef.current = false;
            setBusy(false);
            void openCombat(
              context.brief,
              context.verdict.runId,
              context.verdict.sessionToken,
              true,
            );
          });
        return;
      }

      setProvenance(context.provenance);
      setSessionToken(context.verdict.sessionToken);
      setScoreState(null);
      setScorePath([startingScore]);
      setScoreModel(context.verdict.assessment ? SCORE_MODEL : "weighted-v2");
      setCombatReady(false);
      void openCombat(
        context.brief,
        context.verdict.runId,
        context.verdict.sessionToken,
      );
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    briefKey,
    context,
    openCombat,
    restoreAttempt,
    startingScore,
    stored.combat,
    stored.status,
  ]);

  useEffect(() => {
    if (stored.status !== "ready" || !context || !combatReady || busy) return;

    const snapshot: CombatSnapshotV2 = {
      version: 2,
      scoreModel,
      scorePath,
      contextKey: briefKey,
      score,
      history,
      pending,
      thread,
      answer,
      done,
      provenance,
      ...(sessionToken ? { sessionToken } : {}),
    };

    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      const current: unknown = raw ? JSON.parse(raw) : context;
      const base = isRecord(current) ? current : context;
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...base, ...context, combat: snapshot }),
      );
    } catch {
      // Storage can be unavailable in hardened browser modes. The active tab
      // remains usable even when refresh recovery cannot be written.
    }
  }, [
    answer,
    briefKey,
    busy,
    combatReady,
    context,
    done,
    history,
    pending,
    provenance,
    score,
    scoreModel,
    scorePath,
    sessionToken,
    stored.status,
    thread,
  ]);

  const submit = useCallback(async () => {
    if (!context || !pending || !answer.trim() || busyRef.current || done) return;
    const submittedAnswer = answer.trim();
    const submittedQuestion = pending;
    const optimisticId = nextItemId("answer");
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setAnswer("");
    setThread((items) => [
      ...items,
      { id: optimisticId, kind: "answer", text: submittedAnswer },
    ]);

    try {
      const response = await postCombat(
        {
          ...context.brief,
          history,
          pendingQuestion: submittedQuestion,
          answer: submittedAnswer,
          runId: context.verdict.runId,
          sessionToken,
          currentScore: score,
        },
        { signal: controller.signal },
      );
      if (requestId !== requestIdRef.current || controller.signal.aborted) return;
      setProvenance(response.provenance);
      if (response.sessionToken) setSessionToken(response.sessionToken);

      if (response.graded) {
        const grade = response.graded;
        const scoreAfter = Math.max(0, Math.min(100, score + grade.delta));
        setScoreState(scoreAfter);
        setScorePath((path) => [...path, scoreAfter]);
        setThread((items) => [
          ...items,
          {
            id: nextItemId("critique"),
            kind: "critique",
            score: grade.score,
            delta: grade.delta,
            text: grade.critique,
          },
        ]);
        setHistory((items) => [
          ...items,
          {
            agent: submittedQuestion.agent,
            question: submittedQuestion.question,
            answer: submittedAnswer,
            score: grade.score,
            critique: grade.critique,
          },
        ]);
      }

      if (response.done || !response.next) {
        setDone(true);
        setPending(null);
      } else {
        setPending(response.next);
        setThread((items) => [
          ...items,
          questionItem(response.next!, nextItemId("question")),
        ]);
      }
    } catch (caught) {
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;
      setThread((items) => items.filter((item) => item.id !== optimisticId));
      setAnswer((current) => (current.trim() ? current : submittedAnswer));
      setError(
        caught instanceof ApiClientError
          ? caught.detail.message
          : "The answer was not scored. It is still in the dock. Try again.",
      );
    } finally {
      if (requestId === requestIdRef.current) {
        controllerRef.current = null;
        busyRef.current = false;
        setBusy(false);
      }
    }
  }, [
    answer,
    context,
    done,
    history,
    nextItemId,
    pending,
    score,
    sessionToken,
  ]);

  const replay = useCallback(() => {
    if (!context) return;
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    busyRef.current = false;
    setBusy(false);
    setCombatReady(false);
    setScoreState(null);
    setScorePath([startingScore]);
    setScoreModel(context.verdict.assessment ? SCORE_MODEL : "weighted-v2");
    setHistory([]);
    setPending(null);
    setThread([]);
    setAnswer("");
    setDone(false);
    setProvenance(context.provenance);
    setSessionToken(context.verdict.sessionToken);
    setError("");
    removeCombatSnapshot();
    void openCombat(
      context.brief,
      context.verdict.runId,
      context.verdict.sessionToken,
      true,
    );
  }, [context, openCombat, startingScore]);

  const clearStoredSession = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    busyRef.current = false;
    openedBriefRef.current = "";
    itemIdRef.current = 0;
    setBusy(false);
    setCombatReady(false);
    setScoreState(null);
    setScorePath([100]);
    setScoreModel(SCORE_MODEL);
    setHistory([]);
    setPending(null);
    setThread([]);
    setAnswer("");
    setDone(false);
    setProvenance(DEFAULT_PROVENANCE);
    setSessionToken(undefined);
    setError("");
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.sessionStorage.removeItem("ps_intake_draft");
    window.dispatchEvent(new Event(SESSION_EVENT));
  }, []);

  const weakest = useMemo(
    () => [...history].sort((a, b) => a.score - b.score).slice(0, 3),
    [history],
  );

  return {
    storageStatus: stored.status,
    context,
    score,
    entryScore: startingScore,
    scorePath,
    history,
    pending,
    thread,
    answer,
    busy,
    done,
    sessionToken,
    provenance,
    error,
    restoringSaved: Boolean(stored.combat && !combatReady),
    weakest,
    round: Math.min(history.length + 1, MAX_ROUNDS),
    setAnswer,
    submit,
    replay,
    retryOpening: context
      ? stored.combat
        ? () => {
            openedBriefRef.current = "";
            setError("");
            setRestoreAttempt((attempt) => attempt + 1);
          }
        : () => openCombat(context.brief, context.verdict.runId, sessionToken, true)
      : undefined,
    clearStoredSession,
  };
}
