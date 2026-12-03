import { Router } from 'express';
import type { Logger } from '../../logger.js';
import { record } from '../audit/audit.js';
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
    const created = await createAdminProduct(req.body, storage);
    await record(res, 'product.create', created.id);
    res.status(201).json(created);
  });
  router.get('/products/:id', async (req, res) => {
    res.json(await getAdminProduct(String(req.params.id)));
  });
  router.put('/products/:id', async (req, res) => {
    const updated = await updateAdminProduct(String(req.params.id), req.body, storage, logger);
    await record(res, 'product.change', updated.id, { status: updated.status });
    res.json(updated);
  });
  router.delete('/products/:id', async (req, res) => {
    const gone = await deleteOrArchiveAdminProduct(String(req.params.id), storage, logger);
    await record(res, gone.action === 'deleted' ? 'product.delete' : 'product.archive', gone.id);
    res.json(gone);
  });
  router.post('/products/:id/duplicate', async (req, res) => {
    const copy = await duplicateAdminProduct(String(req.params.id));
    await record(res, 'product.duplicate', copy.id, { of: String(req.params.id) });
    res.status(201).json(copy);
  });
  router.post('/products/:id/archive', async (req, res) => {
    const archived = await archiveAdminProduct(String(req.params.id), req.body);
    await record(res, 'product.archive', archived.id);
    res.json(archived);
  });
  router.post('/products/:id/variants/:variantId/stock', async (req, res) => {
    const { delta, ...adjusted } = await adjustVariantStock(String(req.params.id), String(req.params.variantId), req.body);
    await record(res, 'product.stock', String(req.params.id), { variant: adjusted.id, delta, stock: adjusted.stock });
    res.json(adjusted);
  });

  router.get('/categories', async (req, res) => {
    res.json(await listAdminCategories(req.query));
  });
  router.post('/categories', async (req, res) => {
    const created = await createCategory(req.body, storage);
    await record(res, 'category.create', created._id.toHexString());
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
    await record(res, 'category.change', updated._id.toHexString(), { active: updated.active });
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
    await record(res, 'category.delete', String(req.params.id));
    res.status(204).end();
  });

  router.get('/attributes', async (req, res) => {
    res.json(await listAdminAttributes(req.query));
  });
  router.post('/attributes', async (req, res) => {
    const created = await createAttribute(req.body);
    await record(res, 'attribute.create', created._id.toHexString());
    res.status(201).json({
      id: created._id.toHexString(),
      name: created.name,
      values: created.values,
      revision: created.revision,
    });
  });
  router.put('/attributes/:id', async (req, res) => {
    const updated = await updateAttribute(String(req.params.id), req.body, { requireRevision: true });
    await record(res, 'attribute.change', String(req.params.id));
    res.json(updated);
  });
  router.delete('/attributes/:id', async (req, res) => {
    await deleteAttribute(String(req.params.id));
    await record(res, 'attribute.delete', String(req.params.id));
    res.status(204).end();
  });

  return router;
}
