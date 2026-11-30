# RealWord 구현 명세

마지막 확인: 2026-11-30 19:30 KST. 근거: `KB/hackathon-idea-decision.md`, `KB/hackathon-win-research.md`, `KB/hackathon-lfm-winning-practices.md`

## 정체성 (M-1)

RealWord is a writing pad that catches the real-word and phonetic spelling errors spellcheckers miss, for adults with dyslexia writing work email; on-device when it checks each sentence as you pause, cloud when it learns your personal error patterns from accepted word pairs only.

## 고정 조건

| 항목 | 값 |
|---|---|
| 플랫폼 | Web (Chrome). Firebase Hosting `https://buildhybridai-2026-app.web.app` |
| 코드 | `web/` (React 19 + TS + Vite, `firebase@13.4.0`) |
| Firebase 프로젝트 | `buildhybridai-2026-app` (Spark, 결제 연결 금지) |
| cloud 모델 | `gemini-3.5-flash-lite` (Remote Config 로 변경 가능) |
| 언어 | UI, 문서, 영상 모두 영어 |
| 로그인 | 없음. `?demo=1` 이 데모 데이터 seed |
| 공개 저장소 | `kaydash/firebase_public` (Apache-2.0). `kaydash/firebase` 는 비공개 유지 |
| 마감 | 2026-12-01 07:00 KST. 04:00 KST 부터 기능 동결 |

## 핵심 흐름

1. 사용자가 textarea 에 이메일을 씀. 비교용으로 왼쪽에 기본 `spellcheck=true` textarea 를 나란히 보여 줌(데모용 토글)
2. 문장이 끝나거나 600ms 멈추면 그 문장만 검사
   - 코드 사전 필터: confusable 목록(form/from, quite/quiet, no/know, their/there, by/buy, weather/whether, you/your, of/off, then/than, loose/lose, accept/except, affect/effect, its/it's 등)과 영어 wordlist 밖 단어(음성식 철자 후보)를 span 으로 표시
   - Nano 판정: `PREFER_ON_DEVICE`, `promptOptions.responseConstraint` 로 JSON 강제. 출력은 `{errors:[{wrong, suggestion, why}]}`. `why` 는 6단어 이하 쉬운 설명(예: "quiet = no noise")
   - 코드 검증: `wrong` 이 문장에 그대로 있고, `suggestion` 이 wordlist 또는 confusable 목록에 있을 때만 표시
3. 표시: 밑줄, 클릭하면 제안 1개 + 쉬운 설명 + 읽어 주기(`speechSynthesis`) + Accept/Ignore
4. Accept 한 단어쌍만 `localStorage` 의 개인 기록에 쌓임 (문장 원문은 저장하지 않음)
5. Weekly review (Pattern Coach): `ONLY_IN_CLOUD`, `responseSchema`
   - "What the cloud sees" 패널에 보낼 payload 원문 표시. 단어쌍 목록만
   - leak guard: payload 에 공백 포함 3단어 이상 조각이 있으면 전송 차단
   - 결과: 개인 오류 패턴 설명 + personal pack(규칙 목록, 600 토큰 이하)
   - 상시 카운터 "Sentences sent to cloud: 0"
6. personal pack 을 켜면 on-device 검사의 `initialPrompts` 에 주입. pack on/off 나란히 비교 가능
7. 각 검사 결과에 배지: `on-device` 또는 `cloud`, 지연 ms (`inferenceSource` 기준)
8. Counterfactual 패널: 이 세션의 검사 횟수를 cloud-only 로 했다면 무료 한도(15 RPM)에서 언제 첫 429 가 났을지, 밀린 검사 수
9. Nano 가 없는 브라우저: 배너 "On-device AI isn't available in this browser. Checks will use Gemini in the cloud, one paragraph at a time." + 동의 버튼. 동의 후 문단 단위 cloud 검사, 클라이언트 token bucket 12 RPM, 429 시 카운트다운 재시도
10. Remote Config: `cloud_model`, `fallback_rpm`, `coach_enabled`, `pack_max_tokens`

## 기기 안 모델 처리

- 시작 시 `LanguageModel.availability()` 를 시간 제한(8초)과 함께 확인. 멈추거나 `unavailable` 이면 cloud 모드로
- `downloadable` 이면 "Enable on-device AI (one-time download)" 버튼. 클릭 시 다운로드 진행률 표시
- 기기 안 경로 호출은 시간 제한을 둠. 넘으면 그 문장은 cloud 로(배지에 이유 표시)

## 데모 모드 (`?demo=1`)

- Maya(돌봄 코디네이터)의 인수인계 이메일 초안과 단어쌍 기록 seed
- 자동 재생 버튼: 데모 문장을 사람이 치듯 입력해 녹화 한 번으로 흐름 전체가 나오게 함

## 비기능

- 첫 화면 10초 안에 무엇인지 이해되는 디자인. 접근성: 큰 글씨 옵션, 난독증 친화 글꼴 옵션(CSS 변수), 색 대비
- 콘솔 오류 0
- `npm run build` 성공, 타입 오류 0
