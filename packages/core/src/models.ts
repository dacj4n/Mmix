export type ProviderId = 'netease' | 'local' | (string & {});

export type PlayMode = 'order' | 'loop' | 'random' | 'single';

export type PlaybackTarget = { type: 'local' } | { type: 'device'; deviceId: string };

export type Track = {
  id: string;
  provider: ProviderId;
  providerTrackId: string;
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  lyricAvailable?: boolean;
  playable?: boolean;
};

export type Playlist = {
  id: string;
  provider: ProviderId;
  providerPlaylistId: string;
  name: string;
  coverUrl?: string;
  trackCount?: number;
  isFavorite?: boolean;
};

export type PageInput = {
  offset: number;
  limit: number;
};

export type Page<T> = {
  items: T[];
  offset: number;
  limit: number;
  total?: number;
  hasMore: boolean;
};

export type ProviderUser = {
  id: string;
  displayName: string;
  avatarUrl?: string;
};

export type LoginQr = {
  key: string;
  image: string;
  expiresAt?: string;
};

export type LoginStatus = 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error';

export type ResolvedStream = {
  url: string;
  mimeType?: string;
  headers?: Record<string, string>;
  expiresAt?: string;
  contentLength?: number;
  bitrate?: number;
};

export type DeviceCapabilities = {
  playUrl: boolean;
  playMusicApi: boolean;
  pause: boolean;
  resume: boolean;
  stop: boolean;
  seek: boolean;
  volume: boolean;
  playMode: boolean;
  speed: boolean;
};

export type Device = {
  id: string;
  provider: 'miot';
  providerDeviceId: string;
  name: string;
  model?: string;
  accountId: string;
  online: boolean;
  capabilities: DeviceCapabilities;
  lastSeenAt?: string;
};

export type PlayRequest = {
  deviceId: string;
  url: string;
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  durationMs?: number;
  positionMs?: number;
  volume?: number;
  mode?: PlayMode;
  speed?: number;
};

export type HealthResponse = {
  status: 'ok';
  service: 'mmix-core';
  version: string;
  uptimeSeconds: number;
  database: 'ok';
  timestamp: string;
};
