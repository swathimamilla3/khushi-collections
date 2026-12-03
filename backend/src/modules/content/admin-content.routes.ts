import { Router } from 'express';
import type { Logger } from '../../logger.js';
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
    res.json(await saveAdminHome(req.body, storage, logger));
  });

  router.get('/about', async (_req, res) => {
    res.json(await getAdminAbout());
  });

  router.put('/about', async (req, res) => {
    res.json(await updateAdminAbout(req.body));
  });

  router.get('/pages', async (_req, res) => {
    res.json({ items: await listAdminStaticPages() });
  });

  router.put('/pages/:slug', async (req, res) => {
    res.json(await updateAdminStaticPage(req.params.slug, req.body));
  });

  router.get('/blogs', async (req, res) => {
    res.json(await listAdminBlogs(req.query));
  });

  router.post('/blogs', async (req, res) => {
    res.status(201).json(await createAdminBlog(req.body, storage));
  });

  router.get('/blogs/:id', async (req, res) => {
    res.json(await getAdminBlog(req.params.id));
  });

  router.put('/blogs/:id', async (req, res) => {
    res.json(await updateAdminBlog(req.params.id, req.body, storage, logger));
  });

  router.delete('/blogs/:id', async (req, res) => {
    await deleteAdminBlog(req.params.id, storage, logger);
    res.status(204).end();
  });

  router.get('/faqs', async (req, res) => {
    res.json(await listAdminFaqs(req.query));
  });

  router.post('/faqs', async (req, res) => {
    res.status(201).json(await createAdminFaq(req.body));
  });

  router.put('/faqs/:id', async (req, res) => {
    res.json(await updateAdminFaq(req.params.id, req.body));
  });

  router.delete('/faqs/:id', async (req, res) => {
    await deleteAdminFaq(req.params.id);
    res.status(204).end();
  });

  return router;
}
