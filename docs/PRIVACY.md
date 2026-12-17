# Clinical records and offline operation

| Role | Read prescription list and PDF | Issue or revoke |
|---|---|---|
| Patient account | Own visits and dependants booked under that account | No |
| Doctor | Assigned visits | Assigned visits only. Issuing requires a consultation already started. |
| Reception or administrator | No | No |

The separate signed verification page remains available for checking authenticity. Successful nonempty list reads and authorized PDF requests record actor ID, role, visit reference, action and timestamp in PrescriptionAccess. This records authorization before delivery. A PDF request does not prove the recipient opened the file. Set the audit retention period with the clinic before using personal records.

Manual and QR check-in use the appointment date in Pakistan time. Only disposable local demo mode permits other dates. Test a future confirmed visit in hosted mode and check that the action is hidden and the server declines it. Test the permitted transition on the visit date.

Authenticated API responses use private, no-store. Staff offline snapshots contain active visits for the current day under reference numbers, with a 15-minute validity window. Staff should verify the reference before acting. Offline reports are incomplete. Patient accounts have no offline desk. Pending status changes are kept separately in account-specific local storage for replay. Use dedicated devices and reconnect before signing out. Browser storage is not encrypted by this application.

Before using real records, validate independent backups, access revocation and credential rotation, verify live notification delivery with consent, and complete a privacy review. The tests use synthetic records.
