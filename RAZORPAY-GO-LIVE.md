# Switching Razorpay from Test to Live

**What this does:** makes the store charge real money instead of test payments.
**Where it is set:** on the server (Render environment variables) — **not** in the admin panel.
The admin panel shows the current mode (Settings → Payments) but, by design, cannot change the keys.

---

## How the store decides Test vs Live

The mode is decided by **one thing only** — the prefix of the Razorpay key id:

| Key id starts with | Admin panel shows | Money |
|---|---|---|
| `rzp_test_…` | **Environment: Test** | No real money moves — test cards only |
| `rzp_live_…` | **Environment: Live** | Real money |

Two safety rules are built in:
- A **live key (`rzp_live_…`) is accepted only when the server runs in production** (`NODE_ENV=production`). On a dev/test server it is rejected on startup.
- The store currency must be **INR**.

Right now the server is running a **`rzp_test_…`** key, which is why the panel says *Test* and your two orders (including the ₹1 one) were test transactions — no real money changed hands.

---

## What you need from the client's Razorpay account

The client must have a Razorpay account that is **KYC-activated for live payments** (Razorpay approves this; test mode works without it). From the Razorpay Dashboard, in **Live mode**:

1. **Settings → API Keys → Generate Live Key** → gives a **Key Id** (`rzp_live_…`) and a **Key Secret** (shown once — copy it).
2. **Settings → Webhooks → Add New Webhook** (see webhook step below) → you choose a **Webhook Secret**.

Keep all three values private. They go on the server, never in the code or the admin panel.

---

## Step 1 — Set the three environment variables on Render

In the Render dashboard → the web service → **Environment**, set:

| Variable | Value |
|---|---|
| `RAZORPAY_KEY_ID` | the live key id, `rzp_live_…` |
| `RAZORPAY_KEY_SECRET` | the live key secret |
| `RAZORPAY_WEBHOOK_SECRET` | the secret you set on the webhook (Step 2) |
| `NODE_ENV` | `production` (must already be this on the live service) |
| `STORE_CURRENCY` | `INR` |

Notes:
- `PAYMENT_PROVIDER` can stay **empty** — Razorpay is selected automatically once the three Razorpay values are set.
- Replacing the existing test values with the live ones is all that's needed; there is no separate on/off switch.

## Step 2 — Add the webhook in the Razorpay Dashboard (Live mode)

Razorpay must notify the store when a payment succeeds, fails, or is refunded.

- **Webhook URL:** `https://<your-live-domain>/api/v1/payments/webhook`
  (your `PUBLIC_URL` + `/api/v1/payments/webhook`)
- **Secret:** enter the same string you put in `RAZORPAY_WEBHOOK_SECRET`.
- **Active events:** `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, and the **refund** events (`refund.created`, `refund.processed`, `refund.failed`).

## Step 3 — Redeploy / restart

Render restarts the service when you save environment variables. If it doesn't, trigger **Manual Deploy → Deploy latest commit** (or **Restart**). The new keys are read at startup.

---

## Step 4 — Verify it went live

1. **Admin → Settings → Payments** should now read **Environment: Live**.
2. Place **one real low-value order** (e.g. the ₹1 test product) with a real card/UPI, then:
   - **Admin → Orders / Transactions** — the payment shows **Received**.
   - **Admin → Transactions** — refund that order to confirm refunds work end-to-end, and check the money returns.
3. The startup/preflight check will **no longer warn** "RAZORPAY_KEY_ID is a test key". If it still warns, the key is still a test key or the service didn't restart.

---

## Before handing a live store to shoppers — checklist

- [ ] `rzp_live_…` keys set on Render, service restarted
- [ ] Panel shows **Environment: Live**
- [ ] Webhook added in Razorpay **Live** mode, pointing at the live domain, secret matches
- [ ] One real test order placed and **refunded** successfully
- [ ] **Revert the ₹1 test price** on the Kanchipuram saree back to ₹599
- [ ] Publish the products you want visible (only 11 of 356 are currently live; the rest are Draft)

---

## Rolling back to Test

Put the `rzp_test_…` key id and its secret (and the test webhook secret) back into the same three variables and restart. The panel returns to **Environment: Test**.

---

### Quick reference — the only values that matter

```
RAZORPAY_KEY_ID        = rzp_live_xxxxxxxxxxxx   (rzp_test_… = test mode)
RAZORPAY_KEY_SECRET    = <live key secret>
RAZORPAY_WEBHOOK_SECRET= <matches the webhook in Razorpay>
NODE_ENV               = production               (required for live keys)
STORE_CURRENCY         = INR
Webhook URL            = https://<domain>/api/v1/payments/webhook
```
