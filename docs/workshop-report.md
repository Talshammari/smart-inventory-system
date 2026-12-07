# CS445 Smartstock workshop report

Verification date: December 7, 2026.

## Implementation

- Added a responsive sign-in screen using the teal theme. The dashboard mounts only after Flask verifies the session.
- Added salted scrypt password hashing, eight-hour opaque sessions, server-side logout and expiration, and no-store API responses. Browser writes require a custom request header and a matching origin when the browser supplies one.
- Added Store Manager and Sales & Stock Associate permissions. Both roles can view inventory and record sales. Only managers can change products, correct or cancel sales, and open the Reports and Settings views.
- Added a 15-minute account lock after five consecutive failed password attempts. A successful login resets the failure counter.
- Added product field and deletion validation and a version check on edits and removals. Sales and cancellations also change the version. A stale form receives HTTP 409 before changing stock.
- Kept the sale-time product name, SKU, unit price, and total. Removing a product with sales archives it and keeps its sales history and restock link. Unsold products can still be permanently deleted.
- Documented the role policy and workshop acceptance criteria in [Copilot instructions](../.github/copilot-instructions.md). The repository did not contain earlier definitions for these acceptance IDs.

## Automated acceptance results

All **23 pytest cases passed** in **5.38 seconds** on the final code. This includes 13 existing unit and white-box cases and 10 new acceptance cases. Run from the project root with the backend Python environment and pytest available.

```powershell
backend\.venv\Scripts\python.exe -B -m pytest -q -p no:cacheprovider backend/tests
```

| ID | Result | Observed behavior |
| --- | --- | --- |
| AC-L1 | Pass | Wrong password returned 401. A correct password returned 200. SQLite held a scrypt hash and a session token digest. Cookie flags were verified, including Secure with that option enabled. |
| AC-L2 | Pass | Logout returned 204. The revoked cookie and a fresh signed-out request both received 401. |
| AC-L3 | Pass | Anonymous access returned 401 for nine private API operations. Associate access to manager writes returned 403. The associate recorded a sale and the manager edited the product. |
| AC-L4 | Pass | Fifth consecutive failure returned 429 with 900 seconds remaining. Correct credentials were blocked at 899 seconds and accepted at 900 seconds using a controlled clock. Another account could still sign in. |
| AC-L5 | Pass | Expired sessions returned 401. Missing the write header or sending a foreign origin returned 403. Private responses used no-store. |
| AC-P1 | Pass | Invalid fields and missing versions returned 400. A duplicate SKU returned 409. The stored product was unchanged. |
| AC-P2 | Pass | The first sale retained its $10 unit price and $30 total. A later sale used the updated $12.50 unit price and had a $25 total. |
| AC-P3 | Pass | A sold product was archived, disappeared from active inventory, and rejected new sales. Its old sale remained visible and cancellation restored stock to the archived row. |
| AC-P4 | Pass | Invalid, stale, and missing deletion requests returned 400, 409, and 404 respectively. Deleting an unsold product returned 204. |
| AC-P5 | Pass | A sale dropped stock from 10 to 7. An old edit and deletion both returned 409. A fresh edit succeeded with stock still at 7. |

## Milestone rerun

| Test | Result | Observed behavior |
| --- | --- | --- |
| TC-01 | Pass | Product API returned 201 and the saved item was readable. |
| TC-02 | Pass | An empty product name returned 400 and created no row. |
| TC-03 | Pass | All five browser sales showed the new quantity within one second. |
| TC-04 | Pass | Selling one of ten units returned 201 and left nine units. |
| TC-05 | Pass | A quantity of zero returned 400 and left ten units. |
| TC-06 | Pass | Selling ten of ten units returned 201 and left zero units. |
| TC-07 | Pass | Selling eleven of ten units returned 409 and left ten units. |
| TC-08 | Pass | Selling three units at $10 returned an actual total of 3,000 cents. |
| TC-09 | Pass | All five dashboard loads finished within two seconds. |
| TC-10 | Pass | An anonymous product update returned 401. Separate role tests confirmed 403 for associate access to manager operations and successful manager access. |

## Browser and performance evidence

Ran Edge headless against the production Vite bundle and a loopback Flask server backed by a temporary copy of the local database. Dashboard timing was measured from navigation on an existing authenticated session with the browser cache disabled until sales, the chart, and inventory were present. Sale timing was measured from clicking Record sale until the success message and changed stock appeared. The product API confirmed the expected persisted quantity after each sale.

| Requirement | Samples in milliseconds | Median | Maximum | Result |
| --- | --- | --- | --- | --- |
| NFR-1, dashboard within 2 seconds | 289.6, 233.6, 185.9, 202.1, 235.8 | 233.6 ms | 289.6 ms | Pass locally |
| REQ-2, inventory update within 1 second | 128.7, 132.3, 130.8, 105.7, 103.4 | 128.7 ms | 132.3 ms | Pass locally |
| NFR-3, role-based access | Signed-out private URL showed sign-in. Private API read returned 401. Associate UI hid manager controls and associate product creation returned 403. Manager UI showed product actions. | — | — | Pass for tested roles and paths |

Edge also verified a wrong-password message, manager and associate login, logout across reloads, and sign-in layout at 390 px. ESLint and the Vite production build passed. The Flask CLI successfully provisioned both roles with prompted passwords on a temporary database.

## Data and rollout notes

The migration preserved all existing column values for **58 products and 541 sales** in the copy. SQLite integrity check returned `ok`. The original database was opened read-only during verification.

The local database contains 38 older sale records with no link to a current product. These remain in history and still cannot restore stock. New archives keep the product link. Archived products and their SKUs remain in SQLite. The workshop does not add a restore screen or a password reset flow.

Create real user accounts before signing in. The repository includes no default accounts. Restart any running Flask instance to load the new version. Set `SMARTSTOCK_SECURE_COOKIES=1` when the app is served over HTTPS. The timing results apply to the local test environment.
