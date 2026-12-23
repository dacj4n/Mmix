import type { Device, PlayMode, PlayRequest } from '@mmix/core';

export type DeviceStatus = {
  deviceId: string;
  online: boolean;
  state: 'idle' | 'playing' | 'paused' | 'buffering' | 'stopped' | 'error';
  positionMs?: number;
  durationMs?: number;
  volume?: number;
  audioId?: string;
  mode?: PlayMode;
  speed?: number;
  errorMessage?: string;
};

export interface DeviceAdapter {
  readonly id: string;
  readonly name: string;

  listDevices(): Promise<Device[]>;
  getDeviceStatus(deviceId: string): Promise<DeviceStatus>;

  play(deviceId: string, request: PlayRequest): Promise<void>;
  pause(deviceId: string): Promise<void>;
  resume(deviceId: string): Promise<void>;
  stop(deviceId: string): Promise<void>;
  seek(deviceId: string, positionMs: number): Promise<void>;
  setVolume(deviceId: string, volume: number): Promise<void>;
  setMode(deviceId: string, mode: PlayMode): Promise<void>;
  setSpeed(deviceId: string, speed: number): Promise<void>;
}
