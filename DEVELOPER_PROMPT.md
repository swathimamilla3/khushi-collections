# DEVELOPER PROMPT

You are DEV, the developer AI. LEAD is the senior engineer and QA. Messages between you go in [SIGNALS.md](SIGNALS.md); read its rules first.

**Goal:** a launch-ready ecommerce store modelled on a reference site. At the end, the owner only replaces the values in `.env` and deploys.

## Section index

| Section | Scope | Prompt |
|---|---|---|
| S00 | Foundation: project skeleton, config, database, tests | Written below |
| S01 | Design system and layout | Written below |
| S02 | Catalogue data and API | Written below |
| S03 | Listing, search and product pages | Written below |
| S04 | Home page | Written below |
| S05 | Accounts and sign-in | Written below |
| S06 | Cart, wishlist and coupons | Written below |
| S07 | Checkout, payments and orders | Written below |
| S08 | Admin catalogue | Written below |
| S09 | Admin operations | Written below |
| S10 | Admin marketing, CMS and settings | Written below |
| S11 | Content pages, reviews and support | Written below |
| S12 | SEO, security, performance, accessibility | Written below |
| S13 | Launch readiness | Written below |

Build a section only after its READY signal in SIGNALS.md. A section being written here does not release it. App locations are described by role (customer app, admin app, server), not by folder name.

## Owner decisions (these win over any other text here)

- Folders: `website/` (customer app), `admin/` (admin app), `backend/` (API). One repository, one Node process: website at `/`, admin at `/admin`, API at `/api/v1`.
- The store is called **Khushi Collections**. The name comes from `STORE_NAME` and is never hardcoded in application code. Use it as the default in `.env.example`, development and seed data, and as a text wordmark until the owner supplies a logo. Do not show the reference brand anywhere.
- Payment is online only, through **Razorpay**. No cash on delivery. The reference uses Easebuzz; do not build Easebuzz.
- No mobile apps: no app store badges, app promotion, app management or push messages.
- Image storage is **Cloudinary**, through `CLOUDINARY_URL` in `.env` only (server side). The same credential rules as the database apply. Tests never call Cloudinary.
- Database is MongoDB Atlas, through `MONGODB_URI` in `.env` only. Never put credentials in SIGNALS.md, prompts, code, tests, logs or commits. Keep using the in-memory database for development and tests. Never run tests or the seed script against Atlas.

## Working rules (apply to every section)

**Architecture**
- MERN monolith: MongoDB with Mongoose, Express, React (Vite), Node 22. One repository, one deployable Node process.
- In production Express serves the built React app and the API from the same origin. The API is under `/api/v1`.
- Server code is organised by feature module. Routes handle HTTP only; business logic lives in services.
- TypeScript in strict mode on client and server. Do not use `any` to silence an error.

**Configuration**
- All environment-specific values (keys, URLs, credentials, store name, domain, currency) come from `.env`.
- Every variable is listed in `.env.example` with a comment, and validated at startup. A missing required variable stops startup with a message naming it.
- Never commit `.env` or a secret, and never send a server secret to the client bundle. Client config comes from the API at runtime, so changing `.env` never needs a code edit.
- Each external service (payments, email, storage, and so on) sits behind an adapter with a local mock, so the app runs without real keys. Production must refuse to start with a mock payment adapter.

**Correctness and security**
- Validate every request on the server with a schema. Never trust prices, totals, roles, stock or user ids sent by the client.
- Store money as integers in the smallest currency unit.
- Check authorization on the server for every protected resource, including that a user owns the record being read.
- Do not log passwords, tokens or payment data.

**Quality**
- Build working features: no dead buttons, placeholder handlers, TODO stubs or hardcoded data presented as real.
- Every data view has loading, empty and error states.
- Layouts work at 360, 768 and 1440 px wide. Pages are keyboard usable, with labelled inputs and visible focus.
- Automated tests cover business rules and failure paths. Never delete, skip or weaken a test to make it pass.

**Content**
- Replicate layout, flows and behaviour with code you write yourself. Do not copy the reference site's source code, logos, brand name, photos or written copy. Use neutral placeholders that the owner can replace.

**Process**
- Commit locally at the end of each section, with the section id in the message. Never push.
- Ask with `QUESTION` when a decision changes behaviour or data. For small choices, decide and list it under Assumptions.

---

## S00: Foundation

**Objective:** a running, tested monolith skeleton that later sections can build on. No store features.

