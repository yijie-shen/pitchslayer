// One-off generator for illustrative Hall of Verdicts showcase data.
// Run: node --env-file=.env.local scripts/gen-hall.mjs > lib/hall-data.json
// Feeds hand-selected, anonymized historical scenarios with manually prepared
// context through DeepSeek, then freezes the responses so the page is stable.
// This is not a blind benchmark, accuracy study, or prediction evaluation.

const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";
const BASE = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
const KEY = process.env.DEEPSEEK_API_KEY;
if (!KEY) {
  console.error("DEEPSEEK_API_KEY missing. Run with: node --env-file=.env.local scripts/gen-hall.mjs");
  process.exit(1);
}

const CASES = [
  {
    id: "grocery",
    reveal: "Webvan (1999–2001)",
    outcome: "Webvan Group filed for Chapter 11 protection on July 13, 2001.",
    source: {
      label: "Webvan Group's own Form 8-K, Item 3: Bankruptcy",
      url: "https://www.sec.gov/Archives/edgar/data/1092657/000102140801504054/0001021408-01-504054-index.htm",
      asOf: "2001-07-13",
    },
    idea:
      "Build a nationwide same-day online grocery service by constructing our own automated warehouses and a fleet of delivery trucks across many cities up front, before proving demand in a single market.",
    targetUser: "Urban households, most on dial-up internet",
    evidence: [
      { sourceType: "pricing", title: "Grocery gross margins", url: "https://example.com", claim: "Supermarket net margins run ~1-3%; there is little room to absorb delivery cost." },
      { sourceType: "competitor", title: "Incumbent chains", url: "https://example.com", claim: "Established supermarkets already own local density and supplier terms." },
      { sourceType: "forum", title: "Online adoption", url: "https://example.com", claim: "Most households are on dial-up; e-commerce is nascent and order frequency is unproven." },
    ],
  },
  {
    id: "rental",
    reveal: "Blockbuster (~2000)",
    outcome: "Blockbuster filed for Chapter 11 on September 23, 2010, reporting nearly $1B in debt before its proposed recapitalization.",
    source: {
      label: "Blockbuster Chapter 11 announcement filed with the SEC",
      url: "https://www.sec.gov/Archives/edgar/data/1085734/000119312510215765/dex991.htm",
      asOf: "2010-09-23",
    },
    idea:
      "Keep defending our national chain of physical media-rental stores, where a large share of profit comes from late fees, rather than launch our own no-late-fee mail or online subscription.",
    targetUser: "Households renting movies for the evening",
    evidence: [
      { sourceType: "pricing", title: "Profit mix", url: "https://example.com", claim: "A significant share of store profit comes from late fees customers resent." },
      { sourceType: "substitute", title: "Mail subscription upstart", url: "https://example.com", claim: "A flat-fee, no-late-fee mail service removes the two things customers hate most." },
      { sourceType: "forum", title: "Customer sentiment", url: "https://example.com", claim: "Renters increasingly complain about late fees and trips to the store." },
    ],
  },
  {
    id: "film",
    reveal: "Kodak (1975 onward)",
    outcome: "Kodak and its U.S. subsidiaries filed for Chapter 11 on January 19, 2012; Kodak said digital businesses generated about 75% of 2011 revenue.",
    source: {
      label: "Kodak's own Form 8-K press release announcing Chapter 11",
      url: "https://www.sec.gov/Archives/edgar/data/31235/000119312512016443/d285282dex991.htm",
      asOf: "2012-01-19",
    },
    idea:
      "We are the dominant film-photography company and we invented an early digital image sensor. Shelve it to protect our high-margin film business, rather than lead the shift to digital capture.",
    targetUser: "Everyday consumers who take photographs",
    evidence: [
      { sourceType: "substitute", title: "Digital capture trajectory", url: "https://example.com", claim: "Digital sensors improve on a predictable cost/quality curve and remove film and developing entirely." },
      { sourceType: "competitor", title: "New entrants", url: "https://example.com", claim: "Electronics firms with no film business to protect can adopt digital freely." },
      { sourceType: "pricing", title: "Film margin dependence", url: "https://example.com", claim: "The company's profit depends on recurring film and developing sales that digital eliminates." },
    ],
  },
  {
    id: "streaming",
    reveal: "Netflix (2007)",
    outcome: "Netflix introduced instant watching for PCs in January 2007 and said it planned to broaden the feature to more platforms and partners.",
    source: {
      label: "Netflix 2007 Form 10-K",
      url: "https://www.sec.gov/Archives/edgar/data/1065280/000119312508040378/d10k.htm",
      asOf: "2007-12-31",
    },
    idea:
      "Launch instant internet streaming to our subscribers now, while home bandwidth is rising fast, moving first before incumbents who are structurally unable to abandon their physical stores. Accept that streaming will eventually replace our own DVD mail business.",
    targetUser: "Subscribers who watch movies and shows at home",
    evidence: [
      { sourceType: "substitute", title: "Home bandwidth trend", url: "https://example.com", claim: "Broadband penetration is rising fast, making instant streaming increasingly viable at home." },
      { sourceType: "forum", title: "Customer behavior", url: "https://example.com", claim: "Subscribers already value instant access; the 1-day mail delay is the main friction." },
      { sourceType: "competitor", title: "Incumbent inertia", url: "https://example.com", claim: "Physical-rental incumbents are structurally unwilling to cannibalize their own stores." },
    ],
  },
];

