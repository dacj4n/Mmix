import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const providerAccounts = sqliteTable(
  'provider_accounts',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    providerUserId: text('provider_user_id').notNull(),
    displayName: text('display_name').notNull(),
    encryptedPayload: blob('encrypted_payload', { mode: 'buffer' }).notNull(),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('provider_accounts_provider_user_unique').on(table.provider, table.providerUserId),
  ],
);

export const tracks = sqliteTable(
  'tracks',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    providerTrackId: text('provider_track_id').notNull(),
    title: text('title').notNull(),
    artistsJson: text('artists_json').notNull(),
    album: text('album'),
    durationMs: integer('duration_ms'),
    coverUrl: text('cover_url'),
    playable: integer('playable').notNull(),
    rawJson: text('raw_json'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('tracks_provider_track_unique').on(table.provider, table.providerTrackId),
    index('tracks_title_idx').on(table.title),
  ],
);

export const playlists = sqliteTable(
  'playlists',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    providerPlaylistId: text('provider_playlist_id').notNull(),
    accountId: text('account_id')
      .notNull()
      .references(() => providerAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    coverUrl: text('cover_url'),
    trackCount: integer('track_count'),
    isFavorite: integer('is_favorite').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('playlists_provider_playlist_unique').on(table.provider, table.providerPlaylistId),
  ],
);

export const playlistTracks = sqliteTable(
  'playlist_tracks',
  {
    playlistId: text('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    trackId: text('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    addedAt: text('added_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.playlistId, table.trackId] }),
    index('playlist_tracks_position_idx').on(table.playlistId, table.position),
  ],
);

export const favorites = sqliteTable(
  'favorites',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => providerAccounts.id, { onDelete: 'cascade' }),
    trackId: text('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.trackId] })],
);

export const localScanRoots = sqliteTable(
  'local_scan_roots',
  {
    id: text('id').primaryKey(),
    path: text('path').notNull(),
    isDefault: integer('is_default').notNull(),
    enabled: integer('enabled').notNull(),
    scanStatus: text('scan_status').notNull(),
    lastScanAt: text('last_scan_at'),
    errorMessage: text('error_message'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('local_scan_roots_path_unique').on(table.path)],
);

export const localFiles = sqliteTable(
  'local_files',
  {
    id: text('id').primaryKey(),
    trackId: text('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    rootId: text('root_id')
      .notNull()
      .references(() => localScanRoots.id, { onDelete: 'cascade' }),
    relativePath: text('relative_path').notNull(),
    absolutePath: text('absolute_path').notNull(),
    fileName: text('file_name').notNull(),
    extension: text('extension').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    mtimeMs: integer('mtime_ms').notNull(),
    format: text('format'),
    bitrate: integer('bitrate'),
    sampleRate: integer('sample_rate'),
    channels: integer('channels'),
    coverCachePath: text('cover_cache_path'),
    missing: integer('missing').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('local_files_root_path_unique').on(table.rootId, table.relativePath),
    index('local_files_track_idx').on(table.trackId),
    index('local_files_missing_idx').on(table.missing),
  ],
);

export const devices = sqliteTable(
  'devices',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => providerAccounts.id, { onDelete: 'cascade' }),
    providerDeviceId: text('provider_device_id').notNull(),
    name: text('name').notNull(),
    model: text('model'),
    online: integer('online').notNull(),
    capabilitiesJson: text('capabilities_json').notNull(),
    lastSeenAt: text('last_seen_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('devices_account_provider_unique').on(table.accountId, table.providerDeviceId),
  ],
);

export const playbackQueues = sqliteTable('playback_queues', {
  id: text('id').primaryKey(),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id'),
  title: text('title').notNull(),
  currentIndex: integer('current_index').notNull(),
  mode: text('mode').notNull(),
  revision: integer('revision').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const playbackQueueItems = sqliteTable(
  'playback_queue_items',
  {
    queueId: text('queue_id')
      .notNull()
      .references(() => playbackQueues.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    trackId: text('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.queueId, table.position] }),
    index('playback_queue_items_track_idx').on(table.trackId),
  ],
);

export const playbackSessions = sqliteTable(
  'playback_sessions',
  {
    id: text('id').primaryKey(),
    revision: integer('revision').notNull(),
    targetType: text('target_type').notNull(),
    deviceId: text('device_id').references(() => devices.id, { onDelete: 'set null' }),
    queueId: text('queue_id').references(() => playbackQueues.id, { onDelete: 'set null' }),
    queueIndex: integer('queue_index'),
    trackId: text('track_id')
      .notNull()
      .references(() => tracks.id),
    state: text('state').notNull(),
    positionMs: integer('position_ms').notNull(),
    durationMs: integer('duration_ms'),
    volume: integer('volume'),
    mode: text('mode'),
    speed: real('speed'),
    castGrantId: text('cast_grant_id'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('playback_sessions_target_state_idx').on(table.targetType, table.state),
    index('playback_sessions_device_state_idx').on(table.deviceId, table.state),
    index('playback_sessions_queue_idx').on(table.queueId),
    index('playback_sessions_created_idx').on(table.createdAt),
  ],
);

export const castGrants = sqliteTable('cast_grants', {
  id: text('id').primaryKey(),
  sessionId: text('session_id')
    .notNull()
    .references(() => playbackSessions.id, { onDelete: 'cascade' }),
  trackId: text('track_id')
    .notNull()
    .references(() => tracks.id),
  sourceType: text('source_type').notNull(),
  upstreamUrl: text('upstream_url'),
  upstreamHeaders: blob('upstream_headers', { mode: 'buffer' }),
  localFileId: text('local_file_id').references(() => localFiles.id, {
    onDelete: 'set null',
  }),
  mimeType: text('mime_type'),
  expiresAt: text('expires_at').notNull(),
  maxBytes: integer('max_bytes'),
  createdAt: text('created_at').notNull(),
});

export const remoteClients = sqliteTable('remote_clients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull(),
  lastIp: text('last_ip'),
  lastSeenAt: text('last_seen_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const pairingCodes = sqliteTable('pairing_codes', {
  id: text('id').primaryKey(),
  codeHash: text('code_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull(),
});

export const plugins = sqliteTable('plugins', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  version: text('version').notNull(),
  enabled: integer('enabled').notNull(),
  configJson: text('config_json').notNull(),
  permissionsJson: text('permissions_json').notNull(),
  installedAt: text('installed_at').notNull(),
});

export const playEvents = sqliteTable(
  'play_events',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    trackId: text('track_id').notNull(),
    targetType: text('target_type').notNull(),
    deviceId: text('device_id'),
    event: text('event').notNull(),
    positionMs: integer('position_ms'),
    errorCode: text('error_code'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('play_events_created_idx').on(table.createdAt)],
);
