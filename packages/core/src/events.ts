export type ServerEventType =
  | 'hello'
  | 'player.status'
  | 'queue.status'
  | 'device.status'
  | 'local.scan.progress'
  | 'cast.progress'
  | 'auth.qr'
  | 'error';

export type ServerEvent<T = unknown> = {
  type: ServerEventType;
  sessionId?: string;
  revision?: number;
  data: T;
  timestamp: string;
};

export function createServerEvent<T>(
  type: ServerEventType,
  data: T,
  options: { sessionId?: string; revision?: number } = {},
): ServerEvent<T> {
  return {
    type,
    data,
    timestamp: new Date().toISOString(),
    ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
    ...(options.revision === undefined ? {} : { revision: options.revision }),
  };
}
