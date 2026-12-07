# Smartstock Copilot instructions

Read [AGENTS.md](../AGENTS.md) before editing. Use the existing React, Flask, and SQLite layers. Preserve dashboard styling, product and sales records, and the current sale transaction. Run tests against temporary databases.

## Access

| Action | Store Manager | Sales & Stock Associate |
| --- | --- | --- |
| View overview, active products, stock, sales history, and restock insights | Yes | Yes |
| Record sales | Yes | Yes |
| Add, edit, remove, or import products | Yes | No |
| Correct sale dates, cancel sales, and use Reports and Settings pages | Yes | No |

Provision users through Flask's local create-user command. Store passwords as salted scrypt hashes. Keep opaque sessions in SQLite with an eight-hour lifetime and server-side revocation. Send the browser cookie with HttpOnly and SameSite=Strict. Enable Secure cookies for HTTPS. API writes require the X-Smartstock-Request header, and API responses containing private data must not be cached.

## Workshop acceptance criteria

The project has no earlier AC-L/AC-P definitions in its repository. These are the criteria used for this workshop.

| ID | Required behavior |
| --- | --- |
| AC-L1 | Valid credentials create a secure session and display the workspace. Wrong credentials are rejected. Password storage uses scrypt. |
| AC-L2 | Logout clears the browser cookie and revokes the corresponding server-side session. Replaying the old cookie fails. |
| AC-L3 | A signed-out user cannot access private pages or APIs. Associates can record sales but manager-only operations return 403. Recheck TC-10. |
| AC-L4 | Five consecutive invalid passwords lock the account for 900 seconds. A successful login resets the failure counter. Other accounts keep working. |
| AC-L5 | Expired sessions and browser writes without the request security header are rejected. |
| AC-P1 | Product edits validate fields, bounds, and SKU uniqueness. Rejected requests leave the product unchanged. |
| AC-P2 | A price change applies to new sales. Existing sales retain their original unit price and total. |
| AC-P3 | Removing a product linked to sales archives it. The product leaves the active catalog, and existing sales and cancellation remain available. |
| AC-P4 | An unsold product can be deleted. Missing, stale, and invalid deletion requests are rejected. |
| AC-P5 | A sale changes the product version. A stale edit or deletion returns 409 and leaves the stock unchanged. |

Verify NFR-1 by measuring dashboard readiness in a browser, NFR-3 with signed-out and role-specific API requests, and REQ-2 by measuring visible stock after a sale. Record actual results in docs/workshop-report.md.
