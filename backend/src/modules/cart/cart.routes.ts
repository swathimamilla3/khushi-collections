import { type Response, Router } from 'express';
import type { Config } from '../../config/config.js';
import { noStore, requireCustomer, signedInCustomer } from '../auth/guards.js';
import { publicCoupons } from '../coupons/coupon.service.js';
import { clientKey } from '../rate-limit/rate-limit.js';
import {
  acceptPrices, addLine, applyCoupon, mergeGuest, priceGuestCart, readCart, removeCoupon, removeLine, setLine, setUseWallet,
} from './cart.service.js';
import { addWish, readWishlist, removeWish, wishedProducts } from './wishlist.service.js';

const buyer = (res: Response) => signedInCustomer(res).customer;

export function cartRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore);
  // For guests, so it needs no session. It stores nothing.
  router.post('/price', async (req, res) => {
    res.json(await priceGuestCart(req.body, clientKey(req)));
  });

  router.use(requireCustomer(config));
  router.get('/', async (_req, res) => {
    res.json(await readCart(buyer(res)));
  });
  router.post('/lines', async (req, res) => {
    await addLine(buyer(res), req.body);
    res.json(await readCart(buyer(res)));
  });
  router.put('/lines/:variantId', async (req, res) => {
    await setLine(buyer(res), req.params.variantId, req.body);
    res.json(await readCart(buyer(res)));
  });
  router.delete('/lines/:variantId', async (req, res) => {
    await removeLine(buyer(res), req.params.variantId);
    res.json(await readCart(buyer(res)));
  });
  router.post('/accept-prices', async (_req, res) => {
    await acceptPrices(buyer(res));
    res.json(await readCart(buyer(res)));
  });
  router.put('/coupon', async (req, res) => {
    await applyCoupon(buyer(res), req.body);
    res.json(await readCart(buyer(res)));
  });
  router.delete('/coupon', async (_req, res) => {
    await removeCoupon(buyer(res));
    res.json(await readCart(buyer(res)));
  });
  router.put('/wallet', async (req, res) => {
    await setUseWallet(buyer(res), req.body);
    res.json(await readCart(buyer(res)));
  });
  router.post('/merge', async (req, res) => {
    res.json(await mergeGuest(buyer(res), req.body));
  });
  return router;
}

export function wishlistRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore);
  router.post('/products', async (req, res) => {
    res.json({ items: await wishedProducts(req.body) });
  });

  router.use(requireCustomer(config));
  router.get('/', async (_req, res) => {
    res.json({ ids: await readWishlist(buyer(res)._id) });
  });
  router.put('/:productId', async (req, res) => {
    await addWish(buyer(res)._id, req.params.productId);
    res.json({ ids: await readWishlist(buyer(res)._id) });
  });
  router.delete('/:productId', async (req, res) => {
    await removeWish(buyer(res)._id, req.params.productId);
    res.json({ ids: await readWishlist(buyer(res)._id) });
  });
  return router;
}

export function couponRoutes(): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    res.json({ items: await publicCoupons() });
  });
  return router;
}
