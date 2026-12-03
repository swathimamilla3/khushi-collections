import { Router } from 'express';
import type { Logger } from '../../logger.js';
import { record } from '../audit/audit.js';
import { getAdminHome, saveAdminHome } from '../home/home.content.js';
import type { StorageAdapter } from '../media/storage.js';
import {
  createAdminBlog,
  createAdminFaq,
  deleteAdminBlog,
  deleteAdminFaq,
  getAdminAbout,
  getAdminBlog,
  listAdminBlogs,
  listAdminFaqs,
  listAdminStaticPages,
  updateAdminAbout,
  updateAdminBlog,
  updateAdminFaq,
  updateAdminStaticPage,
} from './content.service.js';

export function adminContentRoutes(storage?: StorageAdapter, logger?: Logger): Router {
  const router = Router();

  router.get('/home', async (_req, res) => {
    res.json(await getAdminHome());
  });

  router.put('/home', async (req, res) => {
    const saved = await saveAdminHome(req.body, storage, logger);
    await record(res, 'home.change', null);
    res.json(saved);
  });

  router.get('/about', async (_req, res) => {
    res.json(await getAdminAbout());
  });

  router.put('/about', async (req, res) => {
    const saved = await updateAdminAbout(req.body);
    await record(res, 'about.change', null);
    res.json(saved);
  });

  router.get('/pages', async (_req, res) => {
    res.json({ items: await listAdminStaticPages() });
  });

  router.put('/pages/:slug', async (req, res) => {
    const saved = await updateAdminStaticPage(req.params.slug, req.body);
    await record(res, 'page.change', saved.slug);
    res.json(saved);
  });

  router.get('/blogs', async (req, res) => {
    res.json(await listAdminBlogs(req.query));
  });

  router.post('/blogs', async (req, res) => {
    const saved = await createAdminBlog(req.body, storage);
    await record(res, 'blog.create', saved.id);
    res.status(201).json(saved);
  });

  router.get('/blogs/:id', async (req, res) => {
    res.json(await getAdminBlog(req.params.id));
  });

  router.put('/blogs/:id', async (req, res) => {
    const saved = await updateAdminBlog(req.params.id, req.body, storage, logger);
    await record(res, 'blog.change', saved.id);
    res.json(saved);
  });

  router.delete('/blogs/:id', async (req, res) => {
    await deleteAdminBlog(req.params.id, req.query, storage, logger);
    await record(res, 'blog.delete', req.params.id);
    res.status(204).end();
  });

  router.get('/faqs', async (req, res) => {
    res.json(await listAdminFaqs(req.query));
  });

  router.post('/faqs', async (req, res) => {
    const saved = await createAdminFaq(req.body);
    await record(res, 'faq.create', saved.id);
    res.status(201).json(saved);
  });

  router.put('/faqs/:id', async (req, res) => {
    const saved = await updateAdminFaq(req.params.id, req.body);
    await record(res, 'faq.change', saved.id);
    res.json(saved);
  });

  router.delete('/faqs/:id', async (req, res) => {
    await deleteAdminFaq(req.params.id, req.query);
    await record(res, 'faq.delete', req.params.id);
    res.status(204).end();
  });

  return router;
}
