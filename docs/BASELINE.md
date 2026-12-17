# Reproducible evaluation

Run `npm run evaluate` on Node 24. This measures the local classifier before conversation context, safety routing or external inference. The 45 prompts are handwritten development examples. They do not establish accuracy on patient conversations.

| Language | Correct | Accuracy |
|---|---:|---:|
| English | 12/15 | 80.0% |
| Urdu | 13/15 | 86.7% |
| Roman Urdu | 13/15 | 86.7% |
| Overall | 38/45 | 84.4% |

## Review these errors

| Language | Prompt | Expected | Predicted |
|---|---|---|---|
| English | Any slots for next Thursday? | book | Unrecognized |
| English | Can I speak with someone at reception? | human | Unrecognized |
| English | I need braces fitted | Dentistry | Unrecognized |
| Urdu | میری بکنگ کہاں ہے | track | book |
| Urdu | داڑھ کے لیے ڈاکٹر | Dentistry | Unrecognized |
| Roman Urdu | mera token kab ayega | track | Unrecognized |
| Roman Urdu | masooron ke liye doctor chahiye | Dentistry | Unrecognized |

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
