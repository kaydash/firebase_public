# RealWord eval on the laptop, run 2 (partner-only verify + partner hints in the prompt)

- generatedAt 2026-11-30T14:12:35Z, same laptop and battery as run 1 (`2026-11-30-eval-laptop-v1.md`)

| Config | Recall | Correct fix | Clean sentences with a false flag | False flags on clean | Extra flags in error sentences | Median ms | Routes | Rejected by code |
|---|---|---|---|---|---|---|---|---|
| (a) spellcheck proxy | 8/20 (real-word 0/12) | 0/20 | 0/10 | 0 | 0 | - | code 30 | 0 |
| (b) on-device, no pack | 18/20 (real-word 10/12, phonetic 8/8) | 16/20 | 6/10 | 8 | 0 | 4194 | on_device 28, device_timeout 1, code 1 | 6 |
| (c) on-device, demo pack | 15/20 (real-word 9/12, phonetic 6/8) | 15/20 | 4/10 | 4 | 1 | 4287 | on_device 29, code 1 | 9 |
| (d) cloud | 20/20 | 20/20 | 0/10 | 0 | 0 | 1281 | in_cloud 29, code 1 | 0 |

- (b) and (c): deviceOnlyAssertion "pass: in_cloud = 0". (b) had 1 timeout (R01, first call over 15 s).

## Change from run 1

- Correct fixes went up: (b) 14 -> 16, (c) 14 -> 15. The non-partner fixes are gone (form -> prescription, know -> let, sent -> send).
- False flags on clean sentences went up: (b) 6 -> 8, (c) 3 -> 4. With the options shown, the model swaps correct words for a partner:
  - C02 quiet -> quite
  - C04 eight -> ate
  - C06 form -> from
  - C07 Their -> there, to -> too
  - C08 There -> they're / their, two -> to
  - C03 you -> your
- Conclusion: the open "is this word wrong" judgment on device over-flags correct confusable words. Cloud has 0 false flags on the same prompt.
