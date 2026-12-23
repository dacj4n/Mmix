import type { LoginStatus } from '@mmix/core';

export type ServiceTokenInfo = {
  serviceToken: string;
  ssecurity: string;
  userId: string;
  expiresAt: string;
};

export type MiotCredentials = {
  userId: string;
  passToken?: string;
  cUserId?: string;
  deviceId: string;
  services: Partial<Record<'micoapi' | 'xiaomiio', ServiceTokenInfo>>;
};

export type QrChallenge = {
  sessionId: string;
  imageUrl: string;
  loginUrl?: string;
  pollUrl: string;
  deviceId: string;
};

export type QrResult = {
  status: LoginStatus;
  credentials?: MiotCredentials;
  message?: string;
};

export type MinaDeviceRaw = {
  deviceID: string;
  name?: string;
  alias?: string;
  model?: string;
  hardware?: string;
  presence?: string | number | boolean;
  miotDID?: string;
};

export type MinaStatusInfo = {
  status?: number | string;
  volume?: number;
  loop_type?: number;
  media_type?: number;
  list_id?: number;
  track_list?: string[];
  extra_track_list?: unknown[];
  play_song_detail?: {
    position?: number;
    duration?: number;
    totalDuration?: number;
    audio_id?: number | string;
    musicID?: number | string;
    title?: string;
    artist?: string;
    album?: string;
    cover?: string;
  };
};
