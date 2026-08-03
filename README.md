# PitchSlayer

Get grilled by AI investors—before the real ones do.

[Try the live demo](https://pitchslayer.vercel.app) · [Challenge the scoring method](https://pitchslayer.vercel.app/methodology) · [Give feedback](https://github.com/yijie-shen/pitchslayer/issues/new?template=feedback.yml) · [Report a bug](https://github.com/yijie-shen/pitchslayer/issues/new?template=bug.yml)

![PitchSlayer verdict and defense experience](public/og.png)

PitchSlayer is a bilingual startup-pitch rehearsal room built for the Berkeley Haas UGBA 117 Digital Transformation capstone. Submit a non-confidential idea, receive a contestable BUILD / PIVOT / KILL verdict, then defend the weakest claims across six adversarial rounds.

## Why this score?

The score is a **published rehearsal heuristic**, not a company valuation, investment advice, fact certification, or probability of success.

The initial score uses five dimensions:

| Dimension | Weight | What it asks |
| --- | ---: | --- |
| Pain | 25% | Is the named user's problem severe, frequent, and urgent? |
| Differentiation | 25% | Is there a concrete advantage over named alternatives? |
| Feasibility | 20% | Can a small team build and test the promised scope? |
| Substitution resistance | 20% | Why would users leave a free or incumbent substitute? |
| Demo potential | 10% | Can the core claim be shown in a visible test loop? |

Evidence anchors are `0–3` unsupported, `4–6` plausible but assumption-led, `7–8` specific and checkable, and `9–10` repeatedly validated. The weighted overall score maps to `BUILD ≥ 7.5`, `PIVOT ≥ 4.5`, otherwise `KILL`. The server derives the verdict from the returned scorecard, and the UI exposes one rationale per dimension.

These weights, cutoffs, score clamps, and round weights are product-design assumptions. They have **not** been calibrated against expert labels or real startup outcomes. Read the full [methodology and limitations](https://pitchslayer.vercel.app/methodology).

## What it does

1. **Instant verdict** — scores the idea, explains each dimension, and shows the evidence source or missing assumption.
2. **Combat mode** — a VC, Customer, and PM panel grades six defenses using evidence-focused anchors.
3. **Survival report** — shows the score path, weakest answers, next actions, and downloadable PDF/share card.
4. **Explicit provenance** — labels live AI, live/sample search, deterministic demo fallback, and degraded responses.

## Current AI model

DeepSeek live mode defaults to the stable API model ID `deepseek-v4-flash`. DeepSeek's official changelog identifies it as **V4-Flash-0731**, released 2026-07-31; the Pro model had not received that same update at the time of this repository update. Thinking is explicitly disabled for lower-latency structured JSON responses.

The frozen Hall of Verdicts dataset keeps the model metadata from when each example was generated; an older `deepseek-v4-pro` label there is historical provenance, not the current live default.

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
- The deterministic panel uses simple text length, keyword, number, and evidence cues. It is for repeatable demos—not market judgment.
- Live pitch text and answers are sent to the configured AI provider. Tavily receives derived search queries when live search is enabled. Do not submit confidential information.
- Product telemetry records anonymous session/event IDs, scores, rounds, provider/model, and response state—never the idea or answer text.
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

Please challenge a result with checkable counter-evidence: name the dimension, identify what was missed, and explain what score would be fairer. That is more useful than a generic rating.

## Security and license

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

No open-source license has been selected. The source is public for review and feedback, but no permission to reuse, redistribute, or create derivative works is granted by default.

## Course-project evidence boundary

The Hall of Verdicts contains hand-selected historical scenarios with manually written context. Company names are omitted from prompts, but recognizable clues, hindsight, and selection bias remain. It is an illustrative product demonstration—not a blind benchmark, accuracy study, or proof that PitchSlayer predicts business outcomes.
