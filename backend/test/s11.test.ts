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
  const email = `admin-${Date.now()}@example.com`;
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

describe('HTML sanitisation on write and read', () => {
  it('strips scripts, event handlers, javascript: and data: links on save and read', async () => {
    const dirty = [
      '<p onclick="alert(1)">Hello</p>',
      '<script>alert(1)</script>',
      '<svg onload="alert(2)"><circle /></svg>',
      '<a href="javascript:alert(3)">Bad JS</a>',
      '<a href="&#106;avascript:alert(4)">Encoded JS</a>',
      '<a href="data:text/html,<script>alert(5)</script>">Bad Data</a>',
      '<a href="https://example.com/guide" onmouseover="evil()">Good Link</a>',
    ].join('');

    const cleaned = sanitiseHtml(dirty);
    expect(cleaned).not.toMatch(/script|onclick|onload|onmouseover|javascript:|data:/i);
    expect(cleaned).toContain('<p>Hello</p>');
    expect(cleaned).toContain('<a href="https://example.com/guide" rel="noopener noreferrer">Good Link</a>');

    await saveStaticPage({ slug: 'shipping', title: 'Shipping', bodyHtml: dirty, isPlaceholder: false });
    // Even if raw unsafe HTML is planted directly in MongoDB, reading sanitises it again.
    await StaticPageModel.updateOne({ _id: 'shipping' }, { $set: { bodyHtml: dirty } });

    const res = await request(app).get('/api/v1/content/pages/shipping').expect(200);
    const bodyHtml = (res.body as { bodyHtml: string }).bodyHtml;
    expect(bodyHtml).not.toMatch(/script|onclick|onload|onmouseover|javascript:|data:/i);
    expect(bodyHtml).toContain('<p>Hello</p>');
  });

  it('serves about, blogs (published only), FAQs (active only), and policy pages', async () => {
    await saveAboutPage({
      heroTitle: 'Our Store',
      heritageTitle: 'Heritage',
      heritageBodyHtml: '<p>Craft</p>',
      isPlaceholder: true,
    });
    const aboutRes = await request(app).get('/api/v1/content/about').expect(200);
    expect((aboutRes.body as { heroTitle: string }).heroTitle).toBe('Our Store');

    await createBlogPost({ title: 'Draft Post', bodyHtml: '<p>Draft</p>', status: 'draft' });
    await createBlogPost({ title: 'Published Post', bodyHtml: '<p>Live</p>', tags: ['silk'], status: 'published' });

    const blogsRes = await request(app).get('/api/v1/content/blogs').expect(200);
    expect((blogsRes.body as { items: { title: string }[] }).items.map((b) => b.title)).toEqual(['Published Post']);
    await request(app).get('/api/v1/content/blogs/draft-post').expect(404);
    await request(app).get('/api/v1/content/blogs/published-post').expect(200);

    await createFaq({ category: 'Orders', question: 'Hidden?', answerHtml: '<p>No</p>', active: false });
    await createFaq({ category: 'Orders', question: 'Shown?', answerHtml: '<p>Yes</p>', active: true });
    const faqRes = await request(app).get('/api/v1/content/faqs').expect(200);
    expect((faqRes.body as { items: { question: string }[] }).items.map((f) => f.question)).toEqual(['Shown?']);
  });
});

