import { runWithConcurrency } from "./refresh-batches";
import type { UsageCard } from "../models";
import type { NormalizedUsageSnapshot } from "./usage-model";
import type { WidgetRefreshMetadata } from "./widget-refresh-metadata";
import {
  planDashboardWidgetRefresh,
  type DashboardWidgetRefreshAccountPlan,
} from "./dashboard-widget-refresh-planner";
import type { LoadedWidgetSnapshot } from "./widget-account-loader-core";
import type { WidgetReloadPolicy } from "./widget-refresh-planner";
import { widgetRefreshStatusText } from "./widget-refresh-planner";
import { parseWidgetFamily } from "../widget/family";
import {
  dashboardAccountCap,
  selectDashboardVisibleCards,
} from "../widget/dashboard/model";

export const DASHBOARD_AUTOMATIC_BATCH_SIZE = 2;

export type DashboardReloadPolicy = WidgetReloadPolicy;

export function mergeDashboardSnapshot(
  card: UsageCard,
  snapshot: NormalizedUsageSnapshot,
): UsageCard {
  return {
    key: card.key,
    provider: card.provider,
    accountId: card.accountId,
    title: card.title,
    authorized: card.authorized,
    refreshing: card.refreshing,
    planLabel: snapshot.planLabel,
    windows: snapshot.windows,
    resetCredits: snapshot.resetCredits,
    fetchedAt: snapshot.fetchedAt,
    source: snapshot.source,
  };
}

type DashboardLoadedAccount = Pick<
  LoadedWidgetSnapshot,
  "snapshot" | "metadata" | "statusText" | "errorMessage"
>;

export type DashboardRefreshResult = {
  cards: UsageCard[];
  candidateKeys: string[];
  candidateKey: string | null;
  pendingCount: number;
  reloadPolicy: DashboardReloadPolicy;
};

function errorCard(card: UsageCard, message: string): UsageCard {
  return {
    ...card,
    source: "error",
    errorMessage: message,
    refreshStatus: "failure",
  };
}

export function dashboardWidgetCandidateCards(
  cards: UsageCard[],
  family: string,
): UsageCard[] {
  const kind = parseWidgetFamily(family);
  return kind ? selectDashboardVisibleCards(cards, dashboardAccountCap(kind)) : [];
}

/** 无有效缓存的账号单独排队，不占用当前尺寸的可见名额。由执行器限制单轮取数。 */
export function dashboardWidgetBootstrapCards(cards: UsageCard[]): UsageCard[] {
  return cards.filter((card) =>
    card.windows.length === 0 &&
    (!card.fetchedAt || !Number.isFinite(Date.parse(card.fetchedAt))),
  );
}

