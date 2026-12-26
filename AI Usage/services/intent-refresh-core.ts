import type { ProviderId } from "../models";
import type { RefreshSummary } from "./refresh";
import { normalizeDashboardRefreshLimit } from "./dashboard-refresh-scope";

export type IntentRefreshScope =
  | { kind: "all" }
  | { kind: "dashboard"; limit?: number }
  | { kind: "provider"; provider: ProviderId };

type IntentRefreshLog = {
  level: "info" | "warning" | "error";
  source: "intent";
  category: "refresh";
  event: string;
  provider?: ProviderId;
  message: string;
  code?: string;
};

export type IntentRefreshDependencies = {
  refreshAll(): Promise<RefreshSummary>;
  refreshDashboard(limit: number): Promise<RefreshSummary>;
  refreshProvider(provider: ProviderId): Promise<RefreshSummary>;
  requestWidgetReload(): boolean | void;
  writeLog(input: IntentRefreshLog): void;
};

type IntentRefreshLabels = {
  event: string;
  success: string;
  failure: string;
};

function labelsFor(scope: IntentRefreshScope): IntentRefreshLabels {
  if (scope.kind === "all") {
    return {
      event: "refresh_all",
      success: "全部刷新完成",
      failure: "全部刷新失败",
    };
  }
  if (scope.kind === "dashboard") {
    return {
      event: "refresh_dashboard",
      success: "看板刷新完成",
      failure: "看板刷新失败",
    };
  }
  return { event: "refresh", success: "Intent 刷新完成", failure: "Intent 刷新失败" };
}

function perform(
  scope: IntentRefreshScope,
  dependencies: IntentRefreshDependencies,
  dashboardLimit: number,
): Promise<RefreshSummary> {
  if (scope.kind === "all") return dependencies.refreshAll();
  if (scope.kind === "dashboard") {
    return dependencies.refreshDashboard(dashboardLimit);
  }
  return dependencies.refreshProvider(scope.provider);
}

export function createIntentRefreshRunner(
  dependencies: IntentRefreshDependencies,
) {
  return async function runIntentRefresh(
    scope: IntentRefreshScope,
  ): Promise<RefreshSummary> {
    const labels = labelsFor(scope);
    const dashboardLimit =
      scope.kind === "dashboard"
        ? normalizeDashboardRefreshLimit(scope.limit)
        : 0;
    let shouldReload = true;
    try {
      const summary = await perform(scope, dependencies, dashboardLimit);
      if (summary.skipped) {
        shouldReload = false;
        dependencies.writeLog({
          level: "info",
          source: "intent",
          category: "refresh",
          event: `intent.${labels.event}.skipped`,
          message: "看板刷新仍在进行，已忽略重复点击",
        });
        return summary;
      }
      const scopeDetail =
        scope.kind === "dashboard" ? `（上限 ${dashboardLimit} 个账号）` : "";
      dependencies.writeLog({
        level: summary.failed ? "warning" : "info",
        source: "intent",
        category: "refresh",
        event: `intent.${labels.event}.completed`,
        provider: scope.kind === "provider" ? scope.provider : undefined,
        message: `${labels.success}${scopeDetail}：成功 ${summary.succeeded}，失败 ${summary.failed}`,
      });
      return summary;
    } catch (error) {
      dependencies.writeLog({
        level: "error",
        source: "intent",
        category: "refresh",
        event: `intent.${labels.event}.failed`,
        provider: scope.kind === "provider" ? scope.provider : undefined,
        message: labels.failure,
        code: error instanceof Error ? error.name : "unknown",
      });
      throw error;
    } finally {
      // 仅在真实执行结束后统一通知，成功与异常共用同一条重载路径。
      if (shouldReload) dependencies.requestWidgetReload();
    }
  };
}
