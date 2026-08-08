"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApiClientError, postVerdict } from "@/lib/api-client";
import type {
  BriefSnapshot,
  EvidenceDirection,
  FounderEvidenceKind,
  SessionContextV1,
  VentureStage,
  VerdictResult,
} from "@/lib/types";
import { normalizeBrief } from "@/lib/rubric";
import { parseSessionContextV1 } from "@/lib/validation";

export const VERDICT_STAGES = [
  "Parsing the brief",
  "Retrieving market sources",
  "Checking evidence references",
  "Applying stage gates",
  "Returning the next action",
] as const;

export const SAMPLE_BRIEF: BriefSnapshot = {
  idea: "Visa-aware travel planner for international students",
  targetUser: "F-1 students at US universities",
  currentAlternative: "Google Search, ChatGPT, and university international offices",
  ventureStage: "explore",
  evidenceKind: "claim",
  evidenceCount: 0,
  evidenceDirection: "untested",
  evidenceSummary: "",
};

export type VerdictStatus = "intake" | "loading" | "verdict";

const SESSION_STORAGE_KEY = "ps_ctx";
const DRAFT_STORAGE_KEY = "ps_intake_draft";
const SESSION_EVENT = "pitchslayer-session";
const HYDRATING = "__pitchslayer_hydrating__";

interface StoredVerdictState {
  ready: boolean;
  context: SessionContextV1 | null;
  draft: BriefSnapshot | null;
  invalidContext: boolean;
  invalidDraft: boolean;
}

function subscribeStorage(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(SESSION_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SESSION_EVENT, callback);
  };
}

function getStorageSnapshot(): string {
  try {
    return JSON.stringify([
      window.sessionStorage.getItem(SESSION_STORAGE_KEY),
      window.sessionStorage.getItem(DRAFT_STORAGE_KEY),
    ]);
  } catch {
    return JSON.stringify([null, null]);
  }
}

function getServerSnapshot(): string {
  return HYDRATING;
}

function resolveStoredState(raw: string): StoredVerdictState {
  if (raw === HYDRATING) {
    return {
      ready: false,
      context: null,
      draft: null,
      invalidContext: false,
      invalidDraft: false,
    };
  }

  const [contextRaw, draftRaw] = JSON.parse(raw) as [string | null, string | null];
  let context: SessionContextV1 | null = null;
  let draft: BriefSnapshot | null = null;
  let invalidContext = false;
  let invalidDraft = false;

  if (contextRaw) {
    try {
      const parsed = parseSessionContextV1(JSON.parse(contextRaw));
      if (parsed.ok) context = parsed.value;
      else invalidContext = true;
    } catch {
      invalidContext = true;
    }
  }

  if (draftRaw) {
    try {
      const candidate = JSON.parse(draftRaw) as Partial<BriefSnapshot>;
      if (
        (candidate.idea === undefined || typeof candidate.idea === "string") &&
        (candidate.targetUser === undefined || typeof candidate.targetUser === "string") &&
        (candidate.currentAlternative === undefined ||
          typeof candidate.currentAlternative === "string") &&
        (candidate.evidenceSummary === undefined || typeof candidate.evidenceSummary === "string") &&
        (candidate.evidenceCount === undefined ||
          (Number.isInteger(candidate.evidenceCount) &&
            candidate.evidenceCount >= 0 &&
            candidate.evidenceCount <= 10_000)) &&
        (candidate.ventureStage === undefined ||
          candidate.ventureStage === "explore" ||
          candidate.ventureStage === "validate" ||
          candidate.ventureStage === "commit") &&
        (candidate.evidenceKind === undefined ||
          candidate.evidenceKind === "claim" ||
          candidate.evidenceKind === "secondary" ||
          candidate.evidenceKind === "interview" ||
          candidate.evidenceKind === "behavior" ||
          candidate.evidenceKind === "commitment") &&
        (candidate.evidenceDirection === undefined ||
          candidate.evidenceDirection === "untested" ||
          candidate.evidenceDirection === "supports" ||
          candidate.evidenceDirection === "mixed" ||
          candidate.evidenceDirection === "contradicts") &&
        !(
          candidate.evidenceKind === "claim" &&
          candidate.evidenceDirection !== undefined &&
          candidate.evidenceDirection !== "untested"
        )
      ) {
        draft = normalizeBrief({
          idea: candidate.idea ?? "",
          targetUser: candidate.targetUser ?? "",
          currentAlternative: candidate.currentAlternative,
          ventureStage: candidate.ventureStage,
          evidenceKind: candidate.evidenceKind,
          evidenceCount: candidate.evidenceCount,
          evidenceDirection: candidate.evidenceDirection,
          evidenceSummary: candidate.evidenceSummary,
        });
      } else {
        invalidDraft = true;
      }
    } catch {
      invalidDraft = true;
    }
  }

  return { ready: true, context, draft, invalidContext, invalidDraft };
}