const SCHEMA_EXAMPLE = JSON.stringify({
  verdict: "PIVOT",
  brutal_truth: "A direct, evidence-grounded assessment.",
  scorecard: { pain: 6, differentiation: 4, feasibility: 7, substitution_resistance: 3, demo_potential: 8 },
  recommended_pivot: "A specific next move.",
});

const SYSTEM =
  "You are PitchSlayer, a skeptical venture strategist judging whether a company should pursue a strategic decision. " +
  "Judge on fundamentals using the provided, manually prepared historical context. Be direct; never flatter. Scores are integers 0-10. " +
  "BUILD = the move is sound and should be pursued; PIVOT = the premise is worth it but the approach must change; " +
  "KILL = the move destroys value and should not be pursued. Do not mention that you are an AI or reference any 'evidence set'. " +
  `Return only one valid JSON object matching this example shape: ${SCHEMA_EXAMPLE}`;

async function judge(c) {
  const evidence = c.evidence.map((e) => `- [${e.sourceType}] ${e.title}: ${e.claim}`).join("\n");
  const user =
    `Strategic decision under review: ${c.idea}\nWho it affects: ${c.targetUser}\n\n` +
    `Manually prepared historical context:\n${evidence}\n\nDeliver the verdict as JSON.`;

  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
      max_tokens: 1600,
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
      temperature: 0.1,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const choice = data.choices[0];
  if (choice.finish_reason === "length") throw new Error("truncated");
  return JSON.parse(choice.message.content);
}

async function judgeWithRetry(c, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i += 1) {
    try {
      return await judge(c);
    } catch (err) {
      lastErr = err;
      process.stderr.write(`(retry ${i + 1}) `);
    }
  }
  throw lastErr;
}

const results = [];
for (const c of CASES) {
  process.stderr.write(`judging ${c.id}... `);
  const v = await judgeWithRetry(c);
  process.stderr.write(`${v.verdict}\n`);
  results.push({
    id: c.id,
    reveal: c.reveal,
    outcome: c.outcome,
    source: c.source,
    brief: c.idea,
    targetUser: c.targetUser,
    verdict: v.verdict,
    brutalTruth: v.brutal_truth,
    scorecard: {
      pain: v.scorecard.pain,
      differentiation: v.scorecard.differentiation,
      feasibility: v.scorecard.feasibility,
      substitutionResistance: v.scorecard.substitution_resistance,
      demoPotential: v.scorecard.demo_potential,
    },
    recommendedPivot: v.recommended_pivot ?? "",
  });
}

console.log(
  JSON.stringify(
    { generatedAt: new Date().toISOString().slice(0, 10), model: MODEL, cases: results },
    null,
    2,
  ),
);
