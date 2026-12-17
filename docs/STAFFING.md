# How many clinicians can keep waits under control?

The operational target is for at least nine out of ten patients to start within 15 minutes of arrival. The dashboard counts upcoming pending and confirmed bookings across clinicians, grouped by exact start time in Pakistan. A busy start time helps staff decide when to investigate. It does not imply that all booked patients will arrive or that the clinic is understaffed.

## Example for the viva

Two patients are already waiting. Eight more arrive every ten minutes. The lead doctor becomes available at minute ten. The others start immediately. Each consultation lasts either 30 minutes or 36 minutes in the slower scenario.

| Clinicians | 90th percentile wait at 30 min | At 36 min |
|---:|---:|---:|
| 1 | 180 min | 228 min |
| 2 | 50 min | 74 min |
| 3 | 10 min | 22 min |
| 4 | 0 min | 2 min |
| 5 | 0 min | 0 min |
| 6 | 0 min | 0 min |

Three clinicians meet the normal target. A fourth keeps the slower scenario within target. If a fourth clinician is unavailable, use the interval control to test staggering arrivals before changing schedules.

## Reproduce

Run from the repository root on Node 24.

```sh
node --input-type=module -e 'import {capacity} from "./planning.js"; console.table(capacity({waiting:2,arrivals:8,interval:10,delay:10,duration:30}))'
```

The interactive planner uses the selected provider's current waiting count. Its numbers will vary. Selecting a team changes only the local projection. The model assumes equally qualified clinicians, no breaks and first-come service. The 20% increase is a sensitivity check, not a measured probability. Validate against actual wait distributions before making staffing decisions.