export async function executeDashboardWidgetRefresh(input: {
  cards: UsageCard[];
  /** 仅来自尚无缓存的隐藏窗口账号，不包括用户显式隐藏的账号。 */
  bootstrapCards?: UsageCard[];
  reloadMinutes: number;
  now: number;
  readMetadata(
    provider: UsageCard["provider"],
    accountId: string,
  ): WidgetRefreshMetadata;
  loadAccount(input: {
    provider: UsageCard["provider"];
    profileId: string;
    reloadMinutes: number;
  }): Promise<DashboardLoadedAccount>;
}): Promise<DashboardRefreshResult> {
  const bootstrapKeys = new Set<string>();
  const allCards = input.cards.slice();
  const knownKeys = new Set(allCards.map((card) => card.key));
  for (const card of dashboardWidgetBootstrapCards(input.bootstrapCards || [])) {
    if (knownKeys.has(card.key)) continue;
    knownKeys.add(card.key);
    bootstrapKeys.add(card.key);
    allCards.push(card);
  }
  const metadataByKey = new Map<string, WidgetRefreshMetadata>();
  const planningAccounts = allCards.map((card) => {
    const metadata = input.readMetadata(card.provider, card.accountId);
    metadataByKey.set(card.key, metadata);
    return {
      key: card.key,
      provider: card.provider,
      profileId: card.accountId,
      fetchedAt: card.fetchedAt,
      metadata,
    };
  });
  const initial = planDashboardWidgetRefresh({
    accounts: planningAccounts,
    reloadMinutes: input.reloadMinutes,
    now: input.now,
  });

  const cards = allCards.slice();
  for (const card of cards) {
    const metadata = metadataByKey.get(card.key);
    if (!metadata) {
      throw new Error(`缺少 Dashboard 刷新元数据：${card.key}`);
    }
    const nextAttemptAt = metadata.nextAutomaticAttemptAt
      ? new Date(metadata.nextAutomaticAttemptAt).getTime()
      : NaN;
    const hasActiveFailure =
      metadata.lastErrorCode === "unauthorized" ||
      (Boolean(metadata.lastErrorCode) &&
        Boolean(metadata.lastFailureAt) &&
        Number.isFinite(nextAttemptAt) &&
        nextAttemptAt > input.now);
    if (!hasActiveFailure) continue;
    const planned = initial.accounts.find(
      (account) => account.key === card.key,
    );
    if (planned?.plan.action !== "use_cache") continue;
    const message = widgetRefreshStatusText({
      fetchedAt: card.fetchedAt,
      metadata,
      now: input.now,
    });
    if (!message) continue;
    const index = cards.findIndex((item) => item.key === card.key);
    if (index >= 0) cards[index] = errorCard(cards[index], message);
  }

  const visibleDue = initial.candidates.filter((candidate) => !bootstrapKeys.has(candidate.key));
  const bootstrapDue = initial.candidates.filter((candidate) => bootstrapKeys.has(candidate.key));
  // 两类都有到期任务时各取一个，保证缺缓存账号不会挤掉全部可见刷新名额。
  // 只有一类到期时用满剩余名额，单轮总请求和并发都不超过 2。
  const candidates: DashboardWidgetRefreshAccountPlan[] = visibleDue.length && bootstrapDue.length
    ? [visibleDue[0], bootstrapDue[0]]
    : [...visibleDue, ...bootstrapDue].slice(0, DASHBOARD_AUTOMATIC_BATCH_SIZE);
  const loadedByKey = new Map<string, DashboardLoadedAccount>();
  const settled = await runWithConcurrency(
    candidates,
    DASHBOARD_AUTOMATIC_BATCH_SIZE,
    async (candidate) => ({
      candidate,
      loaded: await input.loadAccount({
        provider: candidate.provider,
        profileId: candidate.profileId,
        reloadMinutes: input.reloadMinutes,
      }),
    }),
  );
  for (const item of settled) {
    if (!item.ok) continue;
    const { candidate, loaded } = item.value;
    loadedByKey.set(candidate.key, loaded);
    const index = cards.findIndex((card) => card.key === candidate.key);
    if (index < 0) continue;
    const previous = cards[index];
    if (loaded.errorMessage)
      cards[index] = errorCard(previous, loaded.errorMessage);
    else if (loaded.snapshot)
      cards[index] = mergeDashboardSnapshot(previous, loaded.snapshot);
    else if (loaded.statusText)
      cards[index] = errorCard(previous, loaded.statusText);
  }

  const finalAccounts = cards.map((card) => {
    const initialMetadata = metadataByKey.get(card.key);
    if (!initialMetadata) {
      throw new Error(`缺少 Dashboard 刷新元数据：${card.key}`);
    }
    return {
      key: card.key,
      provider: card.provider,
      profileId: card.accountId,
      fetchedAt: card.fetchedAt,
      metadata: loadedByKey.get(card.key)?.metadata || initialMetadata,
    };
  });
  const finalPlan = planDashboardWidgetRefresh({
    accounts: finalAccounts,
    reloadMinutes: input.reloadMinutes,
    now: input.now,
  });
  const reloadPolicy: DashboardReloadPolicy =
    finalPlan.pendingCount > 0
      ? { policy: "after", date: new Date(input.now + 2 * 60_000) }
      : finalPlan.nextFutureReloadAt
        ? {
            policy: "after",
            date: new Date(finalPlan.nextFutureReloadAt),
          }
        : { policy: "never" };

  return {
    cards,
    candidateKeys: candidates.map((candidate) => candidate.key),
    candidateKey: candidates[0]?.key || null,
    pendingCount: finalPlan.pendingCount,
    reloadPolicy,
  };
}
