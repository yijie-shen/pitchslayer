// Live market-evidence search via Tavily (https://tavily.com).
// Enabled when TAVILY_API_KEY is set; every failure falls back to the
// cached demo evidence set so the user flow never breaks.

import type { EvidenceItem } from "./types";
import { INPUT_LIMITS, isSafeHttpUrl } from "./validation";

const TAVILY_URL = "https://api.tavily.com/search";
// The search sits serially in front of the verdict call, so its budget must
// stay well under the loading stage's patience.
const configuredSearchTimeout = Number(process.env.SEARCH_TIMEOUT_MS);
const SEARCH_TIMEOUT_MS =
  Number.isFinite(configuredSearchTimeout) && configuredSearchTimeout > 0
    ? Math.min(6_000, Math.floor(configuredSearchTimeout))
    : 6_000;
const MAX_RESULTS = 6;
// Snippets shorter than this are usually nav crumbs or cookie-banner fragments,
// not claims an interrogator can actually cite.
const MIN_CLAIM_LENGTH = 40;
const MIN_TITLE_LENGTH = 8;
// Hosts whose snippets are image grids, logins, or engagement bait rather
// than citable market claims.
const JUNK_HOSTS = new Set([
  "pinterest.com",
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "linkedin.com",
  "youtube.com",
  "x.com",
  "twitter.com",
]);

interface TavilyResult {
  title?: string;
  url?: string;
  content?: string;
}

interface TavilyResponse {
  results?: TavilyResult[];
}

export function searchEnabled(): boolean {
  return Boolean(process.env.TAVILY_API_KEY);
}

// Heuristic only: regex classification will mislabel edge cases, so the label
// is presented as a hint in the UI, never as a claim.
function classifySource(url: string, text: string): EvidenceItem["sourceType"] {
  const haystack = `${url} ${text}`.toLowerCase();
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    // URL validation happens before classification.
  }
  if (/reddit|quora|forum|hacker\s?news|discussions?/.test(host)) return "forum";
  if (/pricing|price|[$€£]\s?\d|per (month|user|seat)|\/mo|subscription cost/.test(haystack))
    return "pricing";
  if (
    /\.(edu|gov)$/.test(host) ||
    /university|government|official guidance|student services|international office/.test(haystack)
  )
    return "substitute";
  if (/chatgpt|openai|gemini|claude|copilot|perplexity|free alternative|built-in/.test(haystack))
    return "substitute";
  return "competitor";
}

function tidy(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

export async function searchEvidence(
  idea: string,
  targetUser: string,
  requestSignal?: AbortSignal,
): Promise<EvidenceItem[] | undefined> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return undefined;

  const query = tidy(
    `${idea} existing products competitors alternatives${targetUser ? ` for ${targetUser}` : ""}`,
    380,
  );

  const response = await fetch(TAVILY_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      max_results: MAX_RESULTS,
      include_answer: false,
      include_raw_content: false,
    }),
    cache: "no-store",
    signal: requestSignal
      ? AbortSignal.any([requestSignal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)])
      : AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });

  if (!response.ok) throw new Error(`TAVILY_HTTP_${response.status}`);

  const payload = (await response.json()) as TavilyResponse;
  const evidence: EvidenceItem[] = [];
  const seenHosts = new Set<string>();

  for (const result of payload.results ?? []) {
    if (evidence.length >= MAX_RESULTS) break;
    const url = result.url?.trim();
    const title = result.title ? tidy(result.title, INPUT_LIMITS.evidenceTitle) : "";
    const claim = result.content ? tidy(result.content, INPUT_LIMITS.evidenceClaim) : "";
    if (
      !url ||
      !title ||
      !claim ||
      title.length < MIN_TITLE_LENGTH ||
      claim.length < MIN_CLAIM_LENGTH ||
      !isSafeHttpUrl(url)
    )
      continue;

    // Skip duplicate hosts so four results from one site do not crowd out variety.
    let host: string;
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    if (seenHosts.has(host)) continue;
    if (JUNK_HOSTS.has(host) || [...JUNK_HOSTS].some((junk) => host.endsWith(`.${junk}`)))
      continue;
    seenHosts.add(host);

    evidence.push({ title, url, claim, sourceType: classifySource(url, claim) });
  }

  return evidence.length >= 2 ? evidence : undefined;
}
