export type InterrogationStyle = "hardline" | "socratic";

// A/B assignment is bound to the server-generated run id. This keeps one
// defense run in one arm without trusting a client-generated browser id.
export function styleForRun(runId: string): InterrogationStyle {
  let hash = 0;
  for (let index = 0; index < runId.length; index += 1) {
    hash = (hash * 31 + runId.charCodeAt(index)) | 0;
  }
  return (hash & 1) === 0 ? "socratic" : "hardline";
}
