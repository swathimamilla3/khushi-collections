import express, { Router } from 'express';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { bodySizeLimit } from '../../http/middleware.js';
import type { Logger } from '../../logger.js';
import { record } from '../audit/audit.js';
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
      await record(res, 'media.upload', result.id);
      res.status(201).json(result);
    },
  );

  router.post('/cleanup', async (_req, res) => {
    const result = await cleanupOrphanMedia(storage, undefined, logger);
    await record(res, 'media.cleanup', null, result);
    res.json(result);
  });

  router.delete('/:id', async (req, res) => {
    await deleteAdminMedia(storage, String(req.params.id));
    await record(res, 'media.delete', String(req.params.id));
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
    // The name is checked; a parent folder that starts with a dot is fine.
    res.sendFile(target, { dotfiles: 'allow' }, (err) => {
      if (err && !res.headersSent) {
        next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
      }
    });
  });
  return router;
}
