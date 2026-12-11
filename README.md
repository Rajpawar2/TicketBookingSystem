# House · Event Ticket Booking System

House is a local ticket office built with FastAPI, SQLAlchemy and persistent SQLite. Its React single-page application uses Vite, HTML5 and Tailwind CSS. Attendees can find upcoming events, reserve tickets and cancel their own bookings. Administrators manage events and capacity.

![Upcoming events in the running app](docs/screenshots/events.png)

## Run locally

Use Python 3.9 with venv, Node 22.12+ and npm. The assessment run used Python 3.9.6 and Node 26.7.0. Commands assume macOS or Linux and start at the repository root.

On a fresh checkout, create the environment and a unique local signing secret. Run the configuration commands once per checkout.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
.venv/bin/python -c 'from dotenv import set_key; from secrets import token_hex; set_key(".env", "JWT_SECRET", token_hex(32))'
npm --prefix frontend ci
```

Start the API in the first terminal. Startup creates the tables in the local tickets.db file. Keeping that file and the .env file preserves accounts, events and receipts across restarts.

```sh
.venv/bin/python -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
```

Start the frontend in a second terminal from the repository root.

```sh
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the ticket office](http://127.0.0.1:5173) and choose **Create an account**. Vite forwards /api to port 8000. The interactive [API reference](http://127.0.0.1:8000/docs) lists the JSON schemas. DATABASE_URL in .env selects the SQLite file. The Vite server accepts API_ORIGIN when using a different API address.

### Local demo admin

Register a dedicated demo account in the browser. From the repository root, promote that exact registered email using the local database command, then sign out and back in. The example uses a fictional address.

```sh
.venv/bin/python -m backend.admin director@example.org
```

Public registration always assigns the user role and rejects extra fields. Every protected endpoint verifies an expiring HS256 JWT and loads the account's current role from the database. Passwords use Argon2id. The browser stores the access token in session storage.

### Try a reservation

1. As admin, select **New event**, enter a unique code, future local start time, price and two available seats.
2. In another browser session register an attendee. Search by name or venue, choose two tickets and select **Book**. The event shows **Sold out**.
3. Open **My Bookings**, check the total and select **Cancel booking**. Return to **Upcoming events** and check that both seats are available again.
4. As admin, refresh the list to see the restored count. Edit the event or add seats. Deleting the event now reports that its booking history must be retained.

![Administrator event controls](docs/screenshots/admin.png)

<details><summary>Sign-in and mobile booking screens</summary>

![Sign-in screen](docs/screenshots/login.png)

<img src="docs/screenshots/bookings-mobile.png" width="300" alt="Confirmed booking and cancellation control on a mobile viewport">

</details>

## Inventory and price decisions

Booking takes a SQLite write lock with `BEGIN IMMEDIATE` before reading seats or checking the start time. The request subtracts the tickets and inserts the receipt in one commit. Another writer waits, then reads the committed count. A rejected request closes its session and rolls back. Cancellation uses the same lock to check ownership, time and status, mark the booking cancelled and add back the original count. SQLite serializes all writers, including sales for different events. This is a trade-off for keeping a local installation simple.

Prices use integer minor units in SQLite and decimal strings in API responses. The UI displays INR, a demo currency choice. The receipt stores the total computed at purchase. Event dates require a timezone offset and are normalized to fixed-width UTC timestamps. Search bounds are inclusive, and the browser converts date filters from local calendar days. Events disappear from discovery at their start time.

An existing booking, including a cancelled one, blocks event deletion through a foreign key. Receipts preserve their total and reference current event details, including any rescheduled start. Admin edits change descriptive fields and price. Inventory increases through Add seats, so saving an old edit cannot overwrite a concurrent sale.

## Verification

```sh
.venv/bin/python -m pytest -q
npm --prefix frontend run build
cd frontend
npx playwright install chromium
npm run test:ui
```

Alternatively, with Google Chrome installed on macOS, from the root run the following browser check. The test starts its own API and Vite servers on ports 18741 and 18742, registers fictional accounts, promotes one via the local CLI and disposes of its database. Add SCREENSHOTS=../docs/screenshots to regenerate the captures.

```sh
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm --prefix frontend run test:ui
```

See the [test report](docs/test-report.md) for results and the [assessment map](docs/checks.md) for the original verification plan.

## My AI Usage

OpenAI Codex read the assessment, checked that the workspace was empty, wrote and ran HTTP tests, implemented the API and UI, recorded local commits, and exercised the app using Playwright. It used the failing registration request to begin TDD and added red and green commits for the backend slices. The first browser walkthrough caught a navigation error. Codex corrected it and reran the workflow. Playwright, pytest, Vite and Prettier were verification, build or formatting tools.

**Candidate review and reflection (to complete personally)**

- Which code did you review, change or reject, and why?
- How did you check the booking transaction and the authorization boundary?
- Where did AI save time, and where did you need to verify its output?

Add the original, complete assessment chat exports to [prompts](prompts/README.md) after the last interaction. Include follow-up sessions. Record only your actual review and tool usage.

## Private handoff

Once your exports and reflection are committed, create a fresh private bundle from the repository root. Replace the filename with your full name. Check that Git reports the bundle is okay. The bundle contains committed history. Local environment files, databases and uncommitted changes are excluded.

```sh
git status --short
git bundle create Your-Full-Name.bundle --all
git bundle verify Your-Full-Name.bundle
```
