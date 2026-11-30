# RealWord eval on the laptop, run 1 (before the partner-only change)

- generatedAt 2026-11-30T13:56:28Z, battery realword-eval-v1-2026-11-30
- Windows 11, Chrome 158, Gemini Nano available (gemma4_component 2026.11.3.1140 Ready), App Check reCAPTCHA Enterprise
- Cloud model gemini-3.5-flash-lite (Remote Config remote)
- Full JSON was pasted in the session; this file keeps the summary and every device flag

| Config | Recall | Correct fix | Clean sentences with a false flag | False flags on clean | Extra flags in error sentences | Median ms | Routes | Rejected by code |
|---|---|---|---|---|---|---|---|---|
| (a) spellcheck proxy | 8/20 (real-word 0/12) | 0/20 | 0/10 | 0 | 0 | - | code 30 | 0 |
| (b) on-device, no pack | 16/20 (real-word 9/12, phonetic 7/8) | 14/20 | 4/10 | 6 | 2 | 3922 | on_device 29, code 1 | 10 |
| (c) on-device, demo pack | 15/20 (real-word 9/12, phonetic 6/8) | 14/20 | 3/10 | 3 | 1 | 4119 | on_device 29, code 1 | 10 |
| (d) cloud | 20/20 | 20/20 | 0/10 | 0 | 0 | 1255 | in_cloud 29, code 1 | 0 |

- (b) and (c): deviceOnlyAssertion "pass: in_cloud = 0", timeouts 0, failures 0

## Device misses and false flags

| id | (b) no pack | (c) demo pack |
|---|---|---|
| R01 from->form | from -> for | from -> for |
| R05 buy->by | none (1 rejected) | none (1 rejected) |
| R06 weather->whether | you -> your (false) | you -> your (false) |
| R08 then->than | none (1 rejected) | none (1 rejected) |
| P01 stashun->station | none (1 rejected) | none (1 rejected) |
| P02 medicashun->medication | medicashun -> medicine | correct |
| P03 polisy->policy | correct | none (1 rejected) |
| P04 informashun | correct + to -> of (false) | correct |
| C02 | - | quiet -> quite |
| C03 | know -> let, you -> your | - |
| C04 | eight -> ate | - |
| C06 | sent -> send, form -> prescription | sent -> send |
| C07 | to -> too | to -> the |

## Laptop probe before this run

- Raw probe battery (no pre-filter, no verification): 9/10, median 3739 ms, all on_device. See `2026-11-30-probe-laptop-device.json`
- The first probe attempt crashed the on-device model 3 times (two device runs at once). Chrome locked it (model crash count 3/3). Reset by setting `model_crash_count` to 0 in Chrome `Local State`.

## Change after this run

- `verify()`: a confusable word may only be replaced by one of its listed partners. Before, any wordlist word was accepted, which let through from->for, know->let, sent->send, form->prescription, to->of, to->the.
- Prompt: each marked confusable word lists its partners ("keep it, or one of: ...").
- Run 2 measures the effect live.
