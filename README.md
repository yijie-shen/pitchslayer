# PitchSlayer

Get grilled by AI investors—before the real ones do.

[Try the live demo](https://pitchslayer.vercel.app) · [Review the evidence-gated method](https://pitchslayer.vercel.app/methodology) · [Give feedback](https://github.com/yijie-shen/pitchslayer/issues/new?template=feedback.yml) · [Report a bug](https://github.com/yijie-shen/pitchslayer/issues/new?template=bug.yml)

![PitchSlayer evidence-gated review and defense rehearsal](public/og.png)

PitchSlayer is a bilingual startup-pitch rehearsal room built as a Berkeley Haas UGBA 117 Digital Transformation capstone project. Submit a non-confidential idea plus a structured evidence packet, receive a contestable BUILD / TEST / PIVOT / KILL decision, then defend the weakest claims across six adversarial rounds. It is not an official Berkeley rubric or endorsed evaluation tool.

## How the evidence gate works

The venture decision is a **source-linked, evidence-gated assessment**, not a company valuation, investment recommendation, fact certification, or probability of success. PitchSlayer no longer uses the arbitrary `25/25/20/20/10` weighted average.

Five domains must stand on their own:

| Domain | What it asks |
| --- | --- |
| Customer problem & market | Is there first-hand evidence that a named segment repeatedly experiences a material problem? |
| Value & observed behavior | Does the proposed value change what target users actually do or achieve? |
| Feasibility & execution | Which technical, operational, legal, distribution, team, and resource risks have been tested? |
| Business-model viability | What evidence supports the payer, channel, pricing, cost, revenue, or unit economics? |
| Competitive advantage & risk | Why switch from named alternatives, and what is difficult to copy? |

Each domain receives an evidence level, not a quality score: `E0 claim`, `E1 secondary`, `E2 first-hand qualitative`, `E3 observed behavior`, or `E4 payment/repeated behavior`. Founder evidence is marked `F1` and remains self-declared; web snippets are `W1–W8` and capped at E1. The server—not the model—caps levels and applies non-compensatory stage gates.

- **BUILD**: the evidence direction is explicitly supportive and every gate for the selected Explore/Validate/Commit stage passes. This only authorizes the next bounded experiment.
- **TEST**: the default when evidence is missing or incomplete.
- **PIVOT**: a failed gate itself cites E3+ observed counter-evidence that contradicts the current hypothesis.
- **KILL**: a failed customer, value, or feasibility gate itself cites E4 economic/repeated-behavior counter-evidence. It means stop the current hypothesis, not “the company will die.”

The domain choices are adapted from [IDEO's desirability/feasibility/viability lenses](https://designthinking.ideo.com/introduction), the current [NSF I-Corps customer-discovery framework](https://www.nsf.gov/funding/opportunities/nsf-national-innovation-corps-teams-nsf-national-i-corps-tm/nsf25-549/solicitation), [NSF Seed Fund review criteria](https://seedfund.nsf.gov/solicitation-merit-review/), and [Strategyzer's evidence-strength guidance](https://www.strategyzer.com/library/how-strong-is-your-innovation-evidence). These sources inform the framework; they do not endorse PitchSlayer. The exact stage gates are a published, versioned PitchSlayer policy—not thresholds supplied by those organizations. Read the full [methodology and limitations](https://pitchslayer.vercel.app/methodology).

## What it does

1. **Evidence-gated decision** — reports E0–E4 by domain, the exact stage requirements, source IDs, gaps, robustness, and a precommitted next experiment.
2. **Combat mode** — a VC, Customer, and PM panel grades six defenses using evidence-focused anchors. The defense score starts at neutral 50 and cannot change the venture decision.
3. **Survival report** — shows the separate defense-performance path, weakest answers, next actions, and downloadable PDF/share card.
4. **Explicit provenance** — labels live AI, live/sample search, deterministic demo fallback, and degraded responses.

## Current AI model

DeepSeek live mode defaults to `deepseek-v4-flash`. DeepSeek's [official change log](https://api-docs.deepseek.com/updates/) identifies the July 31, 2026 `DeepSeek-V4-Flash-0731` update as the latest API release and keeps `deepseek-v4-flash` as its model ID; the same notice says the Pro API was not upgraded in that release. This project follows that latest published update. Thinking is explicitly disabled to keep the structured JSON path within the product's response-time budget, and deployments can override the model through `DEEPSEEK_MODEL`.

The Hall is a **Legacy weighted-v2 archive**. Its frozen July 2026 cases preserve the retired weighted scorecard, three-way verdicts, and `deepseek-v4-pro` model metadata as historical provenance. They do not use the current evidence-gated rubric or its TEST default.

## Run locally

Requirements: Node.js 22 and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3131`. The app works out of the box in deterministic demo mode.

To enable DeepSeek live mode:

```bash
cp .env.example .env.local
```

Then set:

```dotenv
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=your_key
DEEPSEEK_MODEL=deepseek-v4-flash
SESSION_SIGNING_SECRET=at_least_32_random_characters
```

Generate the signing secret with `openssl rand -hex 32`. Never commit `.env.local` or expose secrets through `NEXT_PUBLIC_` variables.

Optional integrations:

- `TAVILY_API_KEY` — live web-search evidence; without it, the UI labels the cached sample set.
- `EVENTS_WEBHOOK_URL` — persist privacy-minimized product events to a webhook.
- `NEXT_PUBLIC_FEEDBACK_URL` — override the default GitHub feedback form.
- `AI_PROVIDER=anthropic` plus `ANTHROPIC_API_KEY` — use the supported Anthropic adapter.

## Reliability and data boundaries

- AI or validation failures fall back to a clearly labeled deterministic demo panel so a classroom demonstration can finish.
- The deterministic fallback never upgrades keywords, text length, or founder assertions into customer validation. It stays at E0/E1 and therefore defaults to TEST.
- Live pitch text and answers are sent to the configured AI provider. Tavily receives derived search queries when live search is enabled. Do not submit confidential information.
- Product telemetry records anonymous session/event IDs, defense scores, rounds, provider/model, and response state—never the idea or answer text.
- Vercel Web Analytics supplies aggregate visit and referrer measurement. GitHub feedback is public; remove sensitive material before posting.
- The current in-memory rate limiter is a best-effort per-instance shield. A high-traffic launch still needs a shared quota or provider budget cap.
- Browser-created PDF reports and share cards stay client-side and are not uploaded by PitchSlayer.

## Verify a change

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

GitHub Actions runs typecheck, lint, unit tests, and a production build for pushes and pull requests.

## Feedback loop

GitHub stars, votes, and page views measure exposure—not validated demand. The first public-feedback target is 10 completed rehearsals, 5 specific written reports, and 3 follow-up/retest volunteers. See the ready-to-adapt [launch kit](docs/launch-kit.md) and [contribution guide](CONTRIBUTING.md).

Please challenge a result with checkable counter-evidence: name the domain, identify the missing or misclassified evidence, and explain which evidence level or gate result should change. That is more useful than a generic rating.

## Security and license

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

No open-source license has been selected. The source is public for review and feedback, but no permission to reuse, redistribute, or create derivative works is granted by default.

## Course-project evidence boundary

The Hall of Verdicts is explicitly labeled as a **Legacy weighted-v2 archive**. It contains hand-selected historical scenarios with manually written context and frozen outputs from the retired `25/25/20/20/10` scorecard. Company names are omitted from prompts, but recognizable clues, hindsight, and selection bias remain. The archive is not the current evidence-gated rubric, a blind benchmark, an accuracy study, or proof that PitchSlayer predicts business outcomes.
