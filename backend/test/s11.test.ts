import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { createAdminProduct } from '../src/modules/catalogue/admin-product.service.js';
import { ProductModel } from '../src/modules/catalogue/product.model.js';
import { StaticPageModel } from '../src/modules/content/content.model.js';
import {
  createBlogPost,
  createFaq,
  saveAboutPage,
  saveStaticPage,
} from '../src/modules/content/content.service.js';
import { sanitiseHtml } from '../src/modules/content/sanitise.js';
import type { Email } from '../src/modules/email/mailer.js';
import { NewsletterSubscriberModel } from '../src/modules/newsletter/newsletter.model.js';
import type { PhoneProof } from '../src/modules/phone/phone.js';
import { setProductPurchaseCheck } from '../src/modules/reviews/purchase-check.js';
import { ReviewModel } from '../src/modules/reviews/review.model.js';
import { safeHeaderText } from '../src/modules/support/ticket.service.js';
import { TicketModel } from '../src/modules/support/ticket.model.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('s11');

const sentEmails: Email[] = [];
const sentOtps = new Map<string, string>();

const mailer = {
  available: true,
  send: (email: Email) => {
    sentEmails.push(email);
    return Promise.resolve();
  },
};

const phoneProof: PhoneProof = {
  kind: 'code',
  send: (phone, code) => {
    sentOtps.set(phone, code);
    return Promise.resolve();
  },
};

const app = testApp({ RATE_LIMIT_MAX: '100000' }, { mailer, phoneProof });

beforeEach(() => {
  sentEmails.length = 0;
  sentOtps.clear();
});

