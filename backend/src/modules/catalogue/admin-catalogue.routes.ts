import { Router } from 'express';
import type { Logger } from '../../logger.js';
import type { StorageAdapter } from '../media/storage.js';
import {
  adjustVariantStock,
  archiveAdminProduct,
  createAdminProduct,
  deleteOrArchiveAdminProduct,
  duplicateAdminProduct,
  getAdminProduct,
  listAdminProducts,
  updateAdminProduct,
} from './admin-product.service.js';
import { createAttribute, deleteAttribute, listAdminAttributes, updateAttribute } from './attribute.js';
import { createCategory, deleteCategory, listAdminCategories, updateCategory } from './category.service.js';

export function adminCatalogueRoutes(storage: StorageAdapter, logger?: Logger): Router {
  const router = Router();

  router.get('/products', async (req, res) => {
    res.json(await listAdminProducts(req.query));
  });
  router.post('/products', async (req, res) => {
    res.status(201).json(await createAdminProduct(req.body, storage));
  });
  router.get('/products/:id', async (req, res) => {
    res.json(await getAdminProduct(String(req.params.id)));
  });
  router.put('/products/:id', async (req, res) => {
    res.json(await updateAdminProduct(String(req.params.id), req.body, storage, logger));
  });
  router.delete('/products/:id', async (req, res) => {
    res.json(await deleteOrArchiveAdminProduct(String(req.params.id), storage, logger));
  });
  router.post('/products/:id/duplicate', async (req, res) => {
    res.status(201).json(await duplicateAdminProduct(String(req.params.id)));
  });
  router.post('/products/:id/archive', async (req, res) => {
    res.json(await archiveAdminProduct(String(req.params.id), req.body));
  });
  router.post('/products/:id/variants/:variantId/stock', async (req, res) => {
    res.json(await adjustVariantStock(String(req.params.id), String(req.params.variantId), req.body));
  });

  router.get('/categories', async (req, res) => {
    res.json(await listAdminCategories(req.query));
  });
  router.post('/categories', async (req, res) => {
    const created = await createCategory(req.body, storage);
    res.status(201).json({
      id: created._id.toHexString(),
      name: created.name,
      slug: created.slug,
      level: created.level,
      parent: created.parent?.toHexString() ?? null,
      image: created.image ?? null,
      imagePublicId: created.imagePublicId ?? null,
      mobileBanner: created.mobileBanner ?? null,
      mobileBannerPublicId: created.mobileBannerPublicId ?? null,
      order: created.order,
      active: created.active,
      revision: created.revision,
    });
  });
  router.put('/categories/:id', async (req, res) => {
    const updated = await updateCategory(String(req.params.id), req.body, storage, logger, { requireRevision: true });
    res.json({
      id: updated._id.toHexString(),
      name: updated.name,
      slug: updated.slug,
      level: updated.level,
      parent: updated.parent?.toHexString() ?? null,
      image: updated.image ?? null,
      imagePublicId: updated.imagePublicId ?? null,
      mobileBanner: updated.mobileBanner ?? null,
      mobileBannerPublicId: updated.mobileBannerPublicId ?? null,
      order: updated.order,
      active: updated.active,
      revision: updated.revision,
    });
  });
  router.delete('/categories/:id', async (req, res) => {
    await deleteCategory(String(req.params.id), storage, logger);
    res.status(204).end();
  });

  router.get('/attributes', async (req, res) => {
    res.json(await listAdminAttributes(req.query));
  });
  router.post('/attributes', async (req, res) => {
    const created = await createAttribute(req.body);
    res.status(201).json({
      id: created._id.toHexString(),
      name: created.name,
      values: created.values,
      revision: created.revision,
    });
  });
  router.put('/attributes/:id', async (req, res) => {
    res.json(await updateAttribute(String(req.params.id), req.body, { requireRevision: true }));
  });
  router.delete('/attributes/:id', async (req, res) => {
    await deleteAttribute(String(req.params.id));
    res.status(204).end();
  });

  return router;
}
