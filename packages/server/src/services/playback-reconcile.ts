/**
 * 播放进度对账逻辑，移植自官方小爱音箱 App 的 PlayerControllerSession。
 * 详见 docs/mmix-plan/14-播放控制协议实证与进度对账.md 第 4 节。
 */

export const PENDING_RECONCILE_WINDOW_MS = 1500;
export const SEEK_RECONCILE_TOLERANCE_MS = 2000;
export const PROGRESS_DRIFT_TOLERANCE_MS = 2000;
export const QUICK_POLL_COUNT = 3;
export const QUICK_POLL_INTERVAL_MS = 500;
export const MAX_FAILURES_BEFORE_IDLE = 3;
export const VOLUME_RECONCILE_WINDOW_MS = 3000;
export const LOOP_MODE_RECONCILE_WINDOW_MS = 3000;
export const SONG_SWITCH_RECONCILE_WINDOW_MS = 3000;
export const IDLE_PLAY_RECONCILE_WINDOW_MS = 5000;

export type PlayStatus = 'playing' | 'paused' | 'idle';

export type ReconcileState = {
  pendingSeekTarget: number | null;
  pendingSeekUntil: number;
  progressHoldPosition: number | null;
  pendingPlayStatus: PlayStatus | null;
  pendingPlayStatusUntil: number;
  pendingSwitchFromAudioId: string | null;
  lastAudioId: string | null;
  consecutiveFailures: number;
};

export function createReconcileState(): ReconcileState {
  return {
    pendingSeekTarget: null,
    pendingSeekUntil: 0,
    progressHoldPosition: null,
    pendingPlayStatus: null,
    pendingPlayStatusUntil: 0,
    pendingSwitchFromAudioId: null,
    lastAudioId: null,
    consecutiveFailures: 0,
  };
}

export function clearPendingSeek(state: ReconcileState): void {
  state.pendingSeekTarget = null;
  state.pendingSeekUntil = 0;
  state.progressHoldPosition = null;
}

export function clearPendingPlayStatus(state: ReconcileState): void {
  state.pendingPlayStatus = null;
  state.pendingPlayStatusUntil = 0;
  state.pendingSwitchFromAudioId = null;
}

export function markPendingSeek(state: ReconcileState, targetMs: number, now: number): void {
  state.pendingSeekTarget = Math.max(0, Math.round(targetMs));
  state.pendingSeekUntil = now + PENDING_RECONCILE_WINDOW_MS;
  state.progressHoldPosition = null;
}

export function markPendingPlayStatus(
  state: ReconcileState,
  status: PlayStatus,
  windowMs: number,
  switchFromAudioId: string | null,
  now: number,
): void {
  state.pendingPlayStatus = status;
  state.pendingPlayStatusUntil = now + windowMs;
  state.pendingSwitchFromAudioId = switchFromAudioId;
}

export type MergedPositionInput = {
  localPosition: number;
  serverPosition: number;
  duration: number;
};

/**
 * 对应官方 resolveMergedPosition：seek 窗口 → 尾部回卷 → hold 维持 → 偏差容忍。
 */
export function resolveMergedPosition(
  state: ReconcileState,
  input: MergedPositionInput,
  now: number,
): number {
  const local = Math.max(0, input.localPosition);
  const server = Math.max(0, input.serverPosition);
  const duration = Math.max(0, input.duration);

  if (state.pendingSeekTarget !== null && now < state.pendingSeekUntil) {
    if (Math.abs(server - state.pendingSeekTarget) > SEEK_RECONCILE_TOLERANCE_MS) {
      return local;
    }
    state.pendingSeekTarget = null;
    state.pendingSeekUntil = 0;
    state.progressHoldPosition = null;
    return Math.max(local, server);
  }
  state.pendingSeekTarget = null;
  state.pendingSeekUntil = 0;

  if (
    duration > 0 &&
    local >= duration - PROGRESS_DRIFT_TOLERANCE_MS &&
    server < local &&
    (server <= PROGRESS_DRIFT_TOLERANCE_MS || local - server > 7000)
  ) {
    state.progressHoldPosition = null;
    return server;
  }

  if (state.progressHoldPosition !== null) {
    if (server < state.progressHoldPosition - PROGRESS_DRIFT_TOLERANCE_MS && server <= local) {
      return local;
    }
    state.progressHoldPosition = null;
  }

  if (server > local) {
    state.progressHoldPosition = null;
    return server;
  }
  if (local - server <= PROGRESS_DRIFT_TOLERANCE_MS) {
    return local;
  }

  state.progressHoldPosition = local;
  return local;
}

/**
 * 对应官方 reconcilePlayStatus：操作后的乐观状态窗口。
 */
export function reconcilePlayStatus(
  state: ReconcileState,
  serverStatus: PlayStatus,
  serverAudioId: string | null,
  now: number,
): PlayStatus {
  const pending = state.pendingPlayStatus;
  if (pending === null) {
    return serverStatus;
  }
  if (now >= state.pendingPlayStatusUntil) {
    clearPendingPlayStatus(state);
    return serverStatus;
  }
  const switchFrom = state.pendingSwitchFromAudioId;
  if (switchFrom === null) {
    if (serverStatus !== pending) {
      return pending;
    }
    clearPendingPlayStatus(state);
    return serverStatus;
  }
  if (serverAudioId === null || serverAudioId === switchFrom || serverStatus !== 'playing') {
    return pending;
  }
  clearPendingPlayStatus(state);
  return serverStatus;
}

export type DeviceMergeInput = {
  localPosition: number;
  localDuration: number;
  serverPosition: number | null;
  serverDuration: number | null;
  serverStatus: PlayStatus;
  serverAudioId: string | null;
};

export type DeviceMergeResult = {
  positionMs: number;
  status: PlayStatus;
  audioChanged: boolean;
};

/**
 * 对应官方 mergeWithLocalProgress：换曲/非播放态清空对账状态，播放态合并进度。
 */
export function mergeDeviceProgress(
  state: ReconcileState,
  input: DeviceMergeInput,
  now: number,
): DeviceMergeResult {
  const status = reconcilePlayStatus(state, input.serverStatus, input.serverAudioId, now);
  const duration = input.serverDuration ?? input.localDuration;

  let audioChanged = false;
  if (input.serverAudioId !== null) {
    if (state.lastAudioId !== null && state.lastAudioId !== input.serverAudioId) {
      audioChanged = true;
      clearPendingSeek(state);
      state.progressHoldPosition = null;
    }
    state.lastAudioId = input.serverAudioId;
  }

  if (audioChanged) {
    return {
      positionMs: input.serverPosition ?? input.localPosition,
      status,
      audioChanged,
    };
  }

  if (input.serverPosition === null) {
    return { positionMs: input.localPosition, status, audioChanged };
  }

  if (status === 'playing') {
    return {
      positionMs: resolveMergedPosition(
        state,
        {
          localPosition: input.localPosition,
          serverPosition: input.serverPosition,
          duration,
        },
        now,
      ),
      status,
      audioChanged,
    };
  }

  state.progressHoldPosition = null;
  return { positionMs: input.serverPosition, status, audioChanged };
}
