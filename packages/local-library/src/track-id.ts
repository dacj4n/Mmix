import { createHash } from 'node:crypto';

export function normalizeRelativePath(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

export function createLocalTrackId(rootId: string, relativePath: string): string {
  return createHash('sha1')
    .update(`${rootId.toLowerCase()}:${normalizeRelativePath(relativePath)}`)
    .digest('hex');
}
