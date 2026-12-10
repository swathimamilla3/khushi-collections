import type { Types } from 'mongoose';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { CategoryModel } from '../catalogue/category.model.js';
import { objectId } from '../catalogue/fields.js';
import { ProductModel, VariantModel } from '../catalogue/product.model.js';
import { BlogModel } from '../content/content.model.js';
import { HomeModel } from '../home/home.content.js';
import { decodeAndSanitiseImage } from './image.js';
import { isSettingsPicture } from '../settings/settings.js';
import { StoreModel } from '../stores/store.model.js';
import { MediaAssetModel } from './media.model.js';
import type { StorageAdapter } from './storage.js';

export async function uploadAdminMedia(storage: StorageAdapter, adminId: Types.ObjectId, body: unknown) {
  if (!storage.available) {
    throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Image storage is not configured');
  }
  const processed = await decodeAndSanitiseImage(body);
  const stored = await storage.upload(processed);
  try {
    const created = await MediaAssetModel.create({
      publicId: stored.publicId,
      url: stored.url,
      width: processed.width,
      height: processed.height,
      bytes: processed.bytes,
      uploadedBy: adminId,
    });
    return {
      id: created._id.toHexString(),
      publicId: created.publicId,
      url: created.url,
      width: created.width,
      height: created.height,
      bytes: created.bytes,
    };
  } catch (err) {
    await storage.delete(stored.publicId).catch(() => undefined);
    throw err;
  }
}

export interface MediaRef {
  url: string | undefined;
  publicId: string | undefined;
}

/**
 * A public id is accepted only when this store uploaded it into this environment's folder and the
 * URL sent is the stored one. Anything else is refused, so it can never be deleted later.
 */
export async function verifyMediaRefs(storage: StorageAdapter | undefined, refs: readonly MediaRef[]): Promise<void> {
  const withId = refs.filter((ref) => ref.publicId);
  if (withId.length === 0) return;
  const refuse = () => new AppError(400, 'INVALID_MEDIA', 'An image was not uploaded through this store');
  if (!storage) throw refuse();
  const ids = [...new Set(withId.map((ref) => ref.publicId as string))];
  const assets = await MediaAssetModel.find({ publicId: { $in: ids } }, 'publicId url').lean();
  const byId = new Map(assets.map((asset) => [asset.publicId, asset.url]));
  for (const ref of withId) {
    const id = ref.publicId as string;
    if (!storage.owns(id) || byId.get(id) !== ref.url) throw refuse();
  }
}

export async function isPublicIdReferenced(publicId: string): Promise<boolean> {
  const [inProduct, inVariant, inCategory, inBlog, inSettings, inHome, inStore] = await Promise.all([
    ProductModel.exists({ 'images.publicId': publicId }),
    VariantModel.exists({ imagePublicId: publicId }),
    CategoryModel.exists({ $or: [{ imagePublicId: publicId }, { mobileBannerPublicId: publicId }] }),
    BlogModel.exists({ coverImagePublicId: publicId }),
    isSettingsPicture(publicId),
    HomeModel.exists({
      _id: 'home',
      $or: [
        { 'sections.hero.slides.background.publicId': publicId },
        { 'sections.hero.slides.floating.publicId': publicId },
        { 'sections.story.image.publicId': publicId },
        { 'sections.social.entries.image.publicId': publicId },
      ],
    }),
    StoreModel.exists({ $or: [{ logoPublicId: publicId }, { bannerPublicId: publicId }] }),
  ]);
  return Boolean(inProduct || inVariant || inCategory || inBlog || inSettings || inHome || inStore);
}

/** Deletes stored media only when this environment owns it, it was uploaded here, and nothing references it. */
export async function removeUnreferencedMedia(
  storage: StorageAdapter,
  publicIds: readonly (string | undefined | null)[],
  logger?: Logger,
): Promise<number> {
  const uniqueIds = [...new Set(publicIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  let removed = 0;
  for (const publicId of uniqueIds) {
    if (!storage.owns(publicId)) continue;
    if (!(await MediaAssetModel.exists({ publicId }))) continue;
    if (await isPublicIdReferenced(publicId)) continue;
    try {
      await storage.delete(publicId);
      await MediaAssetModel.deleteOne({ publicId });
      removed += 1;
    } catch (err) {
      logger?.warn(
        { publicId, error: err instanceof Error ? err.message : 'unknown' },
        'failed to remove unreferenced media',
      );
    }
  }
  return removed;
}

export async function deleteAdminMedia(storage: StorageAdapter, id: string): Promise<void> {
  const mediaId = validate(objectId, id);
  const asset = await MediaAssetModel.findById(mediaId).lean();
  if (!asset || !storage.owns(asset.publicId)) throw new AppError(404, 'NOT_FOUND', 'The image does not exist');
  if (await isPublicIdReferenced(asset.publicId)) {
    throw new AppError(409, 'MEDIA_IN_USE', 'This image is still used by a product or category');
  }
  await storage.delete(asset.publicId);
  await MediaAssetModel.deleteOne({ _id: asset._id });
}

export async function cleanupOrphanMedia(
  storage: StorageAdapter,
  olderThanMs = 24 * 60 * 60 * 1000,
  logger?: Logger,
): Promise<{ removed: number }> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const candidates = await MediaAssetModel.find({ createdAt: { $lte: cutoff } }, 'publicId').lean();
  const removed = await removeUnreferencedMedia(
    storage,
    candidates.map((c) => c.publicId),
    logger,
  );
  return { removed };
}