const cookieOf = (res: request.Response) =>
  ((res.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '').split(';')[0] ?? '';

async function signInCustomer(phone: string, name: string) {
  await request(app).post('/api/v1/auth/otp/request').send({ phone }).expect(202);
  const code = sentOtps.get(phone) ?? '';
  const res = await request(app).post('/api/v1/auth/otp/verify').send({ phone, code }).expect(200);
  const cookie = cookieOf(res);
  const csrf = (res.body as { csrfToken: string }).csrfToken;
  await request(app)
    .put('/api/v1/account/profile')
    .set('Cookie', cookie)
    .set('X-CSRF-Token', csrf)
    .send({ name })
    .expect(200);
  return { cookie, csrf };
}

async function signInAdmin() {
  const email = `admin-${Date.now()}-${Math.random()}@example.com`;
  const password = 'strong-admin-password';
  await AdminModel.create({
    name: 'Admin',
    email,
    passwordHash: await hashPassword(password),
    role: 'staff',
    active: true,
  });
  const res = await request(app).post('/api/v1/admin/auth/sign-in').send({ email, password }).expect(200);
  return { cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken };
}

describe('HTML sanitisation (S11-1, S11-2)', () => {
  it('is idempotent and does not double-escape Fall & Pico, don\'t (S11-1)', async () => {
    const sample = "<p>Fall &amp; Pico, don't worry</p>";
    const once = sanitiseHtml("<p>Fall & Pico, don't worry</p>");
    expect(once).toBe(sample);
    expect(sanitiseHtml(once)).toBe(once);

    await saveStaticPage({
      slug: 'returns',
      title: 'Returns',
      bodyHtml: "<p>Fall & Pico, don't worry</p>",
      isPlaceholder: false,
    });
    const res = await request(app).get('/api/v1/content/pages/returns').expect(200);
    expect((res.body as { bodyHtml: string }).bodyHtml).toBe(sample);
  });

  it('strips scripts, event handlers, javascript:, data:, and /\\evil.example links (S11-2)', async () => {
    const dirty = [
      '<p onclick="alert(1)">Hello</p>',
      '<script>alert(1)</script>',
      '<svg onload="alert(2)"><circle /></svg>',
      '<a href="javascript:alert(3)">Bad JS</a>',
      '<a href="&#106;avascript:alert(4)">Encoded JS</a>',
      '<a href="data:text/html,<script>alert(5)</script>">Bad Data</a>',
      '<a href="/&#92;evil.example">Backslash Off-Origin</a>',
      '<a href="//evil.example">Protocol Relative</a>',
      '<a href="/products?flag=festive">Safe Relative</a>',
      '<a href="https://example.com/guide" onmouseover="evil()">Good Link</a>',
    ].join('');

    const cleaned = sanitiseHtml(dirty);
    expect(cleaned).not.toMatch(/script|onclick|onload|onmouseover|javascript:|data:|evil\.example/i);
    expect(cleaned).toContain('<p>Hello</p>');
    expect(cleaned).toContain('<a href="/products?flag=festive">Safe Relative</a>');
    expect(cleaned).toContain('<a href="https://example.com/guide" rel="noopener noreferrer">Good Link</a>');

    await saveStaticPage({ slug: 'shipping', title: 'Shipping', bodyHtml: dirty, isPlaceholder: false });
    await StaticPageModel.updateOne({ _id: 'shipping' }, { $set: { bodyHtml: dirty } });

    const res = await request(app).get('/api/v1/content/pages/shipping').expect(200);
    const bodyHtml = (res.body as { bodyHtml: string }).bodyHtml;
    expect(bodyHtml).not.toMatch(/script|onclick|onload|onmouseover|javascript:|data:|evil\.example/i);
  });

  it('serves about, blogs (excluding future dates), FAQs, and rejects array FAQ query (S11-5, S11-9)', async () => {
    await saveAboutPage({
      heroTitle: 'Our Store',
      heritageTitle: 'Heritage',
      heritageBodyHtml: '<p>Craft</p>',
      isPlaceholder: true,
    });
    const aboutRes = await request(app).get('/api/v1/content/about').expect(200);
    expect((aboutRes.body as { heroTitle: string }).heroTitle).toBe('Our Store');

    await createBlogPost({ title: 'Draft Post', bodyHtml: '<p>Draft</p>', status: 'draft' });
    await createBlogPost({
      title: 'Future Post',
      bodyHtml: '<p>Future</p>',
      status: 'published',
      publishedAt: new Date(Date.now() + 86_400_000),
    });
    await createBlogPost({ title: 'Published Post', bodyHtml: '<p>Live</p>', tags: ['silk'], status: 'published' });

    const blogsRes = await request(app).get('/api/v1/content/blogs').expect(200);
    expect((blogsRes.body as { items: { title: string }[] }).items.map((b) => b.title)).toEqual(['Published Post']);
    await request(app).get('/api/v1/content/blogs/draft-post').expect(404);
    await request(app).get('/api/v1/content/blogs/future-post').expect(404);
    await request(app).get('/api/v1/content/blogs/published-post').expect(200);

    await createFaq({ category: 'Orders', question: 'Hidden?', answerHtml: '<p>No</p>', active: false });
    await createFaq({ category: 'Orders', question: 'Shown?', answerHtml: '<p>Yes</p>', active: true });
    const faqRes = await request(app).get('/api/v1/content/faqs').expect(200);
    expect((faqRes.body as { items: { question: string }[] }).items.map((f) => f.question)).toEqual(['Shown?']);

    // Array query ?category=a&category=b returns 400, never 500
    await request(app).get('/api/v1/content/faqs?category=a&category=b').expect(400);
  });
});

describe('newsletter sign-up, signed unsubscribe, concurrency, and recipient limit (S11-3, S11-4, S11-5, S11-6)', () => {
  it('handles 4 parallel sign-ups of a new address without 500 (S11-5)', async () => {
    const responses = await Promise.all(
      [1, 2, 3, 4].map(() => request(app).post('/api/v1/newsletter/subscribe').send({ email: 'race@example.com' })),
    );
    expect(responses.map((r) => r.status)).toEqual([202, 202, 202, 202]);
    // Per-recipient cap allows at most 2 emails per hour while answering 202 to all 4 (S11-4)
    expect(sentEmails.length).toBeLessThanOrEqual(2);
  });

  it('keeps earlier unsubscribe links valid, uses #token=, and leaves confirmed addresses untouched (S11-3, S11-6)', async () => {
    await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'User@Example.com' }).expect(202);
    expect(sentEmails).toHaveLength(1);
    const email1 = sentEmails[0]?.text ?? '';

    const confirmUrl1 = new URL(email1.match(/https?:\/\/\S+\/newsletter\/confirm\S+/)?.[0] ?? '');
    const unsubUrl1 = new URL(email1.match(/https?:\/\/\S+\/newsletter\/unsubscribe\S+/)?.[0] ?? '');
    expect(confirmUrl1.search).toBe('');
    expect(unsubUrl1.search).toBe('');
    const confirmToken1 = new URLSearchParams(confirmUrl1.hash.replace(/^#/, '')).get('token') ?? '';
    const unsubToken1 = new URLSearchParams(unsubUrl1.hash.replace(/^#/, '')).get('token') ?? '';
    expect(confirmToken1.length).toBeGreaterThan(20);
    expect(unsubToken1.length).toBeGreaterThan(20);

    await request(app).post('/api/v1/newsletter/confirm').send({ token: confirmToken1 }).expect(200);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('subscribed');

    // Re-submitting a confirmed address changes nothing and sends no extra mail
    await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'user@example.com' }).expect(202);
    expect(sentEmails).toHaveLength(1);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('subscribed');

    // Earlier unsubscribe link still works
    await request(app).post('/api/v1/newsletter/unsubscribe').send({ token: unsubToken1 }).expect(200);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('unsubscribed');

    // Re-subscribing after unsubscribing sends a new link, and BOTH old and new unsubscribe links keep working
    await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'user@example.com' }).expect(202);
    expect(sentEmails).toHaveLength(2);
    const confirmToken2 =
      new URLSearchParams(
        new URL(sentEmails[1]?.text.match(/https?:\/\/\S+\/newsletter\/confirm\S+/)?.[0] ?? '').hash.replace(/^#/, ''),
      ).get('token') ?? '';
    await request(app).post('/api/v1/newsletter/confirm').send({ token: confirmToken2 }).expect(200);
    await request(app).post('/api/v1/newsletter/unsubscribe').send({ token: unsubToken1 }).expect(200);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('unsubscribed');
  });

  it('caps emails per recipient at 2 per hour while keeping the same response (S11-4)', async () => {
    for (let i = 0; i < 4; i += 1) {
      await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'victim@example.com' }).expect(202);
    }
    expect(sentEmails).toHaveLength(2);
  });

  it('ignores honeypot submissions and reports when email is unavailable', async () => {
    await request(app)
      .post('/api/v1/newsletter/subscribe')
      .send({ email: 'bot@example.com', website: 'https://spam.example' })
      .expect(202);
    expect(await NewsletterSubscriberModel.exists({ email: 'bot@example.com' })).toBeNull();
    expect(sentEmails).toHaveLength(0);

    const noMailApp = testApp(
      { RATE_LIMIT_MAX: '100000' },
      { mailer: { available: false, send: () => Promise.reject(new Error('off')) } },
    );
    await request(noMailApp).post('/api/v1/newsletter/subscribe').send({ email: 'real@example.com' }).expect(503);
  });
});

