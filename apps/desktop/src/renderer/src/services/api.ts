export type CoreConfig = {
  url: string | null;
  token: string | null;
  error: string | null;
};

export type Health = {
  status: 'ok';
  service: 'mmix-core';
  version: string;
  uptimeSeconds: number;
  database: 'ok';
  timestamp: string;
};

export type AppInfo = {
  version: string;
  platform: string;
  isPackaged: boolean;
};

export type ProviderUser = {
  id: string;
  displayName: string;
  avatarUrl?: string;
};

export type AuthMe = {
  authenticated: boolean;
  user?: ProviderUser;
  error?: string;
};

export type LoginQr = {
  key: string;
  image: string;
  expiresAt?: string;
};

export type LoginPoll = {
  status: 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error';
  message?: string;
  user?: ProviderUser;
  cookie?: string;
};

export type Track = {
  id: string;
  provider: string;
  providerTrackId: string;
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  playable?: boolean;
};

export type Playlist = {
  id: string;
  provider: string;
  providerPlaylistId: string;
  name: string;
  coverUrl?: string;
  trackCount?: number;
  isFavorite?: boolean;
};

export type Page<T> = {
  items: T[];
  offset: number;
  limit: number;
  total?: number;
  hasMore: boolean;
};

export type PlayMode = 'order' | 'loop' | 'random' | 'single';
export type PlaybackTarget = { type: 'local' } | { type: 'device'; deviceId: string };
export type LoginStatus = 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error';

export type PlaybackSession = {
  id: string;
  revision: number;
  targetType: 'local' | 'device';
  deviceId?: string;
  state: string;
  positionMs: number;
  durationMs?: number;
  volume?: number;
  mode: PlayMode;
  speed?: number;
  queueId?: string;
  queueIndex?: number;
  trackId: string;
  errorCode?: string;
  errorMessage?: string;
};

export type QueueView = {
  id: string;
  title: string;
  sourceType: string;
  sourceId?: string;
  currentIndex: number;
  mode: PlayMode;
  revision: number;
  total: number;
};

export type QueueDetail = QueueView & {
  tracks: Track[];
};

export type PlaybackResponse = {
  session: PlaybackSession;
  track: Track;
  queue: QueueView;
  mediaPath: string;
};

export type PlaybackStatus = {
  session: PlaybackSession | null;
  track?: Track;
  queue?: QueueView;
};

let cachedCore: CoreConfig | null = null;

export async function readCoreConfig(): Promise<CoreConfig> {
  if (!cachedCore) {
    cachedCore = await window.mmix.getCoreConfig();
  }

  return cachedCore;
}

export async function readAppInfo(): Promise<AppInfo> {
  return window.mmix.getAppInfo();
}

export async function getCoreBaseUrl(): Promise<string> {
  const config = await readCoreConfig();
  if (!config.url) {
    throw new Error(config.error ?? 'Core Service is not ready');
  }

  return config.url;
}

export async function fetchHealth(config: CoreConfig): Promise<Health> {
  if (!config.url) {
    throw new Error(config.error ?? 'Core Service is not ready');
  }

  const response = await fetch(`${config.url}/api/v1/health`, {
    headers: config.token ? { Authorization: `Bearer ${config.token}` } : undefined,
  });

  if (!response.ok) {
    throw new Error(`Core Service returned HTTP ${response.status}`);
  }

  return (await response.json()) as Health;
}