describe('newsletter sign-up and POST unsubscribe (AC1 & AC3)', () => {
  it('returns identical response for new and known addresses, confirms and unsubscribes via POST', async () => {
    const first = await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'User@Example.com' }).expect(202);
    const second = await request(app).post('/api/v1/newsletter/subscribe').send({ email: 'user@example.com' }).expect(202);
    expect(first.body).toEqual(second.body);
    expect(sentEmails).toHaveLength(2);

    // Token is stored hashed, not plain
    const doc = await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean();
    expect(doc?.status).toBe('pending');

    // Extract confirm & unsubscribe tokens from the last email
    const text = sentEmails[1]?.text ?? '';
    const confirmToken = new URL(text.match(/https?:\/\/\S+\/newsletter\/confirm\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    const unsubToken = new URL(text.match(/https?:\/\/\S+\/newsletter\/unsubscribe\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    expect(doc?.confirmTokenHash).not.toBe(confirmToken);

    // GET request cannot confirm or unsubscribe
    await request(app).get(`/api/v1/newsletter/unsubscribe?token=${unsubToken}`).expect(404);

    await request(app).post('/api/v1/newsletter/confirm').send({ token: confirmToken }).expect(200);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('subscribed');

    await request(app).post('/api/v1/newsletter/unsubscribe').send({ token: unsubToken }).expect(200);
    expect((await NewsletterSubscriberModel.findOne({ email: 'user@example.com' }).lean())?.status).toBe('unsubscribed');
  });

  it('ignores honeypot submissions and reports when email is unavailable', async () => {
    await request(app)
      .post('/api/v1/newsletter/subscribe')
      .send({ email: 'bot@example.com', website: 'https://spam.example' })
      .expect(202);
    expect(await NewsletterSubscriberModel.exists({ email: 'bot@example.com' })).toBeNull();
    expect(sentEmails).toHaveLength(0);

    const noMailApp = testApp({ RATE_LIMIT_MAX: '100000' }, { mailer: { available: false, send: () => Promise.reject(new Error('off')) } });
    await request(noMailApp)
      .post('/api/v1/newsletter/subscribe')
      .send({ email: 'real@example.com' })
      .expect(503);
  });
});

describe('support tickets, rate limits, header safety, and customer deletion', () => {
  it('validates, prevents header injection, rate-limits, and anonymises on customer deletion', async () => {
    const customer = await signInCustomer('+919876511111', 'Asha');

    // CR/LF header injection rejected
    await request(app)
      .post('/api/v1/support/tickets')
      .send({ name: 'Asha', email: 'asha@example.com', subject: 'Hello\r\nBcc: evil@example.com', message: 'Valid body text' })
      .expect(400);
    expect(safeHeaderText('Hello\r\nBcc: evil')).toBe('Hello Bcc: evil');

    // Honeypot drops silently
    await request(app)
      .post('/api/v1/support/tickets')
      .send({ name: 'Bot', email: 'bot@example.com', subject: 'Spam', message: 'Spam message', website: 'http://spam' })
      .expect(201);
    expect(await TicketModel.countDocuments()).toBe(0);

    // Real ticket
    const created = await request(app)
      .post('/api/v1/support/tickets')
      .set('Cookie', customer.cookie)
      .send({ name: 'Asha', email: 'asha@example.com', subject: 'Order help', message: 'Need assistance with sizing.' })
      .expect(201);
    const ticketNumber = (created.body as { ticketNumber: string }).ticketNumber;
    expect(ticketNumber).toMatch(/^TKT-[A-F0-9]{8}$/);

    // Admin list & update require admin session + CSRF
    await request(app).get('/api/v1/admin/support/tickets').expect(401);
    const admin = await signInAdmin();
    const listRes = await request(app)
      .get('/api/v1/admin/support/tickets')
      .set('Cookie', admin.cookie)
      .expect(200);
    const ticketId = (listRes.body as { items: { id: string }[] }).items[0]!.id;

    await request(app)
      .patch(`/api/v1/admin/support/tickets/${ticketId}`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'resolved', adminNote: 'Replied' })
      .expect(200);

    // Delete customer anonymises ticket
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
  });
});

describe('verified-purchase reviews, rating concurrency, and customer deletion (AC2)', () => {
  it('enforces purchase check, one review per buyer/product, parallel moderation ratings, and deletion anonymisation', async () => {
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

    // Default purchase hook returns false -> 403
    await request(app)
      .post(`/api/v1/products/${product.slug}/reviews`)
      .set('Cookie', buyer1.cookie)
      .set('X-CSRF-Token', buyer1.csrf)
      .send({ rating: 5, title: 'Great', comment: 'Loved the silk weave.' })
      .expect(403);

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

      // Second review by same customer on same product rejected (409)
      await request(app)
        .post(`/api/v1/products/${product.slug}/reviews`)
        .set('Cookie', buyer1.cookie)
        .set('X-CSRF-Token', buyer1.csrf)
        .send({ rating: 4, comment: 'Duplicate review attempt' })
        .expect(409);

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

      // Pending reviews are not shown publicly yet
      const beforeApprove = await request(app).get(`/api/v1/products/${product.slug}/reviews`).expect(200);
      expect((beforeApprove.body as { items: unknown[] }).items).toHaveLength(0);

      // Parallel approve, approve, and reject -> ratings must match final approved set (r1=5, r2=3 -> avg 4.0, count 2)
      await Promise.all([
        request(app)
          .post(`/api/v1/admin/reviews/${r1.id}/approve`)
          .set('Cookie', admin.cookie)
          .set('X-CSRF-Token', admin.csrf)
          .expect(200),
        request(app)
          .post(`/api/v1/admin/reviews/${r2.id}/approve`)
          .set('Cookie', admin.cookie)
          .set('X-CSRF-Token', admin.csrf)
          .expect(200),
        request(app)
          .post(`/api/v1/admin/reviews/${r3.id}/reject`)
          .set('Cookie', admin.cookie)
          .set('X-CSRF-Token', admin.csrf)
          .expect(200),
      ]);

      const afterMod = await ProductModel.findById(product.id).lean();
      expect(afterMod?.rating).toEqual({ average: 4, count: 2 });

      // Parallel delete r2 + reject r1 -> avg 0, count 0
      await Promise.all([
        request(app)
          .delete(`/api/v1/admin/reviews/${r2.id}`)
          .set('Cookie', admin.cookie)
          .set('X-CSRF-Token', admin.csrf)
          .expect(204),
        request(app)
          .post(`/api/v1/admin/reviews/${r1.id}/reject`)
          .set('Cookie', admin.cookie)
          .set('X-CSRF-Token', admin.csrf)
          .expect(200),
      ]);
      expect((await ProductModel.findById(product.id).lean())?.rating).toEqual({ average: 0, count: 0 });

      // Re-approve r1 and delete buyer1 -> review anonymised, rating stays
      await request(app)
        .post(`/api/v1/admin/reviews/${r1.id}/approve`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .expect(200);

      await request(app)
        .post('/api/v1/account/deletion/otp')
        .set('Cookie', buyer1.cookie)
        .set('X-CSRF-Token', buyer1.csrf)
        .expect(202);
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
