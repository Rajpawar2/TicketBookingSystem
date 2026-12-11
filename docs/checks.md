# Assessment verification map

| Requirement | Planned verification |
|---|---|
| Fresh Git history, original work, AI credits | Inspect initial directory, commit dates, red and green commits and trailers |
| Persistent DB, registration, login, JWT and roles | HTTP tests with temporary SQLite files, password hash and public role checks |
| Protected event CRUD and unique code | Admin and ordinary user requests, duplicate create and update |
| Upcoming list and search | Past exclusion, each filter alone, combined date/price/text filters |
| Booking count, availability and time | Invalid quantities, insufficient seats, started event and simultaneous requests |
| Booking record and fixed price | Inspect owner history after price change and restart |
| Owner-only, once-only cancellation before start | Wrong user, late cancellation, concurrent cancellation and exact inventory |
| History after deletion | Attempt deletion after a booking |
| React, Tailwind, responsive SPA | Production build and browser walkthrough of auth, discovery, bookings and admin forms |
| README, screenshots, test report | Clean setup and actual UI captures |
| AI disclosure and full exports | Credit each commit, document tool contributions, candidate adds native chat export and reflection |
| Submission | Verify a local Git bundle, candidate chooses when to share |
