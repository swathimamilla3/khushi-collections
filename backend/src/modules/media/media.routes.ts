import express, { Router } from 'express';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { bodySizeLimit } from '../../http/middleware.js';
import type { Logger } from '../../logger.js';
import { noStore, requireAdmin, signedInAdmin } from '../auth/guards.js';
import { MAX_UPLOAD_BYTES } from './image.js';
import { cleanupOrphanMedia, deleteAdminMedia, uploadAdminMedia } from './media.service.js';
import type { StorageAdapter } from './storage.js';

export function mediaUploadRoutes(config: Config, storage: StorageAdapter, logger?: Logger): Router {
  const router = Router();
  router.use(noStore, requireAdmin(config));

  router.post(
    '/',
    bodySizeLimit(MAX_UPLOAD_BYTES),
    express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }),
    async (req, res) => {
      const admin = signedInAdmin(res).admin;
      const result = await uploadAdminMedia(storage, admin._id, req.body);
      res.status(201).json(result);
    },
  );

  router.post('/cleanup', async (_req, res) => {
    res.json(await cleanupOrphanMedia(storage, undefined, logger));
  });

  router.delete('/:id', async (req, res) => {
    await deleteAdminMedia(storage, String(req.params.id));
    res.status(204).end();
  });

  return router;
}

export function localMediaRoutes(storage: StorageAdapter): Router {
  const router = Router();
  router.get('/:folder/:file', (req, res, next) => {
    if (storage.kind !== 'local' || !storage.localFilePath) {
      next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
      return;
    }
    const target = storage.localFilePath(String(req.params.folder), String(req.params.file));
    if (!target) {
      next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.type('image/webp');
    res.sendFile(target, (err) => {
      if (err && !res.headersSent) {
        next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
      }
    });
  });
  return router;
}
