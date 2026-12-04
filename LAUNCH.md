# Before opening the store

For the owner. `docs/DEPLOY.md` has the commands. Nothing in the code needs to be changed: all keys go into `.env`.
`npm run preflight` checks what can be checked without buying; it prints no secret.

## Services

- [ ] **MongoDB Atlas**: a database user for the store alone with the role `readWrite` on its database; the server's
  address in the network access list (not 0.0.0.0/0); the database name in `MONGODB_URI`, as in `...mongodb.net/store`
- [ ] **Razorpay**: business verification finished; live key into `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`
- [ ] **Razorpay webhook**: address `<PUBLIC_URL>/api/v1/payments/webhook`; a long random secret of its own into
  `RAZORPAY_WEBHOOK_SECRET`; events `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid` and all refund events
- [ ] **Razorpay capture**: automatic capture on
- [ ] **Firebase**: phone sign-in on; the store's domain under authorised domains; a billing plan (Blaze) for real messages; SMS region
  India only; the four `FIREBASE_` values
- [ ] **Email**: the sender's domain verified (SPF, DKIM, DMARC); `SMTP_URL` and `EMAIL_FROM`
- [ ] **Cloudinary**: `CLOUDINARY_URL`; strict transformations off or the store's sizes allowed
- [ ] Optional: `LOCATION_URL` for "use my location"

## Address

- [ ] DNS of the domain points to the server; HTTPS works and renews itself; http goes to https
- [ ] `PUBLIC_URL` is exactly the address customers see; `TRUST_PROXY` is the number of proxies
- [ ] `STORE_NAME` is the name customers should see; `STORE_CURRENCY=INR`

## Start

- [ ] `npm ci`, `npm run build`, `npm run create-indexes`, `npm run create-admin`; then remove `ADMIN_PASSWORD` from `.env`
- [ ] `npm run preflight` ends with "Ready to start."
- [ ] Uptime checks, nightly backup, and one restore tried into a database of another name

## Content, in the admin panel

- [ ] General settings: tagline, contact, address, social links, logos, favicon
- [ ] Every policy page and the About page: written and checked by someone who knows the law, "sample" switched off
- [ ] Tax settings, GST number where it applies; checked by your accountant
- [ ] Shipping methods, service cities, add-on fees
- [ ] Real products, with pictures that are yours, stock counted, prices checked
- [ ] Sample products, coupons, blogs, FAQs and home sections deleted or replaced
- [ ] The sample texts claim "over 140 weaving households", "12 to 28 days" of work, "Silk-mark certified", and name the blog authors
      "Meera Sundaram" and "Aarav Kulkarni": replace them with true statements. Claim Silk Mark only with a certificate
- [ ] Each person has an administrator account of their own; staff only where super-admin is not needed

## Try it with real money

- [ ] On a phone: sign in with a code, buy the cheapest product with a real card or UPI
- [ ] The order is in the admin panel as paid, the mail came, the stock went down, the payment is in the Razorpay dashboard
- [ ] Admin panel, Payment status: the last notice of Razorpay is of today
- [ ] Close the payment window once: the order is not paid and the stock comes back
- [ ] Cancel the order and refund it; the refund is in the Razorpay dashboard and its state comes back to the order
- [ ] Password reset of an administrator: the mail comes
- [ ] Contact form and newsletter: the mails come
- [ ] Share a product's link in WhatsApp: name and picture show

## After opening

- [ ] Submit `<PUBLIC_URL>/sitemap.xml` in Google Search Console
- [ ] Look at Transactions, Missed bookings and support tickets every day