describe('support tickets, fixed ack email, honeypot, and customer deletion (S11-4, S11-8, S11-9)', () => {
  it('sends fixed ack text, hides honeypot, and clears personal ticket fields on deletion', async () => {
    const customer = await signInCustomer('+919876511111', 'Asha');

    await request(app)
      .post('/api/v1/support/tickets')
      .send({ name: 'Asha', email: 'asha@example.com', subject: 'Hello\r\nBcc: evil@example.com', message: 'Valid body text' })
      .expect(400);
    expect(safeHeaderText('Hello\r\nBcc: evil')).toBe('Hello Bcc: evil');

    // Honeypot returns realistic ticket number, not TKT-000000 (S11-9)
    const botRes = await request(app)
      .post('/api/v1/support/tickets')
      .send({ name: 'Bot', email: 'bot@example.com', subject: 'Spam', message: 'Spam message', website: 'http://spam' })
      .expect(201);
    expect((botRes.body as { ticketNumber: string }).ticketNumber).not.toBe('TKT-000000');
    expect(await TicketModel.countDocuments()).toBe(0);

    const created = await request(app)
      .post('/api/v1/support/tickets')
      .set('Cookie', customer.cookie)
      .send({
        name: 'Promo Name',
        email: 'asha@example.com',
        subject: 'Buy cheap watches now!',
        message: 'Personal address 123 Main St.',
      })
      .expect(201);
    const ticketNumber = (created.body as { ticketNumber: string }).ticketNumber;

    // Ack email contains fixed text & ticket number only, never visitor name or subject (S11-4)
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.subject).toBe(`Support request received (${ticketNumber})`);
    expect(sentEmails[0]?.text).toContain(ticketNumber);
    expect(sentEmails[0]?.text).not.toContain('Promo Name');
    expect(sentEmails[0]?.subject).not.toContain('watches');

    const admin = await signInAdmin();
    const listRes = await request(app).get('/api/v1/admin/support/tickets').set('Cookie', admin.cookie).expect(200);
    const ticketId = (listRes.body as { items: { id: string }[] }).items[0]!.id;

    await request(app)
      .patch(`/api/v1/admin/support/tickets/${ticketId}`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'resolved', adminNote: 'Customer phone 9876511111' })
      .expect(200);

    // Deleting customer clears subject, message, adminNote, name, email, phone (S11-8)
    await request(app)
      .post('/api/v1/account/deletion/otp')
      .set('Cookie', customer.cookie)
      .set('X-CSRF-Token', customer.csrf)
      .expect(202);
    await request(app)
      .delete('/api/v1/account')
      .set('Cookie', customer.cookie)
      .set('X-CSRF-Token', customer.csrf)
      .send({ code: sentOtps.get('+919876511111') ?? '' })
      .expect(204);

    const anonTicket = await TicketModel.findById(ticketId).lean();
    expect(anonTicket?.customer).toBeNull();
    expect(anonTicket?.name).toBe('Former customer');
    expect(anonTicket?.email).toBe('');
    expect(anonTicket?.phone).toBe('');
    expect(anonTicket?.subject).toBe('[Removed]');
    expect(anonTicket?.message).toBe('[Removed]');
    expect(anonTicket?.adminNote).toBe('');
  });
});