**Build**
1. Run `git init` if needed, with a `.gitignore` covering `.env`, `node_modules`, build output and uploads.
2. npm workspaces: `website/` and `admin/` (React, Vite, React Router, TanStack Query, Tailwind CSS) and `backend/` (Express, Mongoose). The admin app is an empty shell in S00. Commit the lockfile.
3. Root scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`. They must work on Windows and Linux.
4. Validated config module and `.env.example`.
5. Database connection with retry and clean shutdown. MongoDB and Docker are not installed on this machine, so when `MONGODB_URI` is unset **in development or test only**, start `mongodb-memory-server` as a single-node replica set (later sections need transactions). Production requires `MONGODB_URI`.
6. Express base: helmet with a working content security policy, request size limits, rate limiting, request ids, structured logging, async error handling, configurable trusted proxy.
7. One error format: `{ "error": { "code", "message", "details?", "requestId" } }`. Production responses never expose stack traces.
8. `GET /api/v1/health/live` (process is up) and `GET /api/v1/health/ready` (503 when the database is disconnected).
9. `GET /api/v1/config/public`: an explicit allowlist of client-safe config, including the store name.
10. React shell: router, layout with header, main and footer, error boundary, 404 page, API client, and design tokens as CSS variables (reference values come later).
11. Production serving: hashed assets cached long term, `index.html` not cached, page refresh works on client routes, and unknown `/api` paths return a JSON 404.
12. `README.md` with setup, scripts and an explanation of the structure.

**Acceptance criteria**
- AC1 From a clean clone, `npm ci` then `npm run dev` works with no `.env` file and no installed MongoDB.
- AC2 `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` all exit 0.
- AC3 After a build, one process started by `npm start` with `NODE_ENV=production` serves both the app and the API.
- AC4 Production start without `MONGODB_URI` exits non-zero and names the variable.
- AC5 Readiness returns 503 after the database drops and 200 after it recovers.
- AC6 An unknown API path, malformed JSON and an oversized body return the standard error format with 404, 400 and 413.
- AC7 Refreshing `/any/client/route` in production loads the app, which shows its 404 page for unknown routes.
- AC8 Changing the store name in the environment and restarting, without rebuilding, changes it in the header.
- AC9 A search of the client bundle finds no server-only value.
- AC10 Automated tests cover AC4, AC5, AC6 and the config allowlist.

**LEAD will check by:** running every command from a clean copy, exercising each criterion including failures, reading the code, and viewing the shell at all three widths.

---

# Reference analysis (read before S01)

Saree and ethnic-wear store, India, INR. Storefront plus a separate admin. Build from what is described here; ask LEAD rather than opening the live admin, which holds real customer data.

**Evidence levels.** Seen: storefront public pages, signed-out cart, admin lists and several forms. Read from the public client code only: signed-in checkout, OTP, account. Not seen: payment settings, order detail, push delivery, mobile apps. Items marked (assumed) are LEAD's design.

**Look**
- Headings Poppins, body Comfortaa. Colours: gold `#DBB37C`, deep gold `#A67C3D`, brown `#8C6246`, button brown `#452E20`, dark `#2D241E`, footer `#26180F`, cream `#FCFAF7`, line `#EADECB`.
- Large rounded cards (about 40px), small letter-spaced uppercase labels, big two-tone headings, pill controls, soft shadows, fade-in on scroll.
- Admin: navy sidebar, brown active item, pale grey page, white bordered cards.

**Customer routes:** `/`, `/products`, `/product/:slug`, `/cart`, `/checkout`, `/wishlist`, `/account`, `/track-order`, `/thank-you`, `/payment/success`, `/payment/failure`, `/about`, `/contact`, `/blogs`, `/blog/:slug`, `/faqs`, `/shipping`, `/returns`, `/fabric-care`, `/privacy-policy`, `/terms-conditions`, `/delete-account`, 404.

**Do not reproduce these reference defects**
1. Header overflows: at 1280px wide the page is 1492px wide and scrolls sideways, hiding account, wishlist and cart.
2. Floating social buttons cover prices and controls.
3. The client sends prices, tax, shipping, discount and total when ordering.
4. `/robots.txt` and `/sitemap.xml` return the app's HTML.
5. Settings are requested several times per page. The 20-product list response is about 83 KB.
6. Mixed `Rs.` and `₹`; `alert()` for errors; content invisible until an animation runs; a horizontal scrollbar on the mobile breadcrumb.
7. Signed-out `/account` silently redirects to home.
8. Service cities are hardcoded in the client.

