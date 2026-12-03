import sharp, { type Metadata } from 'sharp';
import { AppError } from '../../http/errors.js';
import { createGate } from '../../http/gate.js';

// Pictures are not decoded twice, so nothing is kept in memory for it.
sharp.cache(false);
/** A picture of the largest size takes about 100 MB while it is decoded. */
const decoding = createGate(2, 20);

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 6_000;
export const MAX_IMAGE_PIXELS = 25_000_000;

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif']);

export interface ProcessedImage {
  data: Buffer;
  mimeType: 'image/webp';
  extension: 'webp';
  width: number;
  height: number;
  bytes: number;
}

function hasAllowedMagicBytes(data: Buffer): boolean {
  if (data.length < 24) return false;
  // JPEG
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return true;
  // PNG
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true;
  // WebP
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return true;
  // AVIF (ISOBMFF ftyp box with avif/avis brand)
  if (data.toString('latin1', 4, 8) === 'ftyp') {
    const brand = data.toString('latin1', 8, 12);
    if (brand === 'avif' || brand === 'avis') return true;
  }
  return false;
}

function isPixelLimitError(err: unknown): boolean {
  return err instanceof Error && /pixel limit/i.test(err.message);
}

/** Validates, decodes, strips all metadata, and re-encodes an uploaded image as WebP. */
export function decodeAndSanitiseImage(body: unknown): Promise<ProcessedImage> {
  return decoding(() => decode(body));
}

async function decode(body: unknown): Promise<ProcessedImage> {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG, WebP or AVIF image');
  }
  if (body.length > MAX_UPLOAD_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'The image exceeds the 5 MB limit');
  }
  if (!hasAllowedMagicBytes(body)) {
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG, WebP or AVIF image');
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(body, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' }).metadata();
  } catch (err) {
    if (isPixelLimitError(err)) {
      throw new AppError(400, 'IMAGE_TOO_LARGE', 'Image dimensions are too large');
    }
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG, WebP or AVIF image');
  }

  const { format, width, height } = metadata;
  if (!format || !ALLOWED_FORMATS.has(format) || !width || !height || width < 1 || height < 1) {
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG, WebP or AVIF image');
  }
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw new AppError(400, 'IMAGE_TOO_LARGE', 'Image dimensions are too large');
  }

  try {
    // Omitting withMetadata() strips EXIF, XMP, IPTC, GPS, and embedded comments.
    const { data, info } = await sharp(body, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' })
      .rotate()
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });

    if (info.width > MAX_IMAGE_DIMENSION || info.height > MAX_IMAGE_DIMENSION || info.width * info.height > MAX_IMAGE_PIXELS) {
      throw new AppError(400, 'IMAGE_TOO_LARGE', 'Image dimensions are too large');
    }

    return {
      data,
      mimeType: 'image/webp',
      extension: 'webp',
      width: info.width,
      height: info.height,
      bytes: data.length,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPixelLimitError(err)) {
      throw new AppError(400, 'IMAGE_TOO_LARGE', 'Image dimensions are too large');
    }
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPEG, PNG, WebP or AVIF image');
  }
}
