# Verification report · 11 December 2026

Verified on macOS with Python 3.9.6, Node 26.7.0 and Google Chrome. API tests use FastAPI TestClient and a temporary SQLite file per test. The browser test uses real HTTP, Vite, FastAPI and a separate temporary database.

| Check | Command from repository root | Observed result |
|---|---|---|
| API integration | `.venv/bin/python -m pytest -q` | 18 passed in 1.35s |
| Frontend production build | `npm --prefix frontend run build` | Vite 7.3.8 transformed 26 modules and wrote dist in 252ms |
| Automated browser workflow | `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' SCREENSHOTS=../docs/screenshots npm --prefix frontend run test:ui` | Passed. Four actual app captures written |
| Fresh installation | README venv, pip, dotenv and npm ci commands in a separate copy of the committed application | Both dependency installations succeeded |
| Fresh-copy API suite | `.venv/bin/python -m pytest -q` | 18 passed in 1.34s after copying in the final supplemental checks |
| Fresh-copy production build and browser workflow | Same build and browser commands, without SCREENSHOTS | Build completed in 440ms and automated workflow passed |
| README service addresses | Start uvicorn on 8000 and Vite on 5173 using the README commands | OpenAPI and frontend returned HTTP 200. Local database created. Unauthenticated request through the Vite proxy returned HTTP 401 |

## API evidence

- Registration persisted an Argon2 hash, rejected duplicate email and rejected public role selection. Login issued a working JWT and rejected an incorrect password. Invalid tokens and anonymous requests to all nine protected routes were rejected.
- User requests to create, edit, delete and add seats returned 403. Admin CRUD and seat addition succeeded. Duplicate codes returned 409 on both create and update.
- Upcoming discovery excluded the past event. Name, venue, category, both date bounds and both price bounds were each exercised. Combined filters returned the intersection, including an empty intersection. Negative and sub-cent prices, offset-free timestamps and invalid seat additions failed validation.
- Invalid ticket counts and insufficient stock left the booking list empty and the original inventory intact. Booking after the start returned 409. After a price change, the two-ticket receipt retained its 24.60 total. A new application instance opened the same file and recovered the receipt and decremented stock.
- For the last seat, a barrier released two HTTP requests at once. The results were 201 and 409 with exactly one booking and zero remaining seats.
- A different user, including an admin, could not cancel the owner's booking. Two concurrent owner cancellations returned 200 and 409. Inventory returned to the original three seats. A late cancellation left both the confirmed status and inventory intact.
- Attempting deletion with confirmed or cancelled booking history returned 409.

## Browser evidence

The Playwright script registered an admin candidate through the SPA, used the local promotion command, and signed back in. The admin created, edited and deleted events, encountered a duplicate-code error, and added capacity. A separately registered attendee had no admin controls. They searched for an empty result, found the event, triggered native invalid-quantity validation and bought both seats. The sold-out control disabled. The mobile bookings page displayed the two-ticket total of ₹651.00, allowed cancellation, and removed the cancellation control afterward. Returning to discovery showed both seats restored. Advancing browser time past the event start disabled its Book control. The script also checked mobile bookings for horizontal overflow and checked for uncaught page errors.

The first walkthrough timed out on the booking total. Changing pages briefly rendered the previous list with the new page's row format. Clearing the previous rows during navigation fixed the failure. The walkthrough passed after the fix and again after refactoring.

**Manual UI checks.** No human-operated walkthrough was recorded. The README includes steps to repeat the automated journey personally.

## TDD history and scope

The first registration request returned 404 against the empty app. Subsequent red commits exercised missing login, event management and search, booking, and cancellation routes. Each slice was implemented and rerun before advancing. Some tests group multiple assertions into one workflow, so an early failure can stop later assertions in that red run. Restart, route-matrix and input-boundary tests also ran as supplemental verification against the finished implementation.

The workspace was empty before Git initialization. The first commit was created at 18:34:19 IST after the PDF had been supplied in this chat. The candidate described their review and reflection in [My AI Usage](../README.md#my-ai-usage). The [Codex transcript](../prompts/OpenAI-Codex-assessment.md) covers the original assessment through the export walkthrough. Later GitHub setup and submission discussions happened after that export. Deployment and submission are outside this local verification.