export async function mediaUrl(path: string): Promise<string> {
  return `${await getCoreBaseUrl()}${path}`;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const config = await readCoreConfig();
  if (!config.url) {
    throw new Error(config.error ?? 'Core Service is not ready');
  }

  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${config.token ?? ''}`);
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${config.url}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? `请求失败 (HTTP ${response.status})`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function jsonRequest<T>(path: string, method: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    body: JSON.stringify(body),
  });
}

export function authMe(): Promise<AuthMe> {
  return request<AuthMe>('/api/v1/auth/netease/me');
}

export function createNeteaseQr(): Promise<LoginQr> {
  return request<LoginQr>('/api/v1/auth/netease/qr', { method: 'POST' });
}

export function pollNeteaseQr(key: string): Promise<LoginPoll> {
  return request<LoginPoll>(`/api/v1/auth/netease/qr/${encodeURIComponent(key)}`);
}

export function loginWithCookie(cookie: string): Promise<AuthMe> {
  return jsonRequest<AuthMe>('/api/v1/auth/netease/cookie', 'POST', { cookie });
}

export function logoutNetease(): Promise<{ ok: true }> {
  return request<{ ok: true }>('/api/v1/auth/netease/logout', { method: 'POST' });
}

export function searchTracks(query: string): Promise<Page<Track>> {
  return request<Page<Track>>(`/api/v1/search?q=${encodeURIComponent(query)}&limit=50`);
}

export async function getPlaylists(): Promise<Playlist[]> {
  const result = await request<{ items: Playlist[] }>('/api/v1/playlists');
  return result.items;
}

export function getPlaylist(id: string): Promise<Playlist> {
  return request<Playlist>(`/api/v1/playlists/${encodeURIComponent(id)}`);
}

export function getPlaylistTracks(id: string, offset = 0, limit = 200): Promise<Page<Track>> {
  return request<Page<Track>>(
    `/api/v1/playlists/${encodeURIComponent(id)}/tracks?offset=${offset}&limit=${limit}`,
  );
}

export function getFavorites(offset = 0, limit = 200): Promise<Page<Track>> {
  return request<Page<Track>>(`/api/v1/favorites?offset=${offset}&limit=${limit}`);
}

export type Lyrics = {
  original: string;
  translated?: string;
};

export function getLyrics(trackId: string): Promise<Lyrics | null> {
  return request<Lyrics | null>(`/api/v1/tracks/${encodeURIComponent(trackId)}/lyrics`);
}

export function addFavorite(trackId: string): Promise<{ ok: true }> {
  return jsonRequest<{ ok: true }>('/api/v1/favorites', 'POST', { trackId });
}

export function removeFavorite(trackId: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/api/v1/favorites/${encodeURIComponent(trackId)}`, {
    method: 'DELETE',
  });
}

export function playTrack(
  trackId: string,
  target: PlaybackTarget = { type: 'local' },
  mode: PlayMode = 'order',
): Promise<PlaybackResponse> {
  return jsonRequest<PlaybackResponse>('/api/v1/player/play', 'POST', {
    trackId,
    target,
    mode,
  });
}

export function playPlaylist(
  playlistId: string,
  target: PlaybackTarget = { type: 'local' },
  startIndex = 0,
  mode: PlayMode = 'order',
): Promise<PlaybackResponse> {
  return jsonRequest<PlaybackResponse>('/api/v1/player/queue/play', 'POST', {
    source: { type: 'netease-playlist', id: playlistId },
    startIndex,
    target,
    mode,
  });
}

export function playTrackList(
  trackIds: string[],
  title: string,
  target: PlaybackTarget = { type: 'local' },
  startIndex = 0,
  mode: PlayMode = 'order',
): Promise<PlaybackResponse> {
  return jsonRequest<PlaybackResponse>('/api/v1/player/queue/play', 'POST', {
    source: { type: 'tracks', trackIds, title },
    startIndex,
    target,
    mode,
  });
}

export function playQueueAt(
  queueId: string,
  startIndex: number,
  target: PlaybackTarget = { type: 'local' },
  mode: PlayMode = 'order',
): Promise<PlaybackResponse> {
  return jsonRequest<PlaybackResponse>('/api/v1/player/queue/play', 'POST', {
    source: { type: 'queue', id: queueId },
    startIndex,
    target,
    mode,
  });
}

export function getQueue(sessionId?: string): Promise<{ queue: QueueDetail }> {
  const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
  return request<{ queue: QueueDetail }>(`/api/v1/player/queue${query}`);
}

export function getPlayerStatus(): Promise<PlaybackStatus> {
  return request<PlaybackStatus>('/api/v1/player/status');
}

