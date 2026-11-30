# 제출 준비 독립 검토 (1차)

마지막 확인: 2026-11-30

## 요약

- 확인된 항목: 21건 (must-fix 8, should-fix 12, nit 1)
- 제외한 항목: 7건 (아래 "제외 항목" 표)
- 예상 작업 합계: 약 388분 (must-fix 260, should-fix 123, nit 5)
- 일정 기준 (KST)
  - 04:00 기능 동결: 앱 코드 수정과 1차 push
  - 05:00: YouTube 링크 입력
  - 06:00: Devpost Submit
  - 07:00: 마감
- 순서 제약: 5번(eval 수정)을 6번(노트북 측정)보다 먼저 함

## 수정 목록 (순위순)

### must-fix

| # | 항목 | 담당 | 수정 내용 | 분 |
|---|---|---|---|---|
| 1 | Devpost 프로젝트 없음. draft 도 없음. Additional info 단계 필수 필드 미확인 | user action | 지금 Create project. 모든 단계를 끝까지 넘겨 필수 필드 확인. Platform=Web (Chrome), New 선택. 본문 붙여 넣고 draft 저장. 06:00 전 Submit, 프로젝트 페이지 `Submitted` 표시 확인. Create project 는 삭제 불가 draft 를 만드므로 사용자가 직접 누름 | 20 |
| 2 | 코드 미push. 로컬 이력과 공개 저장소 이력이 무관함. `--force` 로 밀면 LICENSE 와 About 의 Apache-2.0 표시가 사라짐. 비공개 파일 유출 위험 | repo | `kaydash/firebase_public` 을 새로 clone. 기존 Initial commit 위에 whitelist 만 복사 후 일반 push (force 금지). 넣을 것: `web/` (node_modules, dist, `.env*` 제외, `.env.example` 은 포함), `firebase.json`, `remoteconfig.template.json`, `.firebaserc`, `docs/evidence/`, `docs/submission/README.md` 를 루트 `README.md` 로. 뺄 것: `KB/`, `work/`, `CLAUDE.md`, `.omc/`, `.playwright-mcp/`, `.venv-video/`, `.firebase/`. 로컬 `.gitignore` 에 `.playwright-mcp/`, `.venv-video/`, `.firebase/` 추가. push 후 확인: About 에 Apache-2.0, `git ls-files \| grep -iE '\.env($\|\.)\|token\|secret'` 결과 `.env.example` 만, `grep -rn firebase/ai web/src` 결과 있음. 04:00 전 1차, 06:30 전 최종 push. 선택: 미사용 `web/public/icons.svg` (서드파티 로고 포함, 현재 hosting 에서 200 응답), `react.svg`, `vite.svg`, `hero.png` 삭제는 다른 재배포가 있을 때 함께 | 45 |
| 3 | 데모 영상 없음. clip B(11 s)만 있음. clip A 는 노트북 Nano 필요 | video | 지금 서버에서 백업본 렌더: 타이틀 2 s + hosted Autoplay cloud 경로 약 2:28 + clip B 11 s + 엔드카드 12 s = 약 2:53. Nano 관련 placeholder(`{{EVAL_NANO}}`, `{{EVAL_NANO_PACK}}`, `{{ON_DEVICE_MEDIAN_MS}}`)는 백업본에서 채우거나 해당 줄 삭제. 03:00 까지 clip A 가 없으면 백업본 사용. YouTube 공개 범위는 Public. 영어 `.srt` 업로드. 로그아웃 브라우저에서 재생 확인. 05:00 전 Devpost Video 필드에 입력 | 60 |
| 4 | 개인정보 주장과 코드 불일치. Nano 경로에서 timeout, 오류, SDK 의 cloud 선택 시 동의 없이 문장과 pack 을 cloud 로 보냄 (`checker.ts:168-193`, `App.tsx:466`) | docs | 최소안: 절대 표현 수정. `README.md:7`, `devpost-story.md:11, 71, 106, 113, 117`. 교체 예: README:7 = "RealWord checks each sentence with Gemini Nano on your device as you pause. ... A sentence leaves the device only on the cloud path: after you agree (no on-device AI), or when an on-device check fails or takes over 8 s. A live counter counts every sentence that leaves." story:117 = "the Pattern Coach never sees what you write." Known limitations 에 추가: "On a browser with Gemini Nano, a sentence also goes to the cloud if the on-device call fails or takes over 8 s (15 s for the first call), or if the SDK picks the cloud. The badge shows the reason and the counter counts it." 코드안(동의 상태로 InferenceMode 선택, `allowCloud`)은 동결과 Nano 미검증 때문에 선택 사항 | 15 |
| 5 | eval 의 device 설정 점수에 cloud fallback 결과가 섞임. Nano 수치와 pack 효과가 부풀 수 있음 (`eval.ts:94-118, 162-166`) | app code | device 설정은 cloud fallback 금지: `InferenceMode.ONLY_ON_DEVICE` 모델 또는 no-fallback 옵션. timeout 은 miss 로 셈. summary 에 on_device 전용 median 과 timeout 수 추가. 측정 후 routes 에 `in_cloud` 가 0 인지 확인한 뒤 숫자 인용 | 20 |
| 6 | on-device(Gemini Nano 4) 실행 증거 0건. eval-cloud.json 의 device 2종 모두 skipped | user action | 노트북 Chrome: `chrome://flags` 에서 `#gemma4-for-built-in-ai`, `#prompt-api-for-gemini-nano-multimodal-input` 켜고 재시작. `chrome://on-device-internals` 의 모델 이름 기록. `/probe` 에서 ONLY_ON_DEVICE 실행. 5번 반영 후 `/eval` device 2종 실행, JSON 을 `docs/evidence/` 에 저장. on-device 배지 화면 캡처를 Devpost 갤러리에 추가. 실패하면 7번의 "효과 없음" 문구 사용 | 45 |
| 7 | 미측정 주장이 단정문으로 남음. 렌더 게이트(`make_video.py:47`)는 `{{...}}` 만 거부함 | docs, video | 토큰화: video N13 = `{{N13_LINE}}`, story:58 = `{{NANO_MISS_EXAMPLE}}`, story:70 = `{{PACK_GAIN_LINE}}`. story:39, 117 의 "Nano now catches errors it missed before" 류 문장도 측정값에 맞춰 조건부로. 효과 있음 문안 = "Same sentence, same Nano: with her pack it now catches \"stashun\". The cloud teaches; the device does the work." 효과 없음 문안 = "Same sentence, pack off and pack on. Our test set shows where the pack helps and where it does not." 효과 없으면 기여 주장을 빼고 "개인정보 + 비용 분할" 중심으로. 앱 Compare 에 cloud 모드 안내 1줄: "Cloud already catches these; the pack matters on-device". 제출 직전 `grep -nE '\{\{\|\(verify\|drop this' docs/submission/*.md` 결과 0건 확인 (`verify` 단독 검색은 `verify()` 오탐) | 30 |
| 8 | README, Devpost 본문, 영상에 placeholder 잔존. spellcheck 행 라벨이 측정 대상과 다름 | docs | 지금 채울 값: spellcheck proxy 8/20 (real-word 0/12, phonetic 8/8, correctFix 0, 오탐 0), cloud(gemini-3.5-flash-lite, pack 없음) 20/20, correctFix 20, 오탐 0, 29 calls, median 1,688 ms. 행 라벨 "Browser spellcheck (`spellcheck=true`)" 를 "Spellcheck proxy (flags words outside the wordlist, no suggestions)" 로. 표 아래 출처 줄: "30 sentences we wrote in Maya's domain: 20 with one seeded error, 10 clean. ... Raw results: docs/evidence/2026-11-30-eval-cloud.json (cloud rows: Chrome 156 on Linux, no Gemini Nano, 2026-11-30)." `{{EVAL_PATH}}` = `web/src/evalBattery.ts`, `web/src/eval.ts` (/eval page), `docs/evidence/2026-11-30-eval-cloud.json`. Nano 행은 6번 측정값으로 채우거나 삭제. `{{DEVPOST_URL}}` 은 제출 후 README 갱신 또는 줄 삭제. `devpost-story.md:103` "no red lines" 를 "no red lines on the real-word errors" 로. push 와 제출 직전 `grep -rn '{{' docs/submission README.md` 결과 0건 | 25 |

