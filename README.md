<!-- Draft for the public repo root README (kaydash/firebase_public). Replace {{PLACEHOLDERS}} before publishing; {{PACK_CLAIM}} variants are in docs/submission/devpost-story.md (Variants). Paths and symbols checked against web/src on 2026-11-30. -->

# RealWord

**Catches the real-word and phonetic spelling errors that spellcheckers miss, for adults with dyslexia writing work email.**

RealWord checks each sentence with Gemini Nano on your device as you pause, and uses Gemini in the cloud to learn your personal error patterns from the word pairs you accepted. A sentence leaves the device only with your consent: after you agree to cloud checks (needed on browsers without on-device AI), or when you click "Check in cloud" for a sentence the on-device model could not check. A live counter counts every sentence that leaves.

- Live demo (no login): https://buildhybridai-2026-app.web.app/?demo=1
- Source code: https://github.com/kaydash/firebase_public (Apache-2.0)
- Demo video: {{YOUTUBE_URL}}
- Devpost: {{DEVPOST_URL}}
- Built for #BuildHybridAI 2026 with **Firebase AI Logic** hybrid inference (Web, Chrome).

## Why

- "Mr Patel needs his medication at ate, not nine." A spellchecker sees no error, because "ate" is a real word. In a care handover, that word is the difference between eight and nine o'clock.
- Spellcheckers flag words that are not in the dictionary. "I will send the form form the ward when it is quite." has two errors and zero red lines.
- Nearly 20% of dyslexic spelling errors are real-word errors, and current spellcheckers do not detect them ([Rello et al., ASSETS 2015](https://assets15.sigaccess.org/acceptedPapers/53.html)).
- The British Dyslexia Association estimates that 10-15% of the population have dyslexia and/or other specific learning differences ([BDA, advice for employers](https://www.bdadyslexia.org.uk/advice/employers)).
- Work drafts are private (names, health and HR details), and checks happen many times a minute. A cloud-only checker would send every pause to a per-project quota shared by all users. That is why the frequent work runs on-device.

## How it works

| Job | Where it runs | Firebase AI Logic mode | Output |
|---|---|---|---|
| Check one sentence (on pause or sentence end), no cloud consent | On-device, Gemini Nano in Chrome | `InferenceMode.ONLY_ON_DEVICE` | JSON via `promptOptions.responseConstraint`: `{errors:[{wrong, suggestion, why}]}`. On failure: "Couldn't check on device ... Nothing was sent." + "Check in cloud" button |
| Check one sentence, after cloud consent | On-device first, cloud fallback | `InferenceMode.PREFER_ON_DEVICE` | same JSON; falls back to the cloud automatically |
| Weekly review (Pattern Coach) | Cloud, Gemini | `InferenceMode.ONLY_IN_CLOUD` | JSON via `responseSchema`: patterns + personal pack (<= 600 tokens) |
| Check a paragraph when Nano is unavailable (after consent), a sentence the user sent with "Check in cloud", or a failed on-device check after consent | Cloud, Gemini | `InferenceMode.ONLY_IN_CLOUD` | same JSON via `responseSchema`; client token bucket + 429 countdown retry |

- Nano proposes, code verifies: a flag is shown only if `wrong` is in the sentence verbatim and `suggestion` is in the wordlist or the confusable list.
- Only accepted word pairs (`quite -> quiet`) are stored, in `localStorage`. Sentences are never stored or sent to the Pattern Coach.
- "What the cloud sees" shows the exact payload before it is sent. A leak guard blocks any fragment of 3+ words. A live "Sentences sent to cloud" counter counts every sentence that has left the device in any model request.
- The personal pack is injected into the on-device session's `initialPrompts`. {{PACK_CLAIM}}

## Why hybrid

| Job | Where it runs | Why |
|---|---|---|
| Check each sentence as you pause (many times a minute) | On-device: Gemini Nano in Chrome | Private drafts; no network wait per pause; no draw on the project's shared cloud quota |
| Weekly review of accepted word pairs | Cloud: Gemini (`ONLY_IN_CLOUD`) | Rare and heavier; receives word pairs only, never sentences |
| Personal pack | Made in the cloud, used on the device | The cloud teaches; the device does the frequent work |
| Checks on a browser without on-device AI | Cloud, only after consent | Usable on any desktop Chrome; rate-limited on the client |

Why not cloud for everything? On our test set the cloud model caught 20 of 20 seeded errors with no false flags, but 7 of 29 calls took over 5 s (max 10.5 s), and even paced at 12 requests a minute the run hit one 429 from the project's shared quota (`docs/evidence/2026-11-30-eval-cloud.json`).
- Every result carries a badge (`on-device` / `cloud`) and latency, read from `response.inferenceSource`.

```mermaid
flowchart LR
  subgraph Browser["Chrome (user's device)"]
    T[Textarea: sentence ends or 600 ms pause] --> F[Code pre-filter<br/>confusables + wordlist]
    F --> H{Firebase AI Logic<br/>hybrid model}
    H -- "PREFER_ON_DEVICE<br/>Nano available" --> N[Gemini Nano<br/>Prompt API<br/>responseConstraint JSON]
    N --> V[Code verify<br/>span in sentence,<br/>suggestion in wordlist]
    V --> U[Underline + 1 suggestion<br/>+ reason + read aloud]
    U -- Accept --> P[(localStorage<br/>word pairs only)]
    P --> W[What the cloud sees<br/>+ leak guard]
    K[(Personal pack)] -- initialPrompts --> N
  end
  subgraph Firebase["Firebase / Google Cloud"]
    AC[App Check<br/>reCAPTCHA Enterprise]
    RC[Remote Config<br/>cloud_model, fallback_rpm,<br/>coach_enabled, pack_max_tokens]
    G[Gemini cloud model<br/>via Firebase AI Logic]
  end
  W -- "ONLY_IN_CLOUD<br/>word pairs only" --> AC --> G
  G -- "responseSchema JSON<br/>patterns + pack" --> K
  H -- "only with consent:<br/>agreed (no Nano or on-device failure)<br/>or 'Check in cloud' click;<br/>token bucket" --> AC
  RC -.-> H
```

## Where Firebase AI Logic is imported and called

| File | What | Symbols |
|---|---|---|
| `web/src/firebase.ts` | App, App Check, AI Logic instance | `initializeApp`, `initializeAppCheck`, `ReCaptchaEnterpriseProvider`, `getAI(firebaseApp, { backend: new GoogleAIBackend() })` |
| `web/src/firebase.ts` | Remote Config | `loadRemoteConfig()` (`fetchAndActivate`, in-code defaults on failure), `appConfig()` |
| `web/src/ai/checker.ts` | Sentence check without cloud consent | `model('device', packRules)`: `InferenceMode.ONLY_ON_DEVICE`; `checkUnit()` with `allowCloud: false` throws `DeviceCheckError` on failure |
| `web/src/ai/checker.ts` | Sentence check after consent, on-device first | `model('hybrid', packRules)`: `getGenerativeModel` with `InferenceMode.PREFER_ON_DEVICE`, `onDeviceParams.createOptions.initialPrompts` (`systemPrompt(packRules)`), `onDeviceParams.promptOptions.responseConstraint` (`DEVICE_SCHEMA`); `checkUnit()` calls `generateContent()` and reads `response.inferenceSource` |
| `web/src/ai/checker.ts` | Cloud check (no Nano after consent, or on-device timeout/failure) | `model('cloud', packRules)`: `InferenceMode.ONLY_IN_CLOUD`, `generationConfig.responseSchema` (`CLOUD_SCHEMA`); `cloudCall()` with token-bucket gate and 429 retries |
| `web/src/ai/checker.ts`, `web/src/App.tsx` | On-device model download from a user click | `deviceModelForDownload()`; `enableDevice()` calls `initializeDeviceModel()` with progress |
| `web/src/ai/coach.ts` | Pattern Coach (weekly review), cloud only | `coachModel()`: `InferenceMode.ONLY_IN_CLOUD`, `responseSchema` (`COACH_SCHEMA`); `runCoach()`, guarded by `leakGuard()`; payload from `buildPayload()`; `fitPack()` |
| `web/src/ai/nanoStatus.ts` | On-device availability (8 s timeout) | `nanoAvailability()` |
| `web/src/lib/check.ts` | Code stages around the model | `prefilter()`, `markText()`, `verify()` |
| `web/src/lib/rate.ts` | Client rate limit and timeouts | `TokenBucket`, `is429()`, `withTimeout()` |
| `web/src/lib/counterfactual.ts` | Cloud-only replay | `simulate(events, 15)` |

`web/src/ai/hybrid.ts` (`runHybrid()`) is a dev-only smoke-test helper loaded by `web/src/main.tsx` when `import.meta.env.DEV` is true; production checks go through `web/src/ai/checker.ts`.

Search the code: `grep -rn "firebase/ai" web/src`

## Run locally

Requirements: Node 20.19+ or 22.12+ (Vite 8), a Firebase project on the Spark plan with Firebase AI Logic (Gemini Developer API) enabled, and a web app registered.

```bash
git clone https://github.com/kaydash/firebase_public.git
cd firebase_public/web
npm ci
cp .env.example .env.local   # fill in your Firebase web config (see below)
npm run dev                  # http://localhost:5173/?demo=1
```

`.env.local` keys (see `web/.env.example`):

| Key | Value |
|---|---|
| `VITE_FB_API_KEY` ... `VITE_FB_APP_ID` | Firebase web app config (public identifiers, not secrets) |
| `VITE_RECAPTCHA_SITE_KEY` (or `VITE_RECAPTCHA_ENTERPRISE_KEY`) | reCAPTCHA site key registered in App Check |
| `VITE_APPCHECK_PROVIDER` | `enterprise` (default, `ReCaptchaEnterpriseProvider`) or `v3` (`ReCaptchaV3Provider`) |
| `VITE_APPCHECK_DEBUG_TOKEN` | Optional, local development only. Register the token in the Firebase console (App Check > Manage debug tokens). Never commit it. |
| `VITE_CLOUD_MODEL` | Optional. Used only until Remote Config loads; after that `cloud_model` from Remote Config (or its in-code default) is used |

To see the on-device path: desktop Chrome 148 or later on hardware that supports Gemini Nano. If RealWord does not detect on-device AI, open `chrome://flags`, enable `#prompt-api-for-gemini-nano-multimodal-input` and `#gemma4-for-built-in-ai`, restart Chrome, then click "Enable on-device AI (one-time download)".

## Build and deploy

```bash
cd web && npm run build          # tsc -b && vite build -> web/dist
cd .. && firebase deploy --only hosting,remoteconfig --project <your-project-id>
```

- Hosting serves `web/dist` (`firebase.json`).
- Remote Config defaults are in `remoteconfig.template.json`.

## App Check

All cloud calls from the hosted app go through App Check with the reCAPTCHA Enterprise provider (`initializeAppCheck()` in `web/src/firebase.ts`; `VITE_APPCHECK_PROVIDER=v3` switches to reCAPTCHA v3). Enable App Check enforcement for Firebase AI Logic in the console after the site key is registered. Debug tokens are only for local development and are not included in this repository.

## Remote Config parameters

| Parameter | Type | Default | Purpose |
|---|---|---|---|
| `cloud_model` | string | `gemini-3.5-flash-lite` | Cloud model name for the Pattern Coach and the fallback check |
| `fallback_rpm` | number | `12` | Max cloud requests per minute per client (`TokenBucket`); accepted range 1-60 |
| `coach_enabled` | boolean | `true` | Kill switch for the Pattern Coach (weekly review panel) |
| `pack_max_tokens` | number | `600` | Token budget for the personal pack rules (`fitPack()`); the pack shares Nano's context window. Accepted range 50-4000 |

## Evaluation

| Setup | Seeded errors flagged (of 20) | Correct fix (of 20) | False flags on 10 clean sentences | Median latency |
|---|---|---|---|---|
| Spellcheck proxy (flags words outside the wordlist, no suggestions) | 8 (real-word 0/12, phonetic 8/8) | 0 | 0 | n/a (no model) |
| Gemini Nano, no pack | {{EVAL_NANO}} | {{EVAL_NANO_FIX}} | {{EVAL_NANO_FP}} | {{ON_DEVICE_MEDIAN_MS}} ms |
| Gemini Nano + demo pack | {{EVAL_NANO_PACK}} | {{EVAL_NANO_PACK_FIX}} | {{EVAL_NANO_PACK_FP}} | {{ON_DEVICE_PACK_MEDIAN_MS}} ms |
| Cloud, `gemini-3.5-flash-lite` (`ONLY_IN_CLOUD`, no pack) | 20 (real-word 12/12, phonetic 8/8) | 20 | 0 | 1,688 ms (29 calls, one 429 retry) |

30 sentences we wrote in Maya's domain: 20 with one seeded error (12 real-word, 8 phonetic), 10 clean. Battery and runner: `web/src/evalBattery.ts`, `web/src/eval.ts` (`/eval` page). Raw results: `docs/evidence/2026-11-30-eval-cloud.json` (cloud and proxy rows: Chrome 156 on Linux, no Gemini Nano, 2026-11-30). On-device rows: {{EVAL_DEVICE}}, Chrome {{EVAL_CHROME_VERSION}}, on-device model {{NANO_COMPONENT}}, {{EVAL_DATE}}; delete both rows if not measured.

## Known limitations

- English only. On-device checks need desktop Chrome with Gemini Nano; other browsers use the cloud path after consent.
- Nano and the personal pack do not catch every error; see the evaluation table.
- The test set is small and self-made: 30 sentences written by the team, and the seeded errors overlap our confusable list and the demo pack. It is not a benchmark, and there has been no user study yet.
- Code verification can hide a correct suggestion for words outside the wordlist (names, rare terms).
- In cloud mode, paragraph text is sent to Gemini only after the user agrees. After that agreement, a failed, slow or SDK-routed on-device check also falls back to the cloud automatically; without it, the user decides per sentence with "Check in cloud".
- On-device timeouts stop waiting but cannot cancel Nano's inference: the SDK's on-device path does not pass the request's `AbortSignal` to the Prompt API.
- History and the personal pack live in one browser profile's `localStorage`.
- The "Cloud-only?" panel replays the session's check times against an assumed cap of 15 requests per minute. It is a simulation, not a load test, and 15 is not an official free-tier figure: Gemini API limits are per project and shown in AI Studio (https://ai.google.dev/gemini-api/docs/rate-limits).
- RealWord is a writing aid, not a diagnostic or medical tool.

## Project layout

```
web/                    React 19 + TypeScript + Vite app
  src/firebase.ts       Firebase app, App Check, Remote Config, AI Logic instance
  src/ai/checker.ts     sentence check (on-device first, cloud path)
  src/ai/coach.ts       Pattern Coach, leak guard, personal pack
  src/ai/nanoStatus.ts  on-device availability
  src/lib/              pre-filter + verify, rate limit, counterfactual, storage, wordlist
  src/components/       editor, badges, side panels
  src/autoplay.ts       scripted demo (?demo=1, "Autoplay demo")
  src/demo.ts           demo seed data
  public/wordlist.txt   SCOWL-derived wordlist
firebase.json        Hosting + Remote Config deploy config
remoteconfig.template.json
```

## Acknowledgements

- English wordlist: derived from SCOWL (Spell Checker Oriented Word Lists) release 2020.12.07, size levels 10-50, http://wordlist.aspell.net/ , copyright Kevin Atkinson; permissive license in `web/public/wordlist-LICENSE.txt`
- Research: Rello et al., ASSETS 2015; Goodman et al., LaMPost, ASSETS 2022 (Google Research).

## License

Apache License 2.0. See [LICENSE](LICENSE).
