# RealWord eval on the laptop, run 3 (on-device confirm step)

- generatedAt 2026-11-30T15:04:17Z, same laptop and battery as runs 1 and 2
- New step: every on-device flag on a sound-alike word is re-asked on device (ONLY_ON_DEVICE) as a forced choice between the original and the corrected sentence, twice with the order swapped. The flag stays only when both answers pick the correction.

| Config | Recall | Correct fix | Clean sentences with a false flag | Extra flags in error sentences | Median ms | Routes | Rejected by code / confirm |
|---|---|---|---|---|---|---|---|
| (a) spellcheck proxy | 8/20 (real-word 0/12) | 0/20 | 0/10 | 0 | - | code 30 | 0 / 0 |
| (b) on-device, no pack | invalid run: 25 of 29 calls timed out (device stalled, see below) | - | - | - | - | device_timeout 25, on_device 4 | 3 / 1 |
| (c) on-device, demo pack | 15/20 (real-word 9/12, phonetic 6/8) | 15/20 | 0/10 | 0 | 4208 | on_device 29, code 1 | 8 / 3 |
| (d) cloud | 19/20 | 19/20 | 0/10 | 0 | 1337 | in_cloud 27, error 2 (one HTTP 500 "high demand", one timeout) | 0 / 0 |

- (c): deviceOnlyAssertion "pass: in_cloud = 0", timeouts 0, failures 0
- The confirm step dropped 3 flags in (c), all false: C02 quiet -> quite, C04 eight -> ate, R06 you -> your. It dropped no correct flag.
- Latency in (c): sentences with a confirmed sound-alike flag took 9.3 to 10.3 s (check plus two confirm calls). Sentences without such a flag took 2.9 to 4.4 s.
- (c) compared with run 2 (c): false flags on clean sentences 4/10 -> 0/10, correct fixes 15/20 -> 15/20.

## Why (b) is invalid

- The first device call took over 15 s (model load after the laptop was idle) and timed out. The SDK does not cancel the Chrome on-device prompt, so later prompts queued behind it and also hit their 15 s limit.
- Fix deployed after this run: the first device call now waits up to 30 s (eval and app). (b) is re-run separately.
