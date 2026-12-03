import { Router } from 'express';
import { getAboutPage, getPublishedBlog, getStaticPage, listActiveFaqs, listPublishedBlogs } from './content.service.js';

export function contentRoutes(): Router {
  const router = Router();

  router.get('/about', async (_req, res) => {
    res.json(await getAboutPage());
  });

  router.get('/pages/:slug', async (req, res) => {
    res.json(await getStaticPage(req.params.slug));
  });

  router.get('/blogs', async (req, res) => {
    res.json(await listPublishedBlogs(req.query));
  });

  router.get('/blogs/:slug', async (req, res) => {
    res.json(await getPublishedBlog(req.params.slug));
  });

  router.get('/faqs', async (req, res) => {
    res.json(await listActiveFaqs(req.query.category));
  });

  return router;
}
