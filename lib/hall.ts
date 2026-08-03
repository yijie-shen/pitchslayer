import hallData from "./hall-data.json";
import type { Scorecard, VerdictResult } from "./types";

export interface HallCase {
  id: string;
  reveal: string;
  outcome: string;
  source: {
    label: string;
    url: string;
    asOf: string;
  };
  brief: string;
  targetUser: string;
  verdict: VerdictResult["verdict"];
  brutalTruth: string;
  scorecard: Scorecard;
  recommendedPivot: string;
}

export interface HallData {
  generatedAt: string;
  model: string;
  cases: HallCase[];
}

export const HALL: HallData = hallData as HallData;
