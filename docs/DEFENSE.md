# ClinicFlow walkthrough

Can a clinic recover from a busy morning without losing track of a visit? Use fictional records and a local mail sink throughout. Keep the patient and staff sessions in separate browser profiles.

| Minutes | Show | What to verify |
|---|---|---|
| 0–2 | Switch to Urdu, filter by fee and book a visit for today. | Refresh and check that the date and time persist. |
| 2–4 | Confirm the booking, scan the QR code twice and open the queue. | The second scan fails. The public board shows a token. |
| 4–6 | Start and finish the visit, record payment and open the family history. | Match the invoice PDF to the visit. Check a different family member. |
| 6–8 | Open queue planning and vary the arrival interval and staff count. Export CSV. | Explain why concentrating arrivals increases waits. Identify the smallest team starting at least 90% of visits within 15 minutes. |
| 8–10 | Show the [baseline](BASELINE.md), [repeat evaluation](EVALUATION.md) and failure tests. | Explain how tuning on known examples affects the score. |

## Questions worth answering

- Why three clinicians? In the reference case, two start only two visits on time. Three start all ten. A fourth reduces mean wait by three more minutes. The model assumes interchangeable clinicians and fixed visit durations. A real clinic needs specialty constraints and measured demand.
- How would you validate the assistant? Freeze the rules, collect separate consented or fictional examples from independent speakers, then report per-language failures and unsafe responses separately. Never use the assistant for diagnosis.
- What happens during an outage? New pending changes belong to the staff account that recorded them. Reconnect with that account and check conflicts. Before upgrading, sync older clients. If the device reports older unassigned changes, have the original operator reconcile each with server records. Never replay them under a different account.
- What remains before real use? Confirm access controls and data retention with the clinic, test backup restoration, replace temporary integration hosting, and verify retry and duplicate handling with authorized test destinations.
