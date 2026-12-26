import { Router } from 'express';
import { publicCategoryTree } from './category.service.js';
import { getProduct, listProducts } from './product.service.js';
import { getPublicStore, listPublicStores } from './public-stores.service.js';

const PUBLIC_CACHE = 'public, max-age=30, stale-while-revalidate=120';

export function catalogueRoutes(): Router {
  const router = Router();
  router.get('/categories', async (_req, res) => {
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.json({ items: await publicCategoryTree() });
  });
  router.get('/stores', async (_req, res) => {
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.json({ items: await listPublicStores() });
  });
  router.get('/stores/:slug', async (req, res) => {
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.json(await getPublicStore(req.params.slug));
  });
  router.get('/products', async (req, res) => {
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.json(await listProducts(req.query));
  });
  router.get('/products/:slug', async (req, res) => {
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.json(await getProduct(req.params.slug));
  });
  return router;
}
