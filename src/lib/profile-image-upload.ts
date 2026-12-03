/**
 * Uploads a profile photo or cover image and saves it on the member's profile.
 * Flow: request a signed upload → PUT the file to storage → confirm → PUT /api/profiles.
 */
import type { MemberProfile } from '@/lib/types';

/** Old built-in stock pictures: treated as "no photo / no cover" so nobody shows someone else's face. */
const STOCK_IMAGES = new Set([
  '/images/rahul_avatar.jpg',
  '/images/priya_avatar.jpg',
  '/images/aman_avatar.jpg',
  '/images/neha_avatar.jpg',
  '/images/eora_guide.jpg',
  '/images/campus_banner.jpg',
  '/images/tathastu_robot.jpg',
]);

/** The member's own image URL, or null when they have none (empty or a stock picture). */
export function ownImage(url: string | null | undefined): string | null {
  const v = (url || '').trim();
  return v && !STOCK_IMAGES.has(v) ? v : null;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_BYTES = 10 * 1024 * 1024;

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (data?.error === 'MEDIA_NOT_CONFIGURED') return 'Image uploads are not available right now. Please try again later.';
    return data?.message || (typeof data?.error === 'string' && !/^[A-Z_]+$/.test(data.error) ? data.error : fallback);
  } catch {
    return fallback;
  }
}

export async function uploadProfileImage(file: File, slot: 'avatar' | 'banner'): Promise<MemberProfile> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP or GIF image.');
  if (file.size > MAX_BYTES) throw new Error('This image is larger than 10 MB. Choose a smaller one.');

  const created = await fetch('/api/media/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contentType: file.type, size: file.size, fileName: file.name, kind: 'image' }),
  });
  if (!created.ok) throw new Error(await readError(created, 'Could not start the upload. Please try again.'));
  const { media, upload } = await created.json();

  const put = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: file });
  if (!put.ok) throw new Error('The upload did not finish. Check your connection and try again.');

  const done = await fetch(`/api/media/${media.id}/complete`, { method: 'POST' });
  if (!done.ok) throw new Error(await readError(done, 'Could not finish the upload. Please try again.'));

  return saveProfileImage(slot, `/api/profile-media/${media.id}`);
}

/** Saves (or with `null`, removes) the photo or cover. */
export async function saveProfileImage(slot: 'avatar' | 'banner', url: string | null): Promise<MemberProfile> {
  const res = await fetch('/api/profiles', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates: { [`${slot}Url`]: url ?? '' } }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Could not save the image. Please try again.'));
  const data = await res.json();
  return data.member;
}
