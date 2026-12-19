import { Router } from 'express';
import { publicCategoryTree } from './category.service.js';
import { getProduct, listProducts } from './product.service.js';
import { getPublicStore, listPublicStores } from './public-stores.service.js';

export function catalogueRoutes(): Router {
  const router = Router();
  router.get('/categories', async (_req, res) => {
    res.json({ items: await publicCategoryTree() });
  });
  router.get('/stores', async (_req, res) => {
    res.json({ items: await listPublicStores() });
  });
  router.get('/stores/:slug', async (req, res) => {
    res.json(await getPublicStore(req.params.slug));
  });
  router.get('/products', async (req, res) => {
    res.json(await listProducts(req.query));
  });
  router.get('/products/:slug', async (req, res) => {
    res.json(await getProduct(req.params.slug));
  });
  return router;
}
