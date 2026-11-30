<!-- Draft for the public repo root README (kaydash/firebase_public). Replace {{PLACEHOLDERS}} before publishing. Paths and symbols checked against web/src on 2026-11-30. -->

# RealWord

**Catches the real-word and phonetic spelling errors that spellcheckers miss, for adults with dyslexia writing work email.**

RealWord checks each sentence on-device with Gemini Nano as you pause, and uses Gemini in the cloud only to learn your personal error patterns from the word pairs you accepted. Your sentences stay on your device.

- Live demo (no login): https://buildhybridai-2026-app.web.app/?demo=1
- Source code: https://github.com/kaydash/firebase_public (Apache-2.0)
- Demo video: {{YOUTUBE_URL}}
- Devpost: {{DEVPOST_URL}}
- Built for #BuildHybridAI 2026 with **Firebase AI Logic** hybrid inference (Web, Chrome).

## Why

- Spellcheckers flag words that are not in the dictionary. "I will send the form form the ward when it is quite." has two errors and zero red lines.
- Nearly 20% of dyslexic spelling errors are real-word errors, and current spellcheckers do not detect them ([Rello et al., ASSETS 2015](https://assets15.sigaccess.org/acceptedPapers/53.html)).
- Work drafts are private (names, health and HR details), and checks happen many times a minute. A cloud-only checker would send every pause to a per-project quota shared by all users. That is why the frequent work runs on-device.

## How it works

| Job | Where it runs | Firebase AI Logic mode | Output |
|---|---|---|---|
| Check one sentence (on pause or sentence end) | On-device, Gemini Nano in Chrome | `InferenceMode.PREFER_ON_DEVICE` | JSON via `promptOptions.responseConstraint`: `{errors:[{wrong, suggestion, why}]}` |
| Weekly review (Pattern Coach) | Cloud, Gemini | `InferenceMode.ONLY_IN_CLOUD` | JSON via `responseSchema`: patterns + personal pack (<= 600 tokens) |
| Check a paragraph when Nano is unavailable (after consent), or a sentence whose on-device call failed or timed out | Cloud, Gemini | `InferenceMode.ONLY_IN_CLOUD` | same JSON via `responseSchema`; client token bucket + 429 countdown retry |

- Nano proposes, code verifies: a flag is shown only if `wrong` is in the sentence verbatim and `suggestion` is in the wordlist or the confusable list.
- Only accepted word pairs (`quite -> quiet`) are stored, in `localStorage`. Sentences are never stored or sent to the Pattern Coach.
- "What the cloud sees" shows the exact payload before it is sent. A leak guard blocks any fragment of 3+ words. A live counter shows "Sentences sent to cloud: 0".
- The personal pack is injected into the on-device session's `initialPrompts`, so the same Nano gets better for you.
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
  H -- "Nano unavailable<br/>(after consent, per paragraph,<br/>token bucket)" --> AC
  RC -.-> H
```

## Where Firebase AI Logic is imported and called

| File | What | Symbols |
|---|---|---|
| `web/src/firebase.ts` | App, App Check, AI Logic instance | `initializeApp`, `initializeAppCheck`, `ReCaptchaEnterpriseProvider`, `getAI(firebaseApp, { backend: new GoogleAIBackend() })` |
| `web/src/firebase.ts` | Remote Config | `loadRemoteConfig()` (`fetchAndActivate`, in-code defaults on failure), `appConfig()` |
| `web/src/ai/checker.ts` | Sentence check, on-device first | `model('hybrid', packRules)`: `getGenerativeModel` with `InferenceMode.PREFER_ON_DEVICE`, `onDeviceParams.createOptions.initialPrompts` (`systemPrompt(packRules)`), `onDeviceParams.promptOptions.responseConstraint` (`DEVICE_SCHEMA`); `checkUnit()` calls `generateContent()` and reads `response.inferenceSource` |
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

To test the on-device path locally, use desktop Chrome 148+ on hardware that supports Gemini Nano. Open the app; if the status says "downloadable", click "Enable on-device AI (one-time download)".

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

| Setup | Errors caught ({{EVAL_N}} sentences) | Median latency |
|---|---|---|
| Browser spellcheck (`spellcheck=true`) | {{EVAL_SPELLCHECK}} | n/a |
| Gemini Nano, no pack | {{EVAL_NANO}} | {{ON_DEVICE_MEDIAN_MS}} ms |
| Gemini Nano + personal pack | {{EVAL_NANO_PACK}} | {{ON_DEVICE_PACK_MEDIAN_MS}} ms |
| Cloud Gemini (`gemini-3.5-flash-lite`) | {{EVAL_CLOUD}} | {{CLOUD_MEDIAN_MS}} ms |

Device: {{EVAL_DEVICE}}, Chrome {{EVAL_CHROME_VERSION}}, {{EVAL_DATE}}. Eval sentences and script: `{{EVAL_PATH}}`.

## Known limitations

- English only. On-device checks need desktop Chrome with Gemini Nano; other browsers use the cloud path after consent.
- Nano and the personal pack do not catch every error; see the evaluation table.
- Code verification can hide a correct suggestion for words outside the wordlist (names, rare terms).
- In cloud fallback mode, paragraph text is sent to Gemini only after the user agrees.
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
