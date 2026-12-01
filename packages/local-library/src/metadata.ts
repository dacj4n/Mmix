import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { parseFile } from 'music-metadata';

export type ParsedMetadata = {
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  format?: string;
  bitrate?: number;
  sampleRate?: number;
  channels?: number;
  coverCachePath?: string;
  mimeType?: string;
};

export function metadataFallback(fileName: string): ParsedMetadata {
  return {
    title: fileName.replace(/\.[^.]+$/, ''),
    artists: ['未知歌手'],
    album: '未知专辑',
  };
}

function coverExtension(mimeType?: string): string {
  if (mimeType?.includes('png')) {
    return '.png';
  }
  if (mimeType?.includes('jpeg')) {
    return '.jpg';
  }
  if (mimeType?.includes('webp')) {
    return '.webp';
  }
  return '.jpg';
}

export async function parseAudioMetadata(
  filePath: string,
  coverDir: string,
): Promise<ParsedMetadata> {
  const fallback = metadataFallback(filePath.split(/[\\/]/).at(-1) ?? '未命名歌曲');

  try {
    const metadata = await parseFile(filePath);
    const picture = metadata.common.picture?.[0];
    let coverCachePath: string | undefined;

    if (picture?.data?.length && picture.data.length <= 8 * 1024 * 1024) {
      await mkdir(coverDir, { recursive: true });
      const name =
        createHash('sha1').update(filePath).digest('hex') + coverExtension(picture.format);
      coverCachePath = join(coverDir, name);
      await writeFile(coverCachePath, picture.data);
    }

    const bitrate = metadata.format.bitrate ? Math.round(metadata.format.bitrate) : undefined;

    return {
      title: metadata.common.title?.trim() || fallback.title,
      artists: metadata.common.artists?.length ? metadata.common.artists : fallback.artists,
      album: metadata.common.album?.trim() || fallback.album,
      durationMs: metadata.format.duration
        ? Math.round(metadata.format.duration * 1000)
        : undefined,
      format: metadata.format.codec ?? extname(filePath).slice(1).toUpperCase(),
      bitrate: bitrate && bitrate > 10000 ? Math.round(bitrate / 1000) : bitrate,
      sampleRate: metadata.format.sampleRate,
      channels: metadata.format.numberOfChannels,
      coverCachePath,
      mimeType: picture?.format,
    };
  } catch {
    return fallback;
  }
}
