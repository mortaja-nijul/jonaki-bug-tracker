import { rules } from '../config';
import { badRequest } from '../errors';

/** Looks at the first bytes of the file. The file name and the type sent by the browser are not trusted. */
export function pictureType(base64: string): string {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw badRequest('This picture could not be read.');
  if (base64.length * 0.75 > rules.pictureBytes) throw badRequest('The picture can be up to 2 MB.');
  const start = atob(base64.slice(0, 24));
  if (start.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return 'image/webp';
  throw badRequest('Use a PNG, JPG or WebP picture.');
}
