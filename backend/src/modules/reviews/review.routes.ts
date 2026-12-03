import { Router } from 'express';
import type { Config } from '../../config/config.js';
import { record } from '../audit/audit.js';
import { currentCustomer, noStore, requireCustomer, signedInCustomer } from '../auth/guards.js';
import { clientKey } from '../rate-limit/rate-limit.js';
import {
  createProductReview,
  deleteAdminReview,
  listAdminReviews,
  listProductReviews,
  moderateAdminReview,
} from './review.service.js';

export function reviewRoutes(config: Config): Router {
  const router = Router();

  router.get('/products/:slug/reviews', noStore, async (req, res) => {
    const current = await currentCustomer(config, req, res);
    res.json(await listProductReviews(req.params.slug, req.query, current?.customer._id ?? null));
  });

  router.post('/products/:slug/reviews', requireCustomer(config), async (req, res) => {
    const { customer } = signedInCustomer(res);
    const created = await createProductReview(req.params.slug, req.body, customer, clientKey(req));
    res.status(201).json(created);
  });

  return router;
}

export function adminReviewRoutes(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json(await listAdminReviews(req.query));
  });

  router.post('/:id/approve', async (req, res) => {
    const review = await moderateAdminReview(String(req.params.id), 'approved');
    await record(res, 'review.approve', review.id);
    res.json(review);
  });

  router.post('/:id/reject', async (req, res) => {
    const review = await moderateAdminReview(String(req.params.id), 'rejected');
    await record(res, 'review.reject', review.id);
    res.json(review);
  });

  router.delete('/:id', async (req, res) => {
    await deleteAdminReview(String(req.params.id));
    await record(res, 'review.delete', String(req.params.id));
    res.status(204).end();
  });

  return router;
}
