import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { MediaAssetModel } from '../src/modules/media/media.model.js';
import { createLocalStorage } from '../src/modules/media/storage.js';
import { NewsletterSubscriberModel } from '../src/modules/newsletter/newsletter.model.js';
import { AuditModel } from '../src/modules/audit/audit.js';
import { cell } from '../src/modules/operations/csv.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('s10-part-a');

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'store-s10-part-a-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function signIn(app: ReturnType<typeof testApp>) {
  const password = 'strong-admin-password';
  await AdminModel.findOneAndUpdate(
    { email: 'cms-admin@example.com' },
    {
      $setOnInsert: {
        name: 'CMS Admin',
        email: 'cms-admin@example.com',
        passwordHash: await hashPassword(password),
        role: 'staff',
        active: true,
      },
    },
    { upsert: true },
  );
  const res = await request(app)
    .post('/api/v1/admin/auth/sign-in')
    .send({ email: 'cms-admin@example.com', password })
    .expect(200);
  const cookie = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
  const csrf = (res.body as { csrfToken: string }).csrfToken;
  return { cookie, csrf };
}

describe('S10 Part A: Admin CMS & Newsletter Export', () => {
  it('enforces admin auth and CSRF on CMS & newsletter routes', async () => {
    const app = testApp();
    await request(app).get('/api/v1/admin/content/home').expect(401);
    await request(app).get('/api/v1/admin/newsletter').expect(401);
    await request(app).get('/api/v1/admin/newsletter/export').expect(401);

    const { cookie } = await signIn(app);
    await request(app)
      .put('/api/v1/admin/content/about')
      .set('Cookie', cookie)
      .send({ heroTitle: 'No CSRF', revision: 0 })
      .expect(403);
  });

  it('edits Home page with revision locking, media verification, and live storefront reflection', async () => {
    const storage = createLocalStorage('env-s10', dir);
    const app = testApp({}, { storage });
    const { cookie, csrf } = await signIn(app);

    const upload = await storage.upload({
      data: Buffer.from('fake-img'),
      mimeType: 'image/webp',
      extension: 'webp',
      width: 100,
      height: 100,
      bytes: 8,
    });
    const admin = await AdminModel.findOne({ email: 'cms-admin@example.com' }).lean();
    await MediaAssetModel.create({
      publicId: upload.publicId,
      url: upload.url,
      width: 100,
      height: 100,
      bytes: 8,
      uploadedBy: admin?._id,
    });

    const initial = await request(app)
      .get('/api/v1/admin/content/home')
      .set('Cookie', cookie)
      .expect(200);
    const initialBody = initial.body as { revision: number; sections: Record<string, unknown> };
    expect(initialBody.revision).toBe(0);

    const updatedPayload = {
      ...initialBody.sections,
      revision: 0,
      hero: {
        slides: [
          {
            tagline: 'Winter Atelier',
            headline: 'Royal Silk Edit 2027',
            text: 'Freshly updated from CMS.',
            background: { url: upload.url, alt: 'Royal silk', publicId: upload.publicId },
            floating: [],
            buttons: [{ label: 'Explore', href: '/products' }],
            active: true,
          },
        ],
      },
      story: {
        active: true,
        title: 'Our Looms',
        body: 'Woven by master artisans.',
        image: null,
        steps: [],
      },
    };

    const saved = await request(app)
      .put('/api/v1/admin/content/home')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send(updatedPayload)
      .expect(200);
    expect((saved.body as { revision: number }).revision).toBe(1);

    await request(app)
      .put('/api/v1/admin/content/home')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send(updatedPayload)
      .expect(409);

    const pubHome = await request(app).get('/api/v1/home').expect(200);
    const pubBody = pubHome.body as {
      slides: { headline: string; background?: { publicId?: string } }[];
    };
    expect(pubBody.slides).toHaveLength(1);
    expect(pubBody.slides[0]?.headline).toBe('Royal Silk Edit 2027');
    expect(pubBody.slides[0]?.background?.publicId).toBeUndefined();
  });

  it('edits About Us & Policy pages with HTML sanitisation and revision locking', async () => {
    const app = testApp();
    const { cookie, csrf } = await signIn(app);

    const aboutRes = await request(app)
      .get('/api/v1/admin/content/about')
      .set('Cookie', cookie)
      .expect(200);
    const aboutBody = aboutRes.body as Record<string, unknown>;

    const savedAbout = await request(app)
      .put('/api/v1/admin/content/about')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        ...aboutBody,
        heroTitle: 'Heritage Craft',
        heritageBodyHtml: '<p>Handwoven</p><script>alert(1)</script>',
        isPlaceholder: false,
      })
      .expect(200);
    const savedAboutBody = savedAbout.body as { revision: number; heritageBodyHtml: string };
    expect(savedAboutBody.revision).toBe(1);
    expect(savedAboutBody.heritageBodyHtml).not.toContain('<script');

    await request(app)
      .put('/api/v1/admin/content/about')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ ...aboutBody, heroTitle: 'Stale' })
      .expect(409);

    const pubAbout = await request(app).get('/api/v1/content/about').expect(200);
    const pubAboutBody = pubAbout.body as { heroTitle: string; heritageBodyHtml: string };
    expect(pubAboutBody.heroTitle).toBe('Heritage Craft');
    expect(pubAboutBody.heritageBodyHtml).toBe('<p>Handwoven</p>');

    const pagesRes = await request(app)
      .get('/api/v1/admin/content/pages')
      .set('Cookie', cookie)
      .expect(200);
    expect((pagesRes.body as { items: unknown[] }).items).toHaveLength(5);

    const savedPolicy = await request(app)
      .put('/api/v1/admin/content/pages/shipping')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Shipping Policy',
        bodyHtml: '<p>Ships in 48 hours</p><img src=x onerror=alert(1)>',
        isPlaceholder: false,
        revision: 0,
      })
      .expect(200);
    const savedPolicyBody = savedPolicy.body as { revision: number; bodyHtml: string };
    expect(savedPolicyBody.revision).toBe(1);
    expect(savedPolicyBody.bodyHtml).not.toContain('onerror');

    const pubPolicy = await request(app).get('/api/v1/content/pages/shipping').expect(200);
    expect((pubPolicy.body as { bodyHtml: string }).bodyHtml).toContain('Ships in 48 hours');
  });

  it('creates, updates, sanitises, conflicts, and deletes Blogs and FAQs', async () => {
    const app = testApp();
    const { cookie, csrf } = await signIn(app);

    const blog = await request(app)
      .post('/api/v1/admin/content/blogs')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Kanjivaram Guide',
        excerpt: 'Silk weaving heritage',
        bodyHtml: '<p>Pure silk</p><script>evil()</script>',
        author: 'Curator',
        tags: ['silk'],
        status: 'published',
      })
      .expect(201);
    const blogBody = blog.body as { id: string; revision: number; bodyHtml: string };
    expect(blogBody.revision).toBe(1);
    expect(blogBody.bodyHtml).not.toContain('<script');

    const pubBlogs = await request(app).get('/api/v1/content/blogs').expect(200);
    const pubBlogsBody = pubBlogs.body as { items: { slug: string }[] };
    expect(pubBlogsBody.items.some((b) => b.slug === 'kanjivaram-guide')).toBe(true);

    await request(app)
      .put(`/api/v1/admin/content/blogs/${blogBody.id}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Kanjivaram Guide Updated',
        excerpt: 'Updated',
        bodyHtml: '<p>Updated</p>',
        author: 'Curator',
        tags: ['silk'],
        status: 'published',
        revision: 0,
      })
      .expect(409);

    await request(app)
      .delete(`/api/v1/admin/content/blogs/${blogBody.id}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(400);

    await request(app)
      .delete(`/api/v1/admin/content/blogs/${blogBody.id}?revision=0`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(409);

    await request(app)
      .delete(`/api/v1/admin/content/blogs/${blogBody.id}?revision=1`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(204);

    const faq = await request(app)
      .post('/api/v1/admin/content/faqs')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        category: 'Care',
        question: 'Dry clean only?',
        answerHtml: '<p>Yes</p><script>x()</script>',
        order: 1,
        active: true,
      })
      .expect(201);
    const faqBody = faq.body as { id: string; answerHtml: string };
    expect(faqBody.answerHtml).toBe('<p>Yes</p>');

    const pubFaqs = await request(app).get('/api/v1/content/faqs').expect(200);
    const pubFaqsBody = pubFaqs.body as { items: { question: string }[] };
    expect(pubFaqsBody.items.some((f) => f.question === 'Dry clean only?')).toBe(true);

    await request(app)
      .put(`/api/v1/admin/content/faqs/${faqBody.id}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({
        category: 'Care',
        question: 'Stale',
        answerHtml: '<p>No</p>',
        order: 1,
        active: true,
        revision: 0,
      })
      .expect(409);

    await request(app)
      .delete(`/api/v1/admin/content/faqs/${faqBody.id}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(400);

    await request(app)
      .delete(`/api/v1/admin/content/faqs/${faqBody.id}?revision=0`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(409);

    await request(app)
      .delete(`/api/v1/admin/content/faqs/${faqBody.id}?revision=1`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(204);
  });

  it('lists newsletter subscribers and streams formula-injection-safe CSV export', async () => {
    const app = testApp();
    const { cookie } = await signIn(app);

    await NewsletterSubscriberModel.create([
      { email: 'safe@example.com', status: 'subscribed', subscribedAt: new Date() },
      { email: '=CMD("calc")@example.com', status: 'pending' },
    ]);

    expect(cell('=SUM(A1:A2)')).toBe(`"'=SUM(A1:A2)"`);
    expect(cell('+1234')).toBe(`"'+1234"`);
    expect(cell('-1234')).toBe(`"'-1234"`);
    expect(cell('@evil')).toBe(`"'@evil"`);
    expect(cell('\t=evil')).toBe(`"'\t=evil"`);
    expect(cell(' =evil')).toBe(`"' =evil"`);

    const listRes = await request(app)
      .get('/api/v1/admin/newsletter?status=subscribed')
      .set('Cookie', cookie)
      .expect(200);
    const listBody = listRes.body as { items: { email: string }[] };
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.email).toBe('safe@example.com');

    const csv = (query = '') => request(app).get(`/api/v1/admin/exports/newsletter${query}`).set('Cookie', cookie);
    const refused = await csv().expect(403);
    expect(refused.text).not.toContain('@');
    expect(await AuditModel.countDocuments({ action: 'export.newsletter' })).toBe(0);
    await request(app).get('/api/v1/admin/newsletter/export').set('Cookie', cookie).expect(404);

    await AdminModel.updateOne({}, { role: 'super-admin' });
    const csvRes = await csv('?q=SAFE@example.com').expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('"Email","Status","Confirmed (India)","Created (India)"');
    expect(csvRes.text).toContain('"safe@example.com","subscribed"');
    expect(csvRes.text).not.toContain('CMD');
    expect((await csv().expect(200)).text).toContain(`"'=CMD(""calc"")@example.com"`);
    const log = await AuditModel.find({ action: 'export.newsletter' }).sort({ _id: 1 }).lean();
    expect(log.map((e) => e.details.searched)).toEqual([true, false]);
    expect(JSON.stringify(log)).not.toContain('safe@');
  });

  it('an error in the middle of the export ends the download instead of completing it', async () => {
    const app = testApp({ RATE_LIMIT_MAX: '100000' });
    const { cookie } = await signIn(app);
    await AdminModel.updateOne({}, { role: 'super-admin' });
    await NewsletterSubscriberModel.insertMany(
      Array.from({ length: 500 }, (_, i) => ({ email: `p${i}@example.com`, status: 'pending', createdAt: new Date(2026, 0, 1, 0, 0, 500 - i) })),
    );
    // A row that cannot be written, far behind the first.
    await NewsletterSubscriberModel.collection.updateOne({ email: 'p450@example.com' }, { $set: { subscribedAt: 'broken' } });
    await expect(request(app).get('/api/v1/admin/exports/newsletter').set('Cookie', cookie)).rejects.toThrow(/aborted|hang up/);
  });
});
