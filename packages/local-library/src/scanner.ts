import { readdir, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';

export const SUPPORTED_EXTENSIONS = [
  '.mp3',
  '.flac',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
] as const;

export type ScannedFile = {
  relativePath: string;
  absolutePath: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  mtimeMs: number;
};

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'AppData',
  '$RECYCLE.BIN',
  'System Volume Information',
]);

export function isSupportedAudio(path: string): boolean {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(extname(path).toLowerCase());
}

export async function scanDirectory(root: string): Promise<ScannedFile[]> {
  const rootPath = resolve(root);
  const results: ScannedFile[] = [];

  async function walk(directory: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
        continue;
      }

      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!entry.isFile() || !isSupportedAudio(entry.name)) {
        continue;
      }

      try {
        const info = await stat(fullPath);
        if (!info.isFile()) {
          continue;
        }
        const relativePath = relative(rootPath, fullPath).split(sep).join('/');
        results.push({
          relativePath,
          absolutePath: fullPath,
          fileName: entry.name,
          extension: extname(entry.name).toLowerCase().slice(1),
          sizeBytes: info.size,
          mtimeMs: Math.round(info.mtimeMs),
        });
      } catch {
        /* 单文件读取失败不影响整体扫描 */
      }
    }
  }

  await walk(rootPath);
  return results;
}