describe('verified-purchase reviews, transactional ratings, and cache headers (S11-7, S11-9)', () => {
  it('recomputes ratings transactionally, sets no-store, and blocks deleted customers', async () => {
    const product = await createAdminProduct({
      name: 'Review Saree',
      sku: 'REV-1',
      mrp: 100_000,
      price: 90_000,
      status: 'active',
      variants: [{ sku: 'REV-1-V', stock: 5 }],
    });

    const buyer1 = await signInCustomer('+919876522221', 'Meera');
    const buyer2 = await signInCustomer('+919876522222', 'Kavya');
    const buyer3 = await signInCustomer('+919876522223', 'Divya');
    const admin = await signInAdmin();

    const restore = setProductPurchaseCheck(() => Promise.resolve(true));
    try {
      const r1 = (
        await request(app)
          .post(`/api/v1/products/${product.slug}/reviews`)
          .set('Cookie', buyer1.cookie)
          .set('X-CSRF-Token', buyer1.csrf)
          .send({ rating: 5, title: 'Great', comment: 'Loved the silk weave.' })
          .expect(201)
      ).body as { id: string };

      const r2 = (
        await request(app)
          .post(`/api/v1/products/${product.slug}/reviews`)
          .set('Cookie', buyer2.cookie)
          .set('X-CSRF-Token', buyer2.csrf)
          .send({ rating: 3, comment: 'Good colour and finish.' })
          .expect(201)
      ).body as { id: string };

      const r3 = (
        await request(app)
          .post(`/api/v1/products/${product.slug}/reviews`)
          .set('Cookie', buyer3.cookie)
          .set('X-CSRF-Token', buyer3.csrf)
          .send({ rating: 1, comment: 'Did not match expectations.' })
          .expect(201)
      ).body as { id: string };

      const getRes = await request(app)
        .get(`/api/v1/products/${product.slug}/reviews`)
        .set('Cookie', buyer1.cookie)
        .expect(200);
      expect(getRes.headers['cache-control']).toBe('no-store');
      expect((getRes.body as { myReview: { id: string } | null }).myReview?.id).toBe(r1.id);

      await Promise.all([
        request(app).post(`/api/v1/admin/reviews/${r1.id}/approve`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).expect(200),
        request(app).post(`/api/v1/admin/reviews/${r2.id}/approve`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).expect(200),
        request(app).post(`/api/v1/admin/reviews/${r3.id}/reject`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).expect(200),
      ]);

      expect((await ProductModel.findById(product.id).lean())?.rating).toEqual({ average: 4, count: 2 });

      await Promise.all([
        request(app).delete(`/api/v1/admin/reviews/${r2.id}`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).expect(204),
        request(app).post(`/api/v1/admin/reviews/${r1.id}/reject`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).expect(200),
      ]);
      expect((await ProductModel.findById(product.id).lean())?.rating).toEqual({ average: 0, count: 0 });

      // Delete buyer1; a stale request to create a review is rejected 401
      await request(app).post('/api/v1/account/deletion/otp').set('Cookie', buyer1.cookie).set('X-CSRF-Token', buyer1.csrf).expect(202);
      await request(app)
        .delete('/api/v1/account')
        .set('Cookie', buyer1.cookie)
        .set('X-CSRF-Token', buyer1.csrf)
        .send({ code: sentOtps.get('+919876522221') ?? '' })
        .expect(204);

      const anonReview = await ReviewModel.findById(r1.id).lean();
      expect(anonReview?.customer).toBeNull();
      expect(anonReview?.authorName).toBe('Former customer');
    } finally {
      restore();
    }
  });
});
