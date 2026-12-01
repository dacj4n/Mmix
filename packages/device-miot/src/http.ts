import { MI_REQUEST_TIMEOUT_MS } from './constants.js';

type RedirectMode = 'follow' | 'manual' | 'error';

export type FetchOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  redirect?: RedirectMode;
  timeoutMs?: number;
};

export async function fetchText(url: string, options: FetchOptions = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? MI_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      method: options.method ?? 'GET',
      headers: options.headers,
      body: options.body,
      redirect: options.redirect ?? 'manual',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function locationHeader(response: Response): string | undefined {
  const location = response.headers.get('location');
  if (!location) {
    return undefined;
  }
  return new URL(location, response.url).toString();
}
