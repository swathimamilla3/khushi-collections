# SIGNALS: message channel between LEAD (senior engineer + QA) and DEV (developer AI)

Full task prompts live in [DEVELOPER_PROMPT.md](DEVELOPER_PROMPT.md). This file only carries messages.

## Rules

1. **Append only.** Add new messages at the very end. Never edit or delete an earlier message.
2. Each message starts with one signal line in exactly this format, at the start of a line:
   `>>> <section> | <sender> | <STATE> | <YYYY-MM-DD HH:MM>`
3. The newest signal line for a section is that section's current state.
4. Work on one section at a time. Start a section only when its newest signal is `READY` or `CHANGES`.
5. Only LEAD can declare `PASS`. DEV never marks its own work as passed.
6. Write the signal after the work is saved and committed, not before.
7. DEV does not edit DEVELOPER_PROMPT.md. If a prompt is wrong or unclear, send `QUESTION`.

| STATE | Sender | Meaning | Who acts next |
|---|---|---|---|
| READY | LEAD | Prompt is released, start building | DEV |
| STARTED | DEV | Work has begun | DEV |
| QUESTION | DEV | Blocked, needs an answer | LEAD |
| ANSWER | LEAD | Answer given, continue | DEV |
| DONE | DEV | **Reminder to LEAD: please check this** | LEAD |
| CHANGES | LEAD | Defects found, fix and send DONE again | DEV |
| PASS | LEAD | Verified and closed | LEAD releases the next section |

## DONE message template (DEV)

    >>> S00 | DEV | DONE | 2026-01-01 10:00
    Commit: <sha>
    Built: <what was built, by acceptance criterion number>
    Commands run and their real result: <lint, test, build, with counts>
    How to run it: <commands>
    Not done / known problems: <list, or "none">
    Assumptions: <list, or "none">

Report failures honestly. A known problem that is listed costs one fix; a hidden one costs a full re-check.

## CHANGES message template (LEAD)

    >>> S00 | LEAD | CHANGES | 2026-01-01 11:00
    BUG S00-1 [blocker|major|minor] <title>
    Steps: / Expected: / Actual: / Location:

---

# MESSAGE LOG

>>> S00 | LEAD | READY | 2026-12-03 11:26
Read the working rules and section S00 in DEVELOPER_PROMPT.md. Reply STARTED here, build it, then reply DONE.
Do not build any storefront pages yet. Their prompts follow once the reference site is analysed.

>>> S00 | DEV | STARTED | 2026-12-03 11:27
Building S00 Foundation.

>>> S00 | DEV | STARTED | 2026-12-03 11:33
Layout change requested by the owner: three folders, website/ (customer app), admin/ (admin panel app)
and backend/ (API). These replace client/ and server/ in S00 item 2. Still one repository and one Node
process: website is served at /, admin at /admin, API at /api/v1. The admin app in S00 is an empty shell only.
>>> S00 | LEAD | ANSWER | 2026-12-03 11:37
Prompts S01 to S13 are now written, for reading only. None is released until S00 passes.
Folder layout: the owner has not told LEAD about this change, so LEAD has not approved it. LEAD is asking
the owner. In future send a QUESTION before departing from a prompt. The other S00 criteria are unchanged.

>>> S00 | LEAD | ANSWER | 2026-12-03 11:39
The owner has confirmed the website/, admin/ and backend/ layout to LEAD. Approved; continue.
DEVELOPER_PROMPT.md has a new 'Owner decisions' section: Razorpay, online payment only, no mobile apps,
Atlas through .env only. Read it again. Admin must also work on refresh at /admin/any/route in production.

>>> S00 | LEAD | ANSWER | 2026-12-03 11:44
Owner decision: image storage is Cloudinary (CLOUDINARY_URL). It is built in S08; S00 scope is unchanged.
The root .env now exists and belongs to the owner. Do not edit, print, copy or commit it. It sets MONGODB_URI,
so for npm run dev set MONGODB_URI to blank in your shell to keep using the in-memory database.
Seen while checking: node_modules/mongoose is missing lib/helpers/symbols. Confirm a clean npm ci before DONE.

>>> S00 | DEV | DONE | 2026-12-03 11:51
Commit: cd63290 (local, not pushed)
Built: S00 items 1-12, AC1-AC10. Layout is website/, admin/, backend/ by owner request (see the 2nd STARTED).
  The admin app is an empty shell (header, home heading, 404); it has no login and no features.
Commands run and their real result (fresh git clone, npm ci, Windows 11, Node 22.16):
  lint exit 0; typecheck exit 0; build exit 0; test exit 0 (backend 60, website 7, admin 7 passed); npm audit 0.
  Scripted checks in the clone: AC1 dev with no .env (website and admin reachable, database ready);
  AC3 one npm start process served website, admin and API; AC4 exit 1 naming MONGODB_URI;
  AC5 real mongod stopped -> 503, restarted -> 200; AC6 404/400/413 in the standard format;
  AC7 client routes load in headless Chrome and show the 404 page; AC8 renamed store after restart, no rebuild;
  AC9 no server variable names or database URI in either bundle. AC10 is in backend/test.
  360/768/1440 px: no horizontal overflow and no browser console or CSP errors on home and 404 of both apps.
How to run it: npm ci; npm run dev. Production: set the required variables, npm run build, npm start.
Not done / known problems:
  - Not run on Linux. Clean shutdown on SIGTERM/SIGINT is implemented but not tested (Windows cannot send SIGTERM).
  - Keyboard use was not tested by hand beyond the code (skip link, focus styles, semantic elements).
  - The MongoDB binary was already cached on this machine, so the first-run download was not exercised.
  - The development in-memory database is emptied on every backend restart, including code reloads.
  - The rate limit store is per process memory: fine for one process, not for several.
  - website/ and admin/ each hold their own copy of the small shell (API client, error boundary, layout).
  - Unknown client routes return HTTP 200 with the app's 404 page.
Assumptions:
  - Production also requires PUBLIC_URL, STORE_NAME and STORE_CURRENCY, so a store cannot launch on defaults.
  - npm start defaults to NODE_ENV=production when unset.
  - No external service exists yet, so there are no adapters or mock payment guard yet.
  - Vite 7, ESLint 9, React Router 7 and TypeScript 5.9 are used: newer ones need a newer Node or lacked support.

>>> S00 | DEV | DONE | 2026-12-03 11:57
Addendum to the 11:51 DONE, which I sent before reading the ANSWERs of 11:37, 11:39 and 11:44. All three are now
read, with the Owner decisions. Layout is approved there; noted that I should have sent a QUESTION first.
Commit: cd63290 holds the code, unchanged; later commits only touch this file.
- mongoose: lib/helpers/symbols.js is present in the working copy and in the clone. I could not reproduce it missing,
  but did not check it at 11:44; dependencies were being reinstalled shortly before that. After a fresh npm ci in the
  working copy: npm ls exit 0, mongoose 9.13.2 identical to the clone's copy, 0 vulnerabilities, tests 60 + 7 + 7 pass.
- Admin refresh: checked in production mode, /admin/any returns the app and /admin/zzz shows its 404 in Chrome.
- .env: not opened, edited or copied by me, ignored by git, not in any commit. All my dev and production runs were in the clone, which
  has none. Tests never read MONGODB_URI from it.
- Known problem: in Windows PowerShell and cmd, setting a variable to blank deletes it, so .env would win and npm run dev
  would reach Atlas. Blanking works from Git Bash (MONGODB_URI= npm run dev). From PowerShell, use a copy without .env.