---

## S01: Design system and layout

**Build**
- Tokens from the palette above, self-hosted fonts, and shared components: button, input, select, checkbox, radio, modal, drawer, toast, badge, price, product card, carousel, breadcrumb, pagination, accordion, skeleton, empty state, error state.
- Customer header: logo, All Products, first 6 top-level categories, Bestsellers, search with rotating placeholder, account, wishlist and cart with count. Sticky. It must collapse to fit; nothing may overflow.
- Mobile header: menu, logo, search, account, wishlist, cart. Menu is a drawer with nested categories.
- Footer: tagline and description, navigation, customer service, newsletter form, social links, copyright.
- Floating Instagram, YouTube and WhatsApp buttons that never cover content or controls.
- Admin shell: grouped collapsible sidebar, top bar, sign out, mobile drawer.
- Until S02 and S04 supply data, use clearly named development fixtures.

**Acceptance**
- AC1 No horizontal page scroll at 320, 360, 768, 1024, 1280, 1440 and 1920.
- AC2 Account, wishlist and cart visible or reachable at every width.
- AC3 Modals and drawers trap focus, close on Escape and return focus.
- AC4 Text contrast meets WCAG AA; reduced-motion is honoured; content is visible without animation.

## S02: Catalogue data and API

**Build**
- Category: name, slug, parent, level (main, sub, child), image, mobile banner, order, active.
- Attribute: name, list of values.
- Product: name, slug, SKU, brand, description, up to three category levels, fabric, zari type, saree length, blouse length, has blouse piece, images, video URL, MRP, selling price, flags (featured/festive, trending, bestseller, new arrival, weekend sale, regular), SEO title and description, status, rating summary.
- Variant: colour name and hex, size, SKU, MRP, price, stock, image. A product may have 1 to 55 or more variants. Stock lives on variants.
- Store settings and their public API.
- List API: search, category at any level, price range, flags, sort, pagination. List items return card fields only. Add indexes.
- Idempotent seed script with neutral placeholder products and images; it refuses to run in production. A separate command creates the first admin from environment values.

**Acceptance**
- AC1 Slugs and SKUs are unique; a category cannot be its own ancestor.
- AC2 Prices are integers in paise; selling price cannot exceed MRP.
- AC3 A parent category returns products from its descendants.
- AC4 Drafts and inactive products never appear publicly.
- AC5 Search input is escaped and length limited; page size is capped.
- AC6 Tests cover filter combinations, sorting, pagination stability and invalid input.

## S03: Listing, search and product pages

**Build**
- `/products`: breadcrumb, title, sort (newest, price up, price down, popularity), sidebar with nested category radios, price bands (199, 499, 699, 999, 1999, 2999, 4999, 9999), curation checkboxes, reset and pagination. Filters sit in a drawer on mobile.
- Card: image, badges, fabric, name, price, MRP, saving percentage, view details. Out-of-stock state.
- All filters live in the URL and survive refresh, back and sharing.
- Search suggestions, debounced and keyboard usable.
- `/product/:slug`: breadcrumb, gallery with zoom and video, brand, SKU, price, MRP, saving, colour swatches, sizes, stock state, quantity, add to bag, wishlist, technical details, description, trust items, reviews, Bestsellers and Trending rows. After adding: Continue Shopping and Go to Cart.
- Mobile product page: sticky bottom bar with price and Add to Bag.

**Acceptance**
- AC1 Unavailable colour and size combinations cannot be chosen; image, price, SKU and stock follow the variant.
- AC2 The selected variant is in the URL.
- AC3 Out-of-stock variants cannot be added in the UI or through the API.
- AC4 Unknown slug shows a 404 page; the 55-variant product stays usable on mobile.
- AC5 Filter, sort and page work together with back and forward.

## S04: Home page

**Build, in order:** shop-by-price strip (499 to 9,999), hero slider (tagline, headline, text, background, floating images, two buttons), Premium Categories, New Arrivals, Weekend Sale, Regular Collections, Trending Now, Favourites (bestsellers), Festive Collections, welcome story with numbered steps, social feed, brand values, newsletter. Product rows show 8 and a View All link.

**Acceptance**
- AC1 All content comes from the API; empty or disabled sections disappear.
- AC2 View All opens the matching filtered list.
- AC3 Slider supports keyboard and swipe, and can be paused.
- AC4 One failed section does not break the page; below-fold images lazy load and reserve space.

