import type { UsageCard } from "../models";
import { listDemoCards } from "../services/demo";
import {
  applyDashboardWidgetPreferences,
  readDashboardWidgetPreferences,
} from "../services/dashboard-widget-prefs";
import { listAuthorizedWidgetCards } from "../services/widget-cards";
import { parseWidgetFamily } from "./family";
import type { WidgetDataSource } from "./parameter";
import {
  dashboardWidgetCandidateCards as dashboardWidgetCandidateCardsCore,
  dashboardWidgetBootstrapCards,
  executeDashboardWidgetRefresh,
  type DashboardReloadPolicy,
} from "../services/dashboard-widget-loader-core";
import { getWidgetRefreshMetadata } from "../services/widget-refresh-metadata";
import { loadWidgetAccountSnapshot } from "../services/widget-account-loader";
import { resolveWidgetReloadPolicy } from "../services/widget-refresh-planner";
import {
  readDashboardRefreshState,
  isDashboardRefreshActive,
  DASHBOARD_REFRESH_ACTIVE_WINDOW_MS,
} from "../services/dashboard-refresh-state";

export type DashboardWidgetData = {
  cards: UsageCard[];
  labelAccounts: UsageCard[];
  hasErrors: boolean;
  display: ReturnType<typeof readDashboardWidgetPreferences>["display"];
  reloadPolicy: DashboardReloadPolicy;
};

export const dashboardWidgetCandidateCards = dashboardWidgetCandidateCardsCore;

function emptyMetadata() {
  return {
    version: 1 as const,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    failureCount: 0,
    nextAutomaticAttemptAt: null,
    lastErrorCode: null,
    lastHttpStatus: null,
  };
}

function fallbackReloadPolicy(reloadMinutes: number): DashboardReloadPolicy {
  return resolveWidgetReloadPolicy({
    snapshot: null,
    metadata: emptyMetadata(),
    reloadMinutes,
  });
}

export async function loadDashboardWidgetUsage(input: {
  family: string;
  reloadMinutes: number;
  dataSource: WidgetDataSource;
}): Promise<DashboardWidgetData> {
  const preferences = readDashboardWidgetPreferences(input.dataSource);
  const kind = parseWidgetFamily(input.family);
  const raw =
    input.dataSource === "demo" ? listDemoCards() : listAuthorizedWidgetCards();
  const selected = applyDashboardWidgetPreferences(raw, preferences);
  if (input.dataSource === "demo") {
    return {
      cards: selected,
      labelAccounts: raw,
      hasErrors: selected.some((card) => card.source === "error"),
      display: preferences.display,
      reloadPolicy: fallbackReloadPolicy(input.reloadMinutes),
    };
  }
  if (!kind) {
    return {
      cards: selected,
      labelAccounts: raw,
      hasErrors: selected.some((card) => card.source === "error"),
      display: preferences.display,
      reloadPolicy: { policy: "never" },
    };
  }
  const manualRefresh = readDashboardRefreshState();
  if (isDashboardRefreshActive(manualRefresh)) {
    // 手动刷新执行期间只读缓存，避免同时发起自动联网；过期后重新规划自动刷新。
    return {
      cards: selected,
      labelAccounts: raw,
      hasErrors: selected.some((card) => card.source === "error"),
      display: preferences.display,
      reloadPolicy: {
        policy: "after",
        date: new Date(new Date(manualRefresh!.startedAt).getTime() + DASHBOARD_REFRESH_ACTIVE_WINDOW_MS),
      },
    };
  }
  // 手动模式（reloadMinutes <= 0）：纯本地快照模式，不发网络请求。
  if (input.reloadMinutes <= 0) {
    return {
      cards: selected,
      labelAccounts: raw,
      hasErrors: selected.some((card) => card.source === "error"),
      display: preferences.display,
      reloadPolicy: fallbackReloadPolicy(input.reloadMinutes),
    };
  }
  // 自动刷新模式：每次最多并发请求 2 个到期账号，实际耗时取决于网络与 provider。
  const candidates = dashboardWidgetCandidateCards(selected, input.family);
  const result = await executeDashboardWidgetRefresh({
    cards: candidates,
    bootstrapCards: dashboardWidgetBootstrapCards(selected),
    reloadMinutes: input.reloadMinutes,
    now: Date.now(),
    readMetadata: getWidgetRefreshMetadata,
    loadAccount: loadWidgetAccountSnapshot,
  });
  const refreshedByKey = new Map(result.cards.map((card) => [card.key, card]));
  const mergedRaw = raw.map((card) => refreshedByKey.get(card.key) || card);
  const finalSelected = applyDashboardWidgetPreferences(mergedRaw, preferences);
  return {
    cards: finalSelected,
    labelAccounts: mergedRaw,
    hasErrors: finalSelected.some((card) => card.source === "error"),
    display: preferences.display,
    reloadPolicy: result.reloadPolicy,
  };
}
