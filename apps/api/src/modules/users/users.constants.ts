import {
  IMAGE_UPLOAD_EXTENSIONS,
  MAX_IMAGE_UPLOAD_BYTES,
} from '../../common/image-upload.js';

export const MAX_PROFILE_IMAGE_BYTES = MAX_IMAGE_UPLOAD_BYTES;
export const PROFILE_IMAGE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const PROFILE_IMAGE_EXTENSION: Record<string, string> =
  IMAGE_UPLOAD_EXTENSIONS;