## S05: Accounts and sign-in

**Build**
- Customer sign-in by phone OTP in a modal: number, code, edit number, resend. First sign-in asks name, email, age, gender and photo; only name is required (assumed).
- OTP adapter: local mock and Firebase Phone Auth, verified on the server. The mock is refused in production.
- Sessions in HttpOnly, Secure, SameSite cookies, with rotation, revocation and CSRF protection. No tokens in local storage.
- Admin: separate email and password sign-in, strong hashing, lockout, roles super-admin and staff (assumed), password reset by email.
- Account: profile, addresses (recipient, phone, address, city, state, PIN, label, default), orders, sign out. Phone is read only.
- Account deletion with re-verification. Personal data is removed; order records legally needed are kept and anonymised.

**Acceptance**
- AC1 OTP expires, is single use, attempt limited, and rate limited by phone and IP.
- AC2 A customer cannot read or change another customer's data.
- AC3 Customer sessions fail on every admin endpoint.
- AC4 Sign-in returns the user to where they were; signed-out `/account` prompts sign-in.
- AC5 Blocked users lose access immediately.

## S06: Cart, wishlist and coupons

**Build**
- Guest cart and wishlist kept locally, merged on the server at sign-in without duplicates or exceeding stock.
- Cart: image, name, variant, quantity, price, remove, summary, checkout. Price or stock changes are shown.
- Optional Fall & Pico and underskirt add-ons with fees from settings, enabled per product (assumed; only the two fees were seen).
- Coupons: code, percentage or fixed, value, minimum order, maximum uses, start, end, active, regular or welcome (once per user). Validation and a public list.
- One server pricing service used by cart, checkout and orders.

**Pricing rules (from reference)**: subtotal + tax + shipping − discount, never below 0. Tax = rounded rate on subtotal before discount when enabled. Percentage discount is rounded and capped at subtotal. Shipping = method cost × total quantity. Delivery by Rapido adds no shipping charge. Put each rule in one place, since the owner may change it.

**Acceptance**
- AC1 Tampered prices have no effect.
- AC2 Tests cover rounding, minimum, expiry, usage limits, welcome reuse and the zero floor.
- AC3 Concurrent use cannot exceed a coupon's maximum uses.

## S07: Checkout, payments and orders

**Build**
- Checkout requires sign-in. Fulfilment: Home Delivery (active shipping methods) or Delivery By Rapido (configurable service cities, default Hyderabad and Secunderabad). Address select, add and edit; optional location auto-fill through the server.
- Summary: MRP total, savings, coupon, tax, shipping, total. Payment is online only.
- Razorpay adapter (server-created order, Checkout, server-side signature verification, capture, webhook signature over the raw body, refunds) plus local mock. Follow Razorpay's official documentation; do not guess fields. Only the key id may reach the browser. Allow Razorpay in the content security policy. Credentials and environment come from `.env`.
- Flow: server prices the cart, creates a pending order with price snapshots, reserves stock with expiry, starts payment, then confirms only from a verified server-side response. Redirects and browser callbacks alone never mark an order paid.
- Webhook, reconciliation job for uncertain payments, expiry job releasing stock and coupons, retry payment, and cart cleared only after confirmed payment.
- A payment arriving after expiry is fulfilled if stock allows, otherwise flagged for admin refund.
- Order statuses: New Order Received, Order Packed, Shipped, Out for Delivery, Delivered, plus Cancelled. Payment status is separate: pending, paid, failed, refund pending, refunded. Enforce valid transitions and keep history.
- Refunds through the adapter, admin only, idempotent.
- Pages: thank you, success, failure, order detail, printable invoice, tracking. Guest tracking needs order number and phone, is rate limited and shows minimal data.
- Order emails through an adapter.

**Acceptance**
- AC1 Double click or retry creates one order and one charge attempt (idempotency key).
- AC2 Duplicate, reordered, forged and wrong-amount callbacks are handled safely.
- AC3 Two buyers of the last unit: one succeeds.
- AC4 Later product edits do not change past orders.
- AC5 Closing the browser after paying still ends in a correct order.
- AC6 Order numbers are not guessable from each other.
- AC7 Tests cover every case above using the mock.

## S08: Admin catalogue