### should-fix

| # | 항목 | 담당 | 수정 내용 | 분 |
|---|---|---|---|---|
| 9 | "Gemini Nano 4" 표기와 Chrome flag 안내 없음 | docs | Testing instructions(`devpost-story.md:166`)와 `README.md:99` 교체: "To see the on-device path: desktop Chrome 148 or later on hardware that supports Gemini Nano. If RealWord does not detect on-device AI, open chrome://flags, enable #prompt-api-for-gemini-nano-multimodal-input and #gemma4-for-built-in-ai, restart Chrome, then click \"Enable on-device AI (one-time download)\"." 6번에서 Nano 4 가 확인되면 본문 첫 언급을 "Gemini Nano 4" 로, Built with 에 `gemini-nano-4`. 측정 줄 = "Measured on {{EVAL_DEVICE}}, Chrome {{EVAL_CHROME_VERSION}}, on-device model {{NANO_COMPONENT}}, {{EVAL_DATE}}." | 10 |
| 10 | pack on/off 비교가 cold session 에도 8 s timeout. 넘으면 pack-on 이 cloud 결과가 됨 (`Panels.tsx:226`) | app code | compare 호출의 `deviceTimeoutMs` 를 `deviceWarm ? 8000 : FIRST_DEVICE_TIMEOUT_MS` 또는 15000 으로 | 5 |
| 11 | Nano 없는 심사위원 화면에서 고정 라벨이 실제 경로와 다름 | app code | `App.tsx:571` 1단계 카드 문구를 `nanoUsable`/`consent` 기준으로 분기: cloud 모드 = "Checked in the cloud with your OK (no on-device AI here)". `Panels.tsx:255` pack 헤더 `RouteBadge` 를 실제 route 기준으로. 카운터 옆 "fallback, with consent" 라벨은 선택 | 15 |
| 12 | 첫 화면 약 8-9 s 동안 변화 없음. 배너가 뜰 때 92px layout shift | app code | 배너 자리를 처음부터 확보하고 "Checking for on-device AI..." 표시. `?demo=1` 에서 `nanoAvailability` timeout 을 3000 ms 로. 동의 전 녹화 결과 표시안은 동결 직전이라 제외 | 10 |
| 13 | "왜 hybrid 인가" 가 글 첫머리와 영상 첫 30초에 없음 | docs, video | What it does 뒤에 "## Why hybrid" 섹션과 표(작업, 실행 위치, 이유) 추가. 근거 문장: "the cloud model caught 20 of 20 seeded errors with no false flags, but 7 of 29 calls took over 5 s (max 10.5 s), and even paced at 12 requests a minute the run hit one 429 from the project's shared quota. So the cloud teaches, and the device does the frequent work." 영상 N2 = "Each sentence is checked on her own laptop by Gemini Nano, through Firebase AI Logic, so her draft stays private." | 20 |
| 14 | "The public repository history shows the full build" 가 사실이 아님. 공개 저장소 이력은 1-2커밋 | docs | `devpost-story.md:134` 교체: "RealWord is a new project, built between Nov 11 and Nov 30, 2026. The repository contains the complete source as submitted." | 5 |
| 15 | 영상 N8 "counter still says zero" 가 clip A 결과에 달림. 첫 호출 15 s 초과 시 카운터 1 | video | 녹화 전 Nano 예열(문장 1회 검사 후 새로고침). 녹화본 카운터 확인. 0 이 아니면 N8 = "Each badge shows where a check ran and how long it took, and the counter at the top counts any sentence that left the device." | 5 |
| 16 | 영상 N14 counterfactual 이 시뮬레이션임을 내레이션에서 말하지 않음. story:78 은 "Measuring" 으로 씀 | docs, video | N14 = "Cloud-only, every pause is a request to one quota shared by all users. In this simulated ten-minute session, at fifteen a minute, rejections start within a minute." story:78 = "Simulating a cloud-only checker made the quota cost visible: every pause becomes a request against one quota shared by all users of the project. Even our paced cloud test run hit a real 429." | 10 |
| 17 | eval 문항 30개 모두 직접 작성. 오류 단어가 confusables 목록과 데모 pack 에 있음. cloud 결과 완벽해 과적합처럼 보임 | docs | Known limitations 에 추가: "Sentences written by the team, and the seeded errors overlap our confusable list and demo pack. Small self-made test set, not a benchmark; no user study yet." held-out 문항 8-10개 추가는 공유 quota 안에서 선택 | 15 |
| 18 | 대상 근거가 논문 2개뿐. 규모 수치 없음. 가장 강한 사례가 앞에 없음 | docs | 출처 있는 규모 수치 1개 추가 (예: British Dyslexia Association 인구 약 10% 추정, URL 확인 후). pitch 와 README Why 첫 사례를 투약 시간으로: "medication at ate, not nine: spellcheck sees no error". `devpost-story.md:24` "Many dyslexic employees never tell their employer" 에 출처(BDA/TUC) 연결. 만든 사용자 인용 금지 | 20 |
| 19 | Nano 다운로드 실패 시 상태를 영구 `unavailable` 로 설정. Enable 버튼이 사라짐 (`App.tsx:383-395`) | app code | catch 에서 `setNano(await nanoAvailability(8000))` 로 실제 상태 재조회 | 3 |
| 20 | `.env.example` 에 코드가 읽는 키 4개 없음. `web/README.md` 가 Vite 템플릿 | app code, docs | `web/.env.example` 에 `VITE_RECAPTCHA_SITE_KEY`, `VITE_RECAPTCHA_ENTERPRISE_KEY`, `VITE_APPCHECK_PROVIDER`, `VITE_CLOUD_MODEL` 을 빈 값과 주석으로 추가. `web/README.md` 를 루트 README 로 안내하는 3줄로 교체 | 5 |

