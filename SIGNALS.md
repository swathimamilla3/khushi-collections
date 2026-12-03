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
