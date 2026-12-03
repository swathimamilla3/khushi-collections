import { Router } from 'express';
import { publicCategoryTree } from './category.service.js';
import { getProduct, listProducts } from './product.service.js';

export function catalogueRoutes(): Router {
  const router = Router();
  router.get('/categories', async (_req, res) => {
    res.json({ items: await publicCategoryTree() });
  });
  router.get('/products', async (req, res) => {
    res.json(await listProducts(req.query));
  });
  router.get('/products/:slug', async (req, res) => {
    res.json(await getProduct(req.params.slug));
  });
  return router;
}
