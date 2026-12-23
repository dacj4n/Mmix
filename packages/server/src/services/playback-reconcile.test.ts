import { describe, expect, it } from 'vitest';
import {
  PENDING_RECONCILE_WINDOW_MS,
  clearPendingPlayStatus,
  clearPendingSeek,
  createReconcileState,
  markPendingPlayStatus,
  markPendingSeek,
  mergeDeviceProgress,
  reconcilePlayStatus,
  resolveMergedPosition,
} from './playback-reconcile.js';

describe('resolveMergedPosition', () => {
  it('keeps local position while the seek target is still pending', () => {
    const state = createReconcileState();
    markPendingSeek(state, 60_000, 1000);

    const position = resolveMergedPosition(
      state,
      { localPosition: 60_000, serverPosition: 20_000, duration: 180_000 },
      1000 + PENDING_RECONCILE_WINDOW_MS - 1,
    );

    expect(position).toBe(60_000);
    expect(state.pendingSeekTarget).toBe(60_000);
  });

  it('accepts the server position once it reaches the pending seek target', () => {
    const state = createReconcileState();
    markPendingSeek(state, 60_000, 1000);

    const position = resolveMergedPosition(
      state,
      { localPosition: 60_000, serverPosition: 59_500, duration: 180_000 },
      1500,
    );

    expect(position).toBe(60_000);
    expect(state.pendingSeekTarget).toBeNull();
    expect(state.progressHoldPosition).toBeNull();
  });

  it('adopts the server position when it is ahead', () => {
    const state = createReconcileState();

    const position = resolveMergedPosition(
      state,
      { localPosition: 10_000, serverPosition: 12_000, duration: 180_000 },
      2000,
    );

    expect(position).toBe(12_000);
    expect(state.progressHoldPosition).toBeNull();
  });

  it('keeps local position within tolerance', () => {
    const state = createReconcileState();

    const position = resolveMergedPosition(
      state,
      { localPosition: 10_000, serverPosition: 9_000, duration: 180_000 },
      2000,
    );

    expect(position).toBe(10_000);
    expect(state.progressHoldPosition).toBeNull();
  });

  it('holds local progress when the server lags by more than 2s', () => {
    const state = createReconcileState();

    const position = resolveMergedPosition(
      state,
      { localPosition: 10_000, serverPosition: 5_000, duration: 180_000 },
      2000,
    );

    expect(position).toBe(10_000);
    expect(state.progressHoldPosition).toBe(10_000);
  });

  it('keeps holding while the server stays behind the hold position', () => {
    const state = createReconcileState();
    state.progressHoldPosition = 10_000;

    const position = resolveMergedPosition(
      state,
      { localPosition: 11_000, serverPosition: 7_000, duration: 180_000 },
      2500,
    );

    expect(position).toBe(11_000);
    expect(state.progressHoldPosition).toBe(10_000);
  });

  it('releases the hold when the server catches up', () => {
    const state = createReconcileState();
    state.progressHoldPosition = 10_000;

    const position = resolveMergedPosition(
      state,
      { localPosition: 11_000, serverPosition: 9_000, duration: 180_000 },
      3000,
    );

    expect(position).toBe(11_000);
    expect(state.progressHoldPosition).toBeNull();
  });

  it('accepts a tail replay from the server', () => {
    const state = createReconcileState();
    state.progressHoldPosition = 59_000;

    const position = resolveMergedPosition(
      state,
      { localPosition: 59_500, serverPosition: 1000, duration: 60_000 },
      3000,
    );

    expect(position).toBe(1000);
    expect(state.progressHoldPosition).toBeNull();
  });
});

describe('reconcilePlayStatus', () => {
  it('keeps the pending state until the server catches up', () => {
    const state = createReconcileState();
    markPendingPlayStatus(state, 'paused', 1500, null, 1000);

    expect(reconcilePlayStatus(state, 'playing', null, 1200)).toBe('paused');
    expect(reconcilePlayStatus(state, 'paused', null, 1300)).toBe('paused');
    expect(state.pendingPlayStatus).toBeNull();
  });

  it('drops the pending state after the window expires', () => {
    const state = createReconcileState();
    markPendingPlayStatus(state, 'playing', 1500, null, 1000);

    expect(reconcilePlayStatus(state, 'paused', null, 2600)).toBe('paused');
    expect(state.pendingPlayStatus).toBeNull();
  });

  it('waits for an audio switch when switchFromAudioId is set', () => {
    const state = createReconcileState();
    markPendingPlayStatus(state, 'playing', 3000, 'audio-1', 1000);

    expect(reconcilePlayStatus(state, 'paused', 'audio-1', 1200)).toBe('playing');
    expect(reconcilePlayStatus(state, 'playing', 'audio-2', 1400)).toBe('playing');
    expect(state.pendingPlayStatus).toBeNull();
  });
});

describe('mergeDeviceProgress', () => {
  it('clears pending seek state when the audio track changes', () => {
    const state = createReconcileState();
    state.lastAudioId = 'audio-1';
    markPendingSeek(state, 60_000, 1000);
    state.progressHoldPosition = 50_000;

    const merged = mergeDeviceProgress(
      state,
      {
        localPosition: 60_000,
        localDuration: 180_000,
        serverPosition: 1000,
        serverDuration: 200_000,
        serverStatus: 'playing',
        serverAudioId: 'audio-2',
      },
      1200,
    );

    expect(merged).toEqual({ positionMs: 1000, status: 'playing', audioChanged: true });
    expect(state.pendingSeekTarget).toBeNull();
    expect(state.progressHoldPosition).toBeNull();
    expect(state.lastAudioId).toBe('audio-2');
  });

  it('uses the server position when not playing', () => {
    const state = createReconcileState();
    state.lastAudioId = 'audio-1';

    const merged = mergeDeviceProgress(
      state,
      {
        localPosition: 10_000,
        localDuration: 180_000,
        serverPosition: 8_000,
        serverDuration: 180_000,
        serverStatus: 'paused',
        serverAudioId: 'audio-1',
      },
      2000,
    );

    expect(merged.positionMs).toBe(8000);
    expect(state.progressHoldPosition).toBeNull();
  });

  it('merges positions while playing', () => {
    const state = createReconcileState();
    state.lastAudioId = 'audio-1';

    const merged = mergeDeviceProgress(
      state,
      {
        localPosition: 10_000,
        localDuration: 180_000,
        serverPosition: 5_000,
        serverDuration: 180_000,
        serverStatus: 'playing',
        serverAudioId: 'audio-1',
      },
      2000,
    );

    expect(merged.positionMs).toBe(10_000);
    expect(merged.audioChanged).toBe(false);
    expect(state.progressHoldPosition).toBe(10_000);
  });
});

describe('clear helpers', () => {
  it('clears pending seek and play status', () => {
    const state = createReconcileState();
    markPendingSeek(state, 10_000, 1000);
    markPendingPlayStatus(state, 'playing', 1000, 'audio-1', 1000);

    clearPendingSeek(state);
    clearPendingPlayStatus(state);

    expect(state.pendingSeekTarget).toBeNull();
    expect(state.progressHoldPosition).toBeNull();
    expect(state.pendingPlayStatus).toBeNull();
    expect(state.pendingSwitchFromAudioId).toBeNull();
  });
});
