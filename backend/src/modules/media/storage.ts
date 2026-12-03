import { createHash, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import type { ProcessedImage } from './image.js';

export interface StoredMedia {
  publicId: string;
  url: string;
}

interface Owned {
  /** True only for ids this environment's folder holds. Nothing else is ever deleted. */
  owns(publicId: string): boolean;
}

export interface StorageAdapter extends Owned {
  kind: 'cloudinary' | 'local' | 'none';
  available: boolean;
  upload(image: ProcessedImage): Promise<StoredMedia>;
  delete(publicId: string): Promise<void>;
  localFilePath?(folder: string, file: string): string | null;
}

export interface CloudinaryOptions {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
  apiBaseUrl?: string;
  deliveryBaseUrl?: string;
}

const ROOT_DIR = fileURLToPath(new URL('../../../../', import.meta.url));
export const DEFAULT_LOCAL_UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');

const FOLDER_PATTERN = /^[a-zA-Z0-9_-]{1,60}$/;
const FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const PUBLIC_ID_PATTERN = /^[a-zA-Z0-9_-]{1,60}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${payload}${apiSecret}`).digest('hex');
}

export function createLocalStorage(folder: string, baseDir = DEFAULT_LOCAL_UPLOAD_DIR): StorageAdapter {
  const resolvedBase = path.resolve(baseDir);
  if (!FOLDER_PATTERN.test(folder)) {
    throw new Error('Invalid storage folder');
  }
  const owns = (publicId: string) => PUBLIC_ID_PATTERN.test(publicId) && publicId.startsWith(`${folder}/`);

  return {
    kind: 'local',
    available: true,
    owns,
    async upload(image) {
      const id = randomUUID();
      const publicId = `${folder}/${id}`;
      const dir = path.join(resolvedBase, folder);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, `${id}.webp`), new Uint8Array(image.data));
      return {
        publicId,
        url: `/api/v1/media/local/${folder}/${id}.webp`,
      };
    },
    async delete(publicId) {
      if (!owns(publicId)) return;
      const target = path.resolve(resolvedBase, `${publicId}.webp`);
      if (!target.startsWith(`${resolvedBase}${path.sep}`)) return;
      try {
        await unlink(target);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    },
    localFilePath(reqFolder, reqFile) {
      if (!FOLDER_PATTERN.test(reqFolder) || !FILE_PATTERN.test(reqFile)) return null;
      const candidate = path.resolve(resolvedBase, reqFolder, reqFile);
      if (!candidate.startsWith(`${resolvedBase}${path.sep}`)) return null;
      return candidate;
    },
  };
}

export function createCloudinaryStorage({
  cloudName,
  apiKey,
  apiSecret,
  folder,
  apiBaseUrl = 'https://api.cloudinary.com/v1_1',
  deliveryBaseUrl = 'https://res.cloudinary.com',
}: CloudinaryOptions): StorageAdapter {
  const apiBase = apiBaseUrl.replace(/\/+$/, '');
  const deliveryBase = deliveryBaseUrl.replace(/\/+$/, '');
  const owned = new RegExp(`^${folder.replace(/[^a-zA-Z0-9_-]/g, '')}/[A-Za-z0-9_-]{1,100}$`);
  const owns = (publicId: string) => owned.test(publicId);

  return {
    kind: 'cloudinary',
    available: true,
    owns,
    async upload(image) {
      const id = randomUUID();
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signParams({ folder, public_id: id, timestamp }, apiSecret);

      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(image.data)], { type: image.mimeType }), `${id}.${image.extension}`);
      form.append('api_key', apiKey);
      form.append('timestamp', String(timestamp));
      form.append('folder', folder);
      form.append('public_id', id);
      form.append('signature', signature);

      let response: Response;
      try {
        response = await fetch(`${apiBase}/${encodeURIComponent(cloudName)}/image/upload`, {
          method: 'POST',
          body: form,
        });
      } catch {
        throw new AppError(502, 'STORAGE_ERROR', 'Image upload failed');
      }

      if (!response.ok) {
        throw new AppError(502, 'STORAGE_ERROR', 'Image upload failed');
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new AppError(502, 'STORAGE_ERROR', 'Image upload failed');
      }

      const record = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const returnedPublicId = typeof record.public_id === 'string' ? record.public_id : `${folder}/${id}`;
      const version = typeof record.version === 'number' || typeof record.version === 'string' ? `v${record.version}/` : '';
      const encodedPath = returnedPublicId.split('/').map(encodeURIComponent).join('/');
      const url = `${deliveryBase}/${encodeURIComponent(cloudName)}/image/upload/f_auto,q_auto,c_limit,w_1200/${version}${encodedPath}`;

      return { publicId: returnedPublicId, url };
    },
    async delete(publicId) {
      if (!owns(publicId)) return;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signParams({ invalidate: 'true', public_id: publicId, timestamp }, apiSecret);

      const form = new FormData();
      form.append('public_id', publicId);
      form.append('invalidate', 'true');
      form.append('api_key', apiKey);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);

      let response: Response;
      try {
        response = await fetch(`${apiBase}/${encodeURIComponent(cloudName)}/image/destroy`, {
          method: 'POST',
          body: form,
        });
      } catch {
        throw new AppError(502, 'STORAGE_ERROR', 'Image delete failed');
      }

      if (!response.ok) {
        throw new AppError(502, 'STORAGE_ERROR', 'Image delete failed');
      }
      const payload = (await response.json().catch(() => ({}))) as { result?: unknown };
      if (payload.result !== undefined && payload.result !== 'ok' && payload.result !== 'not found') {
        throw new AppError(502, 'STORAGE_ERROR', 'Image delete failed');
      }
    },
  };
}

export function createUnavailableStorage(): StorageAdapter {
  return {
    kind: 'none',
    available: false,
    owns: () => false,
    upload() {
      return Promise.reject(new AppError(503, 'STORAGE_UNAVAILABLE', 'Image storage is not configured'));
    },
    delete() {
      return Promise.resolve();
    },
  };
}

export function createStorage(config: Config, logger: Logger): StorageAdapter {
  switch (config.storage.provider) {
    case 'mock':
      logger.warn({ folder: config.storage.folder }, 'MOCK image storage (local disk only)');
      return createLocalStorage(config.storage.folder);
    case 'cloudinary': {
      const creds = config.storage.cloudinary;
      if (!creds) return createUnavailableStorage();
      return createCloudinaryStorage({ ...creds, folder: config.storage.folder });
    }
    case 'none':
      return createUnavailableStorage();
  }
}