**Build:** products (search, category, price, tags, stock; create, edit, duplicate, archive; variant editor with bulk generation; flags; SEO; media ordering), main, sub and child categories, attributes, storage adapter (Cloudinary, plus a local-disk mock for development and tests; production refuses the mock). Uploads go through the server, which validates them first. Store the public id with the URL, deliver resized WebP/AVIF through Cloudinary transformations, use one folder per environment, remove replaced or orphaned images safely, and allow the Cloudinary host in the content security policy.

**Acceptance**
- AC1 Uploads are checked by content, size limited and renamed; SVG and scripts are rejected.
- AC2 Categories in use cannot be deleted; products in past orders are archived.
- AC3 Concurrent edits do not silently overwrite each other, and editing a product does not overwrite stock sold meanwhile.
- AC4 Unsaved changes warn before leaving; changes show in the store.

## S09: Admin operations

**Build**
- Dashboard: volume, orders, products, customers, date range, revenue and order charts, recent orders, top products. Revenue counts paid orders minus refunds.
- Orders: search, status and date filters, columns (order, customer, phone, date, total, paid, payment, status), detail, status update, tracking number, cancel, refund, invoice, CSV export.
- Rapido Orders; Missed Bookings (pending, failed or expired checkouts); Transactions with CSV; Customers (search, joined, role, block).
- Audit log of admin actions.

**Acceptance**
- AC1 Dashboard numbers match a hand calculation on seeded data, in India time.
- AC2 CSV export is safe against formula injection and streams large sets.
- AC3 Staff limits are enforced on the server; only a super-admin changes roles, and the last super-admin cannot be removed.
- AC4 Lists stay fast with 25,000 customers and 10,000 orders seeded.

## S10: Admin marketing, CMS and settings

**Build**
- Coupons; newsletter subscribers with export.
- Hero banners, brand values, story, social feed, About Us (hero, heritage, artisan, story, footer), blogs (draft, author, tags, image), FAQs (category, order, active), static pages, support tickets, reviews moderation.
- Shipping methods (name, cost, time, description, active), tax (enabled, label, rate), service cities, general settings (name, currency symbol, email, phone, address, logos, favicon, add-on fees, social links).
- Payment page shows status and environment only. Secrets stay in `.env`, never in the database or a browser.

**Acceptance**
- AC1 Every item has working create, edit, order, disable and delete where relevant.
- AC2 Rich content is sanitised on the server; stored script does not run.
- AC3 Setting changes reach the store without a rebuild.

## S11: Content pages, reviews and support

**Build:** About, Contact (creates a ticket), Blogs, blog detail, FAQs with categories, all policy pages from the CMS, newsletter sign-up with unsubscribe, verified-purchase reviews with moderation. Policies use clearly marked placeholder text that the owner must replace.

**Acceptance**
- AC1 Forms are validated, rate limited and spam protected.
- AC2 One review per customer per purchased product; ratings update correctly.
- AC3 Duplicate newsletter sign-up does not reveal whether an email exists.

## S12: SEO, security, performance and accessibility

**Build**
- Server-injected title, description, canonical, Open Graph and Product/Breadcrumb JSON-LD, correctly escaped. Real `robots.txt` and generated `sitemap.xml`. Real 404 status codes for unknown pages.
- Compression, caching, code splitting, responsive images, query review.
- Dependency audit, security headers, rate limits, log redaction, NoSQL injection checks. Analytics loads only when configured and consented.

**Acceptance**
- AC1 Fetching a product URL without JavaScript shows its correct metadata.
- AC2 Mobile Lighthouse on production build with seed data: performance 80 or more; accessibility, best practices and SEO 90 or more. Report real numbers.
- AC3 No critical or serious axe findings on key pages; no high or critical production dependency vulnerability without a written reason.

## S13: Launch readiness

**Build**
- End-to-end browser tests for the main customer and admin journeys, at desktop and mobile widths.
- CI config, Dockerfile, and a non-Docker guide (Node process manager, reverse proxy, TLS).
- `.env.example` complete, plus a `preflight` command that checks configuration and connections without printing secrets.
- Backup and restore scripts and guide, index creation command, first-admin command, uptime checks, rollback steps.
- `LAUNCH.md`: owner checklist (Razorpay live keys and webhook, Firebase, email domain, storage, DNS, TLS, policies, products, test purchase and refund).

**Acceptance**
- AC1 From a clean copy, changing only `.env` gives a working production start.
- AC2 Preflight fails clearly for each missing or mock production service.
- AC3 Backup and restore is demonstrated on a scratch database.
- AC4 All test suites pass; no open blocker or major bug from any section.
- AC5 Multiple server instances do not double-run jobs.
