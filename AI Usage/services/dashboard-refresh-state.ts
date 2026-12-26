import type { RefreshSummary } from "./refresh";

/**
 * 看板刷新请求保护。共享存储用于跨进程避免重复请求，同一运行时再用 busy 防止重入。
 * Storage 不提供原子锁，因此跨进程完全同时开始的请求只能尽量抑制。
 * 状态过期只解除请求保护，不参与小组件时间文案。
 */
const KEY = "ai_usage_dashboard_refresh_state_v1";
export const DASHBOARD_REFRESH_ACTIVE_WINDOW_MS = 20_000;

export type DashboardRefreshState = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
};

export function readDashboardRefreshState(): DashboardRefreshState | null {
  try {
    const value = Storage.get<DashboardRefreshState>(KEY, { shared: true });
    return value && typeof value.startedAt === "string" ? value : null;
  } catch {
    return null;
  }
}

export function isDashboardRefreshActive(
  state: DashboardRefreshState | null = readDashboardRefreshState(),
  now = Date.now(),
): boolean {
  if (!state || state.finishedAt) return false;
  const started = new Date(state.startedAt).getTime();
  return (
    Number.isFinite(started) &&
    now - started >= 0 &&
    now - started < DASHBOARD_REFRESH_ACTIVE_WINDOW_MS
  );
}

export function readDashboardRefreshActive(): boolean {
  return isDashboardRefreshActive();
}

export function markDashboardRefreshStarted(now = Date.now()): DashboardRefreshState {
  const state: DashboardRefreshState = {
    id: `${now}-${Math.random().toString(36).slice(2)}`,
    startedAt: new Date(now).toISOString(),
    finishedAt: null,
  };
  try {
    Storage.set(KEY, state, { shared: true });
  } catch {
    /* feedback is best effort */
  }
  return state;
}

export function markDashboardRefreshFinished(
  state: DashboardRefreshState,
  now = Date.now(),
): void {
  const current = readDashboardRefreshState();
  // 较早结束的旧任务不能清除后来开始的任务状态。
  if (current && current.id !== state.id) return;
  try {
    Storage.set(KEY, { ...state, finishedAt: new Date(now).toISOString() }, { shared: true });
  } catch {
    /* feedback is best effort */
  }
}

/** 每次创建代表一个独立运行时；busy 不依赖异步持久化，先挡住本运行时的连点。 */
export function createDashboardRefreshRunner(
  refresh: (limit: number) => Promise<RefreshSummary>,
) {
  let busy = false;
  return async (limit: number): Promise<RefreshSummary> => {
    if (busy || isDashboardRefreshActive()) {
      return { total: 0, succeeded: 0, failed: 0, outcomes: [], skipped: "already_running" };
    }
    busy = true;
    const state = markDashboardRefreshStarted();
    try {
      return await refresh(limit);
    } finally {
      markDashboardRefreshFinished(state);
      busy = false;
    }
  };
}
