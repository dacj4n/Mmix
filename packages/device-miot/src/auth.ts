import { MI_ACCOUNT_BASE, MI_TOKEN_TTL_MS, userAgent } from './constants.js';
import { CookieJar } from './cookie.js';
import { createClientSign, extractNonce, parseXiaomiJson } from './crypto.js';
import { fetchText, locationHeader } from './http.js';
import type { ServiceTokenInfo } from './types.js';

type ServiceLoginResponse = {
  location?: string;
  ssecurity?: string;
  userId?: string | number;
  nonce?: string | number;
};

export async function exchangeServiceToken(
  passToken: string,
  userId: string,
  sid: string,
  deviceId: string,
  cUserId?: string,
): Promise<ServiceTokenInfo> {
  const jar = new CookieJar();
  jar.set('passToken', passToken);
  jar.set('userId', userId);
  jar.set('deviceId', deviceId);
  jar.set('sdkVersion', '3.8.6');
  if (cUserId) {
    jar.set('cUserId', cUserId);
  }

  const url = new URL('/pass/serviceLogin', MI_ACCOUNT_BASE);
  url.searchParams.set('sid', sid);
  url.searchParams.set('_json', 'true');

  const response = await fetchText(url.toString(), {
    headers: {
      'User-Agent': userAgent(deviceId),
      Cookie: jar.header(),
    },
  });
  jar.setFromHeaders(response.headers);
  if (response.status === 401) {
    throw new Error('MI_ACCOUNT_EXPIRED');
  }
  if (!response.ok) {
    throw new Error(`XIAOMI_HTTP_${response.status}`);
  }

  const raw = await response.text();
  const data = parseXiaomiJson<ServiceLoginResponse>(raw);
  if (!data.location) {
    throw new Error('MI_ACCOUNT_EXPIRED');
  }

  const ssecurity = jar.get('ssecurity') ?? data.ssecurity;
  if (!ssecurity) {
    throw new Error('MI_ACCOUNT_EXPIRED');
  }

  const nonce = extractNonce(raw);
  const clientSign = createClientSign(nonce, ssecurity);
  const target = new URL(data.location);
  target.searchParams.set('_userIdNeedEncrypt', 'true');
  target.searchParams.set('clientSign', clientSign);

  let current = target.toString();
  for (let index = 0; index < 5; index += 1) {
    const next = await fetchText(current, {
      headers: {
        'User-Agent': userAgent(deviceId),
        Cookie: jar.header(),
      },
    });
    jar.setFromHeaders(next.headers);
    if (next.status === 401) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
    if (next.status >= 500) {
      throw new Error(`XIAOMI_HTTP_${next.status}`);
    }
    const redirect = locationHeader(next);
    if (!redirect) {
      break;
    }
    current = redirect;
  }

  const serviceToken = jar.get('serviceToken');
  if (!serviceToken) {
    throw new Error('MI_ACCOUNT_EXPIRED');
  }

  return {
    serviceToken,
    ssecurity,
    userId: jar.get('userId') ?? data.userId?.toString() ?? userId,
    expiresAt: new Date(Date.now() + MI_TOKEN_TTL_MS).toISOString(),
  };
}
