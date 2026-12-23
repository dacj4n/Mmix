export const MI_ACCOUNT_BASE = 'https://account.xiaomi.com';
export const MI_MINA_BASE = 'https://api2.mina.mi.com';

export const MI_QR_SID = 'mijia';
export const MI_SERVICE_SIDS = ['micoapi', 'xiaomiio'] as const;
export const MI_DEFAULT_SERVICE_SID = 'micoapi';

export const MI_USER_AGENT =
  'Android-7.1.1-1.0.0-ONEPLUS A3010-136-{deviceId} APP/xiaomi.smarthome APPV/62830';

export const MI_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
export const MI_QR_TIMEOUT_MS = 25_000;
export const MI_REQUEST_TIMEOUT_MS = 15_000;
export const MI_DEFAULT_VOLUME = 30;

export const APP_MEDIA = 'app_android';
export const LEGACY_APP_MEDIA = 'app_ios';
export const PLAYER_UBUS_PATH = 'mediaplayer';
export const APP_REQUEST_ID_PREFIX = 'app_android_';

export const LOOP_MODE_DEVICE_VALUES = {
  single: 0,
  loop: 1,
  order: 2,
  random: 3,
} as const;

export const MUSIC_API_MODELS = [
  'X08C',
  'X08E',
  'X8S',
  'X8F',
  'X4B',
  'LX05',
  'OH11',
  'OH2',
  'OH2P',
  'X6A',
  'LX04',
  'L05B',
  'L05C',
  'LX06',
  'L06A',
  'X08A',
  'X10A',
  'L15A',
  'L16A',
  'L17A',
] as const;

export const DEFAULT_MUSIC_AUDIO_ID = '1732418460076477549';
export const MUSIC_CP_ID = '355454500';

export function userAgent(deviceId: string): string {
  return MI_USER_AGENT.replace('{deviceId}', deviceId);
}
