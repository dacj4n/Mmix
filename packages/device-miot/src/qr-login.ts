import { randomDeviceId } from './crypto.js';
import { MI_ACCOUNT_BASE, MI_QR_SID, MI_QR_TIMEOUT_MS, userAgent } from './constants.js';
import { CookieJar } from './cookie.js';
import { parseXiaomiJson } from './crypto.js';
import { fetchText } from './http.js';
import { exchangeServiceToken } from './auth.js';
import type { LoginStatus } from '@mmix/core';
import type { MiotCredentials, QrChallenge, QrResult, ServiceTokenInfo } from './types.js';

type ServiceLoginQrResponse = {
  qs?: string;
  sign?: string;
  _sign?: string;
  callback?: string;
};

type LoginUrlResponse = {
  code?: number;
  qr?: string;
  loginUrl?: string;
  lp?: string;
  message?: string;
};

type PollResponse = {
  code?: number;
  passToken?: string;
  userId?: string | number;
  cUserId?: string | number;
  message?: string;
};

export class MiotQrLogin {
  private readonly challenges = new Map<string, QrChallenge>();
  private readonly failures = new Map<string, number>();

  async create(): Promise<QrChallenge> {
    const deviceId = randomDeviceId();
    const jar = new CookieJar();
    jar.set('sdkVersion', '3.8.6');
    jar.set('deviceId', deviceId);

    const url = new URL('/pass/serviceLogin', MI_ACCOUNT_BASE);
    url.searchParams.set('sid', MI_QR_SID);
    url.searchParams.set('_json', 'true');

    const response = await fetchText(url.toString(), {
      headers: {
        'User-Agent': userAgent(deviceId),
        Cookie: jar.header(),
      },
    });
    jar.setFromHeaders(response.headers);
    const login = parseXiaomiJson<ServiceLoginQrResponse>(await response.text());
    const sign = login.sign ?? login._sign;
    if (!login.qs || !sign) {
      throw new Error('小米二维码初始化失败');
    }

    const qrUrl = new URL('/longPolling/loginUrl', MI_ACCOUNT_BASE);
    const params = new URLSearchParams(login.qs.replace(/^\?/, ''));
    for (const [key, value] of params) {
      qrUrl.searchParams.set(key, value);
    }
    qrUrl.searchParams.set('_qrsize', '240');
    qrUrl.searchParams.set('sid', MI_QR_SID);
    qrUrl.searchParams.set('_sign', sign);
    qrUrl.searchParams.set('callback', login.callback ?? '');
    qrUrl.searchParams.set('_json', 'true');
    qrUrl.searchParams.set('_dc', String(Date.now()));

    const qrResponse = await fetchText(qrUrl.toString(), {
      headers: {
        'User-Agent': userAgent(deviceId),
        Cookie: jar.header(),
      },
    });
    jar.setFromHeaders(qrResponse.headers);
    const data = parseXiaomiJson<LoginUrlResponse>(await qrResponse.text());
    if (data.code !== 0 || (!data.qr && !data.loginUrl) || !data.lp) {
      throw new Error(data.message ?? '小米二维码获取失败');
    }

    const challenge: QrChallenge = {
      sessionId: deviceId,
      deviceId,
      imageUrl: data.qr ?? data.loginUrl ?? '',
      loginUrl: data.loginUrl,
      pollUrl: data.lp,
    };
    this.challenges.set(challenge.sessionId, challenge);
    this.failures.set(challenge.sessionId, 0);
    return challenge;
  }

  getChallenge(sessionId: string): QrChallenge | undefined {
    return this.challenges.get(sessionId);
  }

  async poll(sessionId: string): Promise<QrResult> {
    const challenge = this.challenges.get(sessionId);
    if (!challenge) {
      return { status: 'expired', message: '二维码会话不存在' };
    }

    let text: string;
    try {
      const response = await fetchText(challenge.pollUrl, {
        method: 'GET',
        headers: {
          'User-Agent': userAgent(challenge.deviceId),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        timeoutMs: MI_QR_TIMEOUT_MS,
      });
      if (response.status === 403) {
        return this.finish(sessionId, 'expired', '二维码已过期');
      }
      if (response.status >= 400) {
        return this.finish(sessionId, 'error', '二维码轮询失败');
      }
      text = await response.text();
    } catch {
      return { status: 'waiting' };
    }

    if (!text.trim()) {
      return { status: 'waiting' };
    }

    let data: PollResponse;
    try {
      data = parseXiaomiJson<PollResponse>(text);
    } catch {
      return { status: 'waiting' };
    }

    if (data.passToken && data.userId) {
      const userId = String(data.userId);
      const cUserId = data.cUserId ? String(data.cUserId) : undefined;
      const services: MiotCredentials['services'] = {};
      for (const sid of ['micoapi', 'xiaomiio'] as const) {
        const token: ServiceTokenInfo = await exchangeServiceToken(
          data.passToken,
          userId,
          sid,
          challenge.deviceId,
          cUserId,
        );
        services[sid] = token;
      }

      this.challenges.delete(sessionId);
      this.failures.delete(sessionId);
      return {
        status: 'confirmed',
        credentials: {
          userId,
          passToken: data.passToken,
          cUserId,
          deviceId: challenge.deviceId,
          services,
        },
      };
    }

    if (data.code !== 0) {
      const count = (this.failures.get(sessionId) ?? 0) + 1;
      this.failures.set(sessionId, count);
      if (count >= 2) {
        return this.finish(sessionId, 'expired', data.message ?? '二维码已过期');
      }
    } else {
      this.failures.set(sessionId, 0);
    }

    return { status: 'waiting' };
  }

  private finish(sessionId: string, status: LoginStatus, message: string): QrResult {
    this.challenges.delete(sessionId);
    this.failures.delete(sessionId);
    return { status, message };
  }
}
