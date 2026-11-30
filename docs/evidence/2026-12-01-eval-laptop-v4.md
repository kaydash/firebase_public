# RealWord eval on the laptop, run 4 (final on-device numbers)

- generatedAt 2026-11-30T15:18:05Z (00:18 KST), same laptop and battery as runs 1-3. Only the on-device configurations were re-run (button "(b)+(c) on-device"). Cloud and spellcheck numbers come from run 3 (`2026-12-01-eval-laptop-v3.md`).
- Pipeline: prefilter -> on-device check -> code verify (partner-only for sound-alike words) -> on-device confirm (forced choice A/B, both orders) for sound-alike flags.
- First device call may wait up to 30 s; 8 s after that.

| Config | Recall | Correct fix | Clean sentences with a false flag | Extra flags in error sentences | Median ms | Routes | Rejected by code / confirm |
|---|---|---|---|---|---|---|---|
| (a) spellcheck proxy (run 3) | 8/20 (real-word 0/12, phonetic 8/8) | 0/20 | 0/10 | 0 | - | code 30 | 0 / 0 |
| (b) on-device, no pack | 19/20 (real-word 11/12, phonetic 8/8) | 17/20 | 0/10 | 0 | 6478 | on_device 29, code 1 | 7 / 7 |
| (c) on-device, demo pack | 15/20 (real-word 9/12, phonetic 6/8) | 15/20 | 0/10 | 0 | 4345 | on_device 29, code 1 | 10 / 5 |
| (d) cloud (run 3) | 19/20 | 19/20 | 0/10 | 0 | 1337 | in_cloud 27, error 2 | 0 / 0 |

- (b) and (c): deviceOnlyAssertion "pass: in_cloud = 0", timeouts 0, failures 0.
- Every flag the confirm step dropped was a false flag (12 of 12 across (b) and (c)): you -> your, eight -> ate (x3), quiet -> quite (x2), form -> from, Their -> there, to -> too, of -> off, There -> their, two -> to. It dropped no correct flag.
- Misses in (b): R01 from->form (rejected by code), P01 stashun -> stunning (wrong fix), P02 medicashun -> medicine (wrong fix).
- Misses in (c): R01, R08 then->than, R11 Its->it's, P01 stashun, P03 polisy (no flag or rejected by code).
- The demo pack did not improve on-device accuracy in this run: 17/20 without, 15/20 with. Only P02 medicashun -> medication improved, and that word is an example inside the pack (leak, noted in the eval). Use variant B (no pack-gain claim) in the submission.
- Latency: sentences with a confirmed sound-alike flag take about 9-11 s on this laptop (check plus two confirm calls); sentences without one take 3-4.5 s.

## History of the false-flag fix (clean sentences with a false flag, no pack / pack)

| Run | Change | (b) | (c) |
|---|---|---|---|
| 1 | baseline | 4/10 | 3/10 |
| 2 | partner-only verify + partner hints | 6/10 | 4/10 |
| 3 | + on-device confirm | invalid | 0/10 |
| 4 | + 30 s first-call timeout | 0/10 | 0/10 |