export function getPlayerDeviceStatus(
  sessionId: string,
): Promise<{ session: PlaybackSession | null; device: DeviceStatusView | null }> {
  return request(`/api/v1/player/device-status?sessionId=${encodeURIComponent(sessionId)}`);
}

export function pausePlayer(
  sessionId: string,
  revision: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/pause', 'POST', { sessionId, revision });
}

export function resumePlayer(
  sessionId: string,
  revision: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/resume', 'POST', { sessionId, revision });
}

export function stopPlayer(
  sessionId: string,
  revision: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/stop', 'POST', { sessionId, revision });
}

export function nextTrack(
  sessionId: string,
  revision: number,
): Promise<PlaybackResponse | { session: null }> {
  return jsonRequest('/api/v1/player/next', 'POST', { sessionId, revision });
}

export function previousTrack(
  sessionId: string,
  revision: number,
): Promise<PlaybackResponse | { session: null }> {
  return jsonRequest('/api/v1/player/previous', 'POST', { sessionId, revision });
}

export function endedTrack(
  sessionId: string,
  revision: number,
): Promise<PlaybackResponse | { session: null }> {
  return jsonRequest('/api/v1/player/ended', 'POST', { sessionId, revision });
}

export function seekPlayer(
  sessionId: string,
  revision: number,
  positionMs: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/seek', 'POST', { sessionId, revision, positionMs });
}

export function setPlayerVolume(
  sessionId: string,
  revision: number,
  volume: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/volume', 'POST', { sessionId, revision, volume });
}

export function setPlayerMode(
  sessionId: string,
  revision: number,
  mode: PlayMode,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/mode', 'POST', { sessionId, revision, mode });
}

export function setPlayerSpeed(
  sessionId: string,
  revision: number,
  speed: number,
): Promise<{ session: PlaybackSession }> {
  return jsonRequest('/api/v1/player/speed', 'POST', { sessionId, revision, speed });
}

export function sendProgress(
  sessionId: string,
  revision: number,
  positionMs: number,
): Promise<{ ok: true }> {
  return jsonRequest('/api/v1/player/progress', 'POST', { sessionId, revision, positionMs });
}

export function switchPlayerTarget(
  sessionId: string,
  revision: number,
  target: PlaybackTarget,
  positionMs: number,
  volume?: number,
): Promise<PlaybackResponse> {
  return jsonRequest('/api/v1/player/target', 'POST', {
    sessionId,
    revision,
    target,
    positionMs,
    ...(volume === undefined ? {} : { volume }),
  });
}

export type XiaomiQrChallenge = {
  sessionId: string;
  imageUrl: string;
  loginUrl?: string;
};