### nit

| # | 항목 | 담당 | 수정 내용 | 분 |
|---|---|---|---|---|
| 21 | on-device timeout 이 Nano 추론을 취소하지 않음. SDK 가 `session.prompt` 에 signal 을 넘기지 않음 (`index.esm.js:1019-1023`) | docs | story 의 SDK 피드백 항목에 "the on-device path ignores AbortSignal" 1줄 기록. 코드 수정(promptOptions 참조에 signal 주입, 15분)은 Nano 검증이 필요해 선택 | 5 |

## 제외 항목

| 항목 | 제외 이유 |
|---|---|
| App Check enforcement 미검증 | 콘솔 확인 결과 Firebase AI Logic 이 이미 Enforced, 검증 요청 100%. 규칙은 enforcement 증명을 요구하지 않음. 본문에 "App Check enforced (reCAPTCHA Enterprise)" 1줄 추가는 선택 |
| 심사 종료까지 Spark quota 유지 위험 | Spark 유지, 429 재시도, testing instructions 문구가 이미 반영됨. 남은 것은 운영 알림만: Dec 10 KST 동작 확인, 심사 기간에 프로젝트와 hosting 삭제 금지, Remote Config 변경 금지 |
| tech: on-device 실측 0건 | 6번과 중복. 이미 계획된 노트북 작업 |
| 왼쪽 spellcheck 창 밑줄 없음 | 검토 환경 Chrome 에 사전이 없어 생긴 현상. 대조 페이지에서도 밑줄 0개. `nudgeNative()` 가 이미 포커스 처리. 남은 문구 1줄은 8번에 포함 |
| 1280x720 상단 영역 과다 | 실측 약 175px 로 과장. 동의 후 배너가 사라짐. 영상은 1920x1080. 동결 직전 레이아웃 변경 위험이 더 큼 |
| 훅이 약함 | 취향 문제. 현재 pitch 가 G4(첫 문장에 대상과 기능) 기준을 이미 따름. 제안안은 오히려 G4 에서 멀어짐 |
| 출처 없는 사실 주장 3건 | KB 에 근거 있음: Chrome 141-145 는 `KB/hackathon-idea-decision.md:94`, 고용주 비공개는 BDA/TUC 메모, Enhanced spell check 는 Chrome 설정 문구와 일치 |

## 패널 평균 점수 (5점 만점)

| 기준 | 평균 | 채점 렌즈 |
|---|---|---|
| Technological Implementation | 3.75 | tech 3.5, story 4 |
| Design | 3.75 | product 3.5, story 4 |
| Potential Impact | 3.0 | product 3, story 3 |
| Quality of the Idea | 4.0 | story 4 |

- stage1 렌즈는 점수 없음 (요건 충족 여부만 검토)
- 가장 낮은 기준: Potential Impact. 6, 7, 8, 13, 18번이 이 점수에 직접 영향

다음 행동: 1번(Devpost 프로젝트 생성)과 2번(공개 저장소 whitelist push)을 지금 시작하고, 04:00 동결 전에 앱 코드 항목 5, 10, 11, 12, 19, 20번 반영