function writeStoredContext(context: SessionContextV1 | null): void {
  try {
    if (context) window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(context));
    else window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // The live flow remains usable when storage is blocked by the browser.
  }
}

function writeDraft(brief: BriefSnapshot | null): void {
  try {
    if (brief?.idea || brief?.targetUser) {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(brief));
    } else {
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    }
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // Draft persistence is a resilience enhancement, not a flow dependency.
  }
}

function waitForReveal(signal: AbortSignal, duration = 900): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, duration);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export function useVerdictSession() {
  const rawStorage = useSyncExternalStore(
    subscribeStorage,
    getStorageSnapshot,
    getServerSnapshot,
  );
  const stored = useMemo(() => resolveStoredState(rawStorage), [rawStorage]);
  const [ideaOverride, setIdeaState] = useState<string | null>(null);
  const [targetUserOverride, setTargetUserState] = useState<string | null>(null);
  const [currentAlternativeOverride, setCurrentAlternativeState] = useState<string | null>(null);
  const [ventureStageOverride, setVentureStageState] = useState<VentureStage | null>(null);
  const [evidenceKindOverride, setEvidenceKindState] = useState<FounderEvidenceKind | null>(null);
  const [evidenceCountOverride, setEvidenceCountState] = useState<number | null>(null);
  const [evidenceDirectionOverride, setEvidenceDirectionState] =
    useState<EvidenceDirection | null>(null);
  const [evidenceSummaryOverride, setEvidenceSummaryState] = useState<string | null>(null);
  const [statusOverride, setStatus] = useState<VerdictStatus | null>(null);
  const [stage, setStage] = useState(0);
  const [resultOverride, setResult] = useState<VerdictResult | null | undefined>(undefined);
  const [validatedBriefOverride, setValidatedBrief] = useState<
    BriefSnapshot | null | undefined
  >(undefined);
  const [error, setError] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const busyRef = useRef(false);
  const stageTimerRef = useRef<number | null>(null);
  const storedBrief = stored.context?.brief ?? stored.draft;
  const normalizedStoredBrief = normalizeBrief(
    storedBrief ?? { idea: "", targetUser: "" },
  );
  const idea = ideaOverride ?? storedBrief?.idea ?? "";
  const targetUser = targetUserOverride ?? storedBrief?.targetUser ?? "";
  const currentAlternative =
    currentAlternativeOverride ?? normalizedStoredBrief.currentAlternative;
  const ventureStage = ventureStageOverride ?? normalizedStoredBrief.ventureStage;
  const evidenceKind = evidenceKindOverride ?? normalizedStoredBrief.evidenceKind;
  const evidenceCount = evidenceCountOverride ?? normalizedStoredBrief.evidenceCount;
  const evidenceDirection =
    evidenceDirectionOverride ?? normalizedStoredBrief.evidenceDirection;
  const evidenceSummary = evidenceSummaryOverride ?? normalizedStoredBrief.evidenceSummary;
  const result =
    resultOverride !== undefined ? resultOverride : (stored.context?.verdict ?? null);
  const validatedBrief =
    validatedBriefOverride !== undefined
      ? validatedBriefOverride
      : (stored.context?.brief ?? null);
  const status = statusOverride ?? (stored.context ? "verdict" : "intake");

  const clearStageTimer = useCallback(() => {
    if (stageTimerRef.current !== null) {
      window.clearInterval(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
      clearStageTimer();
    },
    [clearStageTimer],
  );

  useEffect(() => {
    if (stored.invalidContext) writeStoredContext(null);
    if (stored.invalidDraft) writeDraft(null);
  }, [stored.invalidContext, stored.invalidDraft]);

  useEffect(() => {
    if (!stored.ready || status !== "intake") return;
    writeDraft({
      idea,
      targetUser,
      currentAlternative,
      ventureStage,
      evidenceKind,
      evidenceCount,
      evidenceDirection,
      evidenceSummary,
    });
  }, [
    currentAlternative,
    evidenceCount,
    evidenceDirection,
    evidenceKind,
    evidenceSummary,
    idea,
    status,
    stored.ready,
    targetUser,
    ventureStage,
  ]);

  const invalidateResult = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    busyRef.current = false;
    clearStageTimer();
    setIdeaState(idea);
    setTargetUserState(targetUser);
    setCurrentAlternativeState(currentAlternative);
    setVentureStageState(ventureStage);
    setEvidenceKindState(evidenceKind);
    setEvidenceCountState(evidenceCount);
    setEvidenceDirectionState(evidenceDirection);
    setEvidenceSummaryState(evidenceSummary);
    setResult(null);
    setValidatedBrief(null);
    setStatus("intake");
    setStage(0);
    setError("");
    writeStoredContext(null);
  }, [
    clearStageTimer,
    currentAlternative,
    evidenceCount,
    evidenceDirection,
    evidenceKind,
    evidenceSummary,
    idea,
    targetUser,
    ventureStage,
  ]);

  const setIdea = useCallback(
    (value: string) => {
      if (value === idea) return;
      if (result || status !== "intake") invalidateResult();
      setIdeaState(value);
    },
    [idea, invalidateResult, result, status],
  );

  const setTargetUser = useCallback(
    (value: string) => {
      if (value === targetUser) return;
      if (result || status !== "intake") invalidateResult();
      setTargetUserState(value);
    },
    [invalidateResult, result, status, targetUser],
  );

  const setCurrentAlternative = useCallback(
    (value: string) => {
      if (value === currentAlternative) return;
      if (result || status !== "intake") invalidateResult();
      setCurrentAlternativeState(value);
    },
    [currentAlternative, invalidateResult, result, status],
  );

  const setVentureStage = useCallback(
    (value: VentureStage) => {
      if (value === ventureStage) return;
      if (result || status !== "intake") invalidateResult();
      setVentureStageState(value);
    },
    [invalidateResult, result, status, ventureStage],
  );

  const setEvidenceKind = useCallback(
    (value: FounderEvidenceKind) => {
      if (value === evidenceKind) return;
      if (result || status !== "intake") invalidateResult();
      setEvidenceKindState(value);
      if (value === "claim") {
        setEvidenceCountState(0);
        setEvidenceDirectionState("untested");
        setEvidenceSummaryState("");
      }
    },
    [evidenceKind, invalidateResult, result, status],
  );

  const setEvidenceCount = useCallback(
    (value: number) => {
      if (value === evidenceCount) return;
      if (result || status !== "intake") invalidateResult();
      setEvidenceCountState(value);
    },
    [evidenceCount, invalidateResult, result, status],
  );

  const setEvidenceDirection = useCallback(
    (value: EvidenceDirection) => {
      if (value === evidenceDirection) return;
      if (result || status !== "intake") invalidateResult();
      setEvidenceDirectionState(value);
    },
    [evidenceDirection, invalidateResult, result, status],
  );

  const setEvidenceSummary = useCallback(
    (value: string) => {
      if (value === evidenceSummary) return;
      if (result || status !== "intake") invalidateResult();
      setEvidenceSummaryState(value);
    },
    [evidenceSummary, invalidateResult, result, status],
  );

  const loadSample = useCallback(() => {
    invalidateResult();
    setIdeaState(SAMPLE_BRIEF.idea);
    setTargetUserState(SAMPLE_BRIEF.targetUser);
    setCurrentAlternativeState(SAMPLE_BRIEF.currentAlternative ?? "");
    setVentureStageState(SAMPLE_BRIEF.ventureStage ?? "explore");
    setEvidenceKindState(SAMPLE_BRIEF.evidenceKind ?? "claim");
    setEvidenceCountState(SAMPLE_BRIEF.evidenceCount ?? 0);
    setEvidenceDirectionState(SAMPLE_BRIEF.evidenceDirection ?? "untested");
    setEvidenceSummaryState(SAMPLE_BRIEF.evidenceSummary ?? "");
  }, [invalidateResult]);

  const reset = useCallback(() => {
    invalidateResult();
    setIdeaState("");
    setTargetUserState("");
    setCurrentAlternativeState("");
    setVentureStageState("explore");
    setEvidenceKindState("claim");
    setEvidenceCountState(0);
    setEvidenceDirectionState("untested");
    setEvidenceSummaryState("");
  }, [invalidateResult]);

  const editBrief = useCallback(() => {
    invalidateResult();
  }, [invalidateResult]);

  const cancel = useCallback(() => {
    if (!busyRef.current) return;
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    busyRef.current = false;
    clearStageTimer();
    setStatus("intake");
    setStage(0);
    setError("");
  }, [clearStageTimer]);

  const validate = useCallback(async () => {
    const snapshot: BriefSnapshot = {
      idea: idea.trim(),
      targetUser: targetUser.trim(),
      currentAlternative: currentAlternative.trim(),
      ventureStage,
      evidenceKind,
      evidenceCount,
      evidenceDirection,
      evidenceSummary: evidenceSummary.trim(),
    };
    if (!snapshot.idea || busyRef.current) return;

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const controller = new AbortController();
    controllerRef.current = controller;
    busyRef.current = true;
    setError("");
    setStage(0);
    setStatus("loading");
    clearStageTimer();
    stageTimerRef.current = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, VERDICT_STAGES.length - 1));
    }, 180);

    try {
      const [verdict] = await Promise.all([
        postVerdict(snapshot, { signal: controller.signal }),
        waitForReveal(controller.signal),
      ]);
      if (requestId !== requestIdRef.current || controller.signal.aborted) return;
      const storedContext: SessionContextV1 = {
        version: 1,
        brief: Object.freeze({ ...snapshot }),
        verdict,
        provenance: verdict.provenance,
      };
      setResult(verdict);
      setValidatedBrief(storedContext.brief);
      setStage(VERDICT_STAGES.length - 1);
      setStatus("verdict");
      writeStoredContext(storedContext);
      writeDraft(null);
    } catch (caught) {
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;
      const message =
        caught instanceof ApiClientError
          ? `${caught.detail.message}${caught.detail.retryable ? " Try again." : ""}`
          : "The verdict engine failed. Your brief is still here. Try again.";
      setError(message);
      setStatus("intake");
    } finally {
      if (requestId === requestIdRef.current) {
        busyRef.current = false;
        controllerRef.current = null;
        clearStageTimer();
      }
    }
  }, [
    clearStageTimer,
    currentAlternative,
    evidenceCount,
    evidenceDirection,
    evidenceKind,
    evidenceSummary,
    idea,
    targetUser,
    ventureStage,
  ]);

  const canEnterDefense = Boolean(result && validatedBrief && status === "verdict");
  const sessionContext = useMemo<SessionContextV1 | null>(() => {
    if (!result || !validatedBrief || !canEnterDefense) return null;
    return {
      version: 1,
      brief: validatedBrief,
      verdict: result,
      provenance: result.provenance,
    };
  }, [canEnterDefense, result, validatedBrief]);

  return {
    idea,
    targetUser,
    currentAlternative,
    ventureStage,
    evidenceKind,
    evidenceCount,
    evidenceDirection,
    evidenceSummary,
    status,
    stage,
    result,
    validatedBrief,
    error,
    isBusy: status === "loading",
    canEnterDefense,
    sessionContext,
    setIdea,
    setTargetUser,
    setCurrentAlternative,
    setVentureStage,
    setEvidenceKind,
    setEvidenceCount,
    setEvidenceDirection,
    setEvidenceSummary,
    loadSample,
    reset,
    editBrief,
    cancel,
    validate,
  };
}
