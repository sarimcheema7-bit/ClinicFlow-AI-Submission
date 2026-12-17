# Reproducible evaluation

Run `npm run evaluate` on Node 24. This measures the local classifier before conversation context, safety routing or external inference. The 45 prompts are handwritten development examples. The original score was 38/45 (84.4%). Vocabulary and tracking rules were tuned after reviewing the errors in [the baseline](BASELINE.md). This repeat measures regression coverage on the same prompts. They do not establish accuracy on patient conversations.

| Language | Correct | Accuracy |
|---|---:|---:|
| English | 15/15 | 100.0% |
| Urdu | 15/15 | 100.0% |
| Roman Urdu | 15/15 | 100.0% |
| Overall | 45/45 | 100.0% |

## Review these errors

| Language | Prompt | Expected | Predicted |
|---|---|---|---|
| All | No errors in this set | — | — |

## Staffing experiment

Each scenario starts with two people waiting. Eight more arrive ten minutes apart. Visits last 30 minutes and the first clinician is unavailable for ten minutes. All other clinicians start immediately. These results are projections, with no breaks, cancellations, specialties or shift limits.

| Doctors | Mean wait (min) | 90th percentile (min) | Started within 15 min | Last finish (min) |
|---:|---:|---:|---:|---:|
| 1 | 109.0 | 180 | 1/10 | 310 |
| 2 | 29.0 | 50 | 2/10 | 160 |
| 3 | 3.0 | 10 | 10/10 | 120 |
| 4 | 0.0 | 0 | 10/10 | 110 |
| 5 | 0.0 | 0 | 10/10 | 110 |
| 6 | 0.0 | 0 | 10/10 | 110 |