export type XiaomiStatus = {
  loggedIn: boolean;
  userId?: string;
  expiresAt?: string;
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

export type DeviceView = {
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

export type DeviceStatusView = {
  deviceId: string;
  online: boolean;
  state: 'idle' | 'playing' | 'paused' | 'buffering' | 'stopped' | 'error';
  positionMs?: number;
  durationMs?: number;
  volume?: number;
  audioId?: string;
  mode?: PlayMode;
  errorMessage?: string;
};

export type MediaConfig = {
  host: string;
  port: number;
  baseUrl: string;
};

export type NetworkInterface = {
  name: string;
  address: string;
};

export function createXiaomiQr(): Promise<XiaomiQrChallenge> {
  return jsonRequest('/api/v1/auth/xiaomi/qr', 'POST', {});
}

export function pollXiaomiQr(
  sessionId: string,
): Promise<{ status: LoginStatus; message?: string }> {
  return request(`/api/v1/auth/xiaomi/qr/${encodeURIComponent(sessionId)}`);
}

export function getXiaomiStatus(validate = false): Promise<XiaomiStatus> {
  return request(validate ? '/api/v1/auth/xiaomi/status?validate=1' : '/api/v1/auth/xiaomi/status');
}

export function logoutXiaomi(): Promise<{ ok: true }> {
  return jsonRequest('/api/v1/auth/xiaomi/logout', 'POST', {});
}

export function listDevices(): Promise<{ devices: DeviceView[] }> {
  return request('/api/v1/devices');
}

export function refreshDevices(): Promise<{ devices: DeviceView[] }> {
  return jsonRequest('/api/v1/devices/refresh', 'POST', {});
}

export function getDeviceStatus(deviceId: string): Promise<DeviceStatusView> {
  return request(`/api/v1/devices/${encodeURIComponent(deviceId)}/status`);
}

export function getMediaConfig(): Promise<MediaConfig> {
  return request('/api/v1/media/config');
}

export function getNetworkInterfaces(): Promise<{ interfaces: NetworkInterface[] }> {
  return request('/api/v1/network/interfaces');
}

export function updateMediaConfig(host: string, port?: number): Promise<MediaConfig> {
  return jsonRequest('/api/v1/media/config', 'POST', {
    host,
    ...(port === undefined ? {} : { port }),
  });
}

export function testPlayDevice(deviceId: string): Promise<{ url: string }> {
  return jsonRequest(`/api/v1/devices/${encodeURIComponent(deviceId)}/test-play`, 'POST', {});
}

export function stopDevice(deviceId: string): Promise<{ ok: true }> {
  return jsonRequest(`/api/v1/devices/${encodeURIComponent(deviceId)}/stop`, 'POST', {});
}

export type MinaDeviceInfo = {
  deviceID: string;
  name?: string;
  alias?: string;
  model?: string;
  hardware?: string;
  presence?: string | number | boolean;
  miotDID?: string;
  [key: string]: unknown;
};

export function getDeviceInfo(deviceId: string): Promise<{ device: MinaDeviceInfo | null }> {
  return request(`/api/v1/devices/${encodeURIComponent(deviceId)}/info`);
}

export function setDeviceVolume(deviceId: string, volume: number): Promise<{ volume: number }> {
  return jsonRequest(`/api/v1/devices/${encodeURIComponent(deviceId)}/volume`, 'POST', { volume });
}

export function playDevice(deviceId: string): Promise<{ ok: true }> {
  return jsonRequest(`/api/v1/devices/${encodeURIComponent(deviceId)}/play`, 'POST', {});
}

export function pauseDevice(deviceId: string): Promise<{ ok: true }> {
  return jsonRequest(`/api/v1/devices/${encodeURIComponent(deviceId)}/pause`, 'POST', {});
}

export function getLastDeviceResponse(): Promise<{ response: unknown }> {
  return request('/api/v1/devices/last-response');
}

export type LocalFolder = {
  id: string;
  path: string;
  isDefault: boolean;
  enabled: boolean;
  scanStatus: string;
  lastScanAt?: string;
  errorMessage?: string;
};

export type LocalTrack = Track & {
  localFileId: string;
  rootId: string;
  hasCover: boolean;
  missing: boolean;
  fileName: string;
};

export type LocalScanStatus = {
  running: boolean;
  scanned: number;
  total: number;
  currentRoot?: string;
  lastError?: string;
  finishedAt?: string;
};

export type LocalPlaylist = {
  id: string;
  title: string;
  count: number;
};

export function listLocalFolders(): Promise<{ folders: LocalFolder[] }> {
  return request('/api/v1/local/folders');
}

export function addLocalFolder(path: string, isDefault = false): Promise<LocalFolder> {
  return jsonRequest('/api/v1/local/folders', 'POST', { path, isDefault });
}

export function removeLocalFolder(id: string): Promise<{ ok: true }> {
  return jsonRequest(`/api/v1/local/folders/${encodeURIComponent(id)}`, 'DELETE', {});
}

export function scanLocalFolders(): Promise<LocalScanStatus> {
  return jsonRequest('/api/v1/local/scan', 'POST', {});
}

export function getLocalScanStatus(): Promise<LocalScanStatus> {
  return request('/api/v1/local/scan/status');
}

export function listLocalTracks(query?: string, limit = 2000): Promise<{ tracks: LocalTrack[] }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) {
    params.set('query', query);
  }
  return request(`/api/v1/local/tracks?${params.toString()}`);
}

export function listLocalPlaylists(): Promise<{ playlists: LocalPlaylist[] }> {
  return request('/api/v1/local/playlists');
}
