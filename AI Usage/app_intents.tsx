import { AppIntentManager, AppIntentProtocol } from "scripting";
import { runIntentRefresh } from "./services/intent-refresh";
import type { ProviderId } from "./models";

async function refreshProviderIntent(provider: ProviderId): Promise<void> {
  await runIntentRefresh({ kind: "provider", provider });
}

/** 看板按钮携带的尺寸上限：Small 2 / Medium 4 / Large 8 / Extra Large portrait 12。 */
export type RefreshAIUsageAllParams = { limit?: number; demo?: boolean } | undefined;

/**
 * 沿用已在系统中可用的 RefreshAIUsageAllIntent 名称（实测按钮能拉起它），
 * 只通过参数区分范围：看板按钮传 limit，只刷新看板显示的账号；
 * 不带参数时同样按看板最大容量处理，保持按钮语义稳定。
 */
async function refreshAllIntent(params: RefreshAIUsageAllParams): Promise<void> {
  if (params?.demo) return;
  await runIntentRefresh({ kind: "dashboard", limit: params?.limit });
}

export const RefreshAIUsageCodexIntent = AppIntentManager.register({
  name: "RefreshAIUsageCodexIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("codex"),
});

export const RefreshAIUsageGrokIntent = AppIntentManager.register({
  name: "RefreshAIUsageGrokIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("grok"),
});

export const RefreshAIUsageClaudeIntent = AppIntentManager.register({
  name: "RefreshAIUsageClaudeIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("claude"),
});

export const RefreshAIUsageAntigravityIntent = AppIntentManager.register({
  name: "RefreshAIUsageAntigravityIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("antigravity"),
});

export const RefreshAIUsageCursorIntent = AppIntentManager.register({
  name: "RefreshAIUsageCursorIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("cursor"),
});

export const RefreshAIUsageKimiIntent = AppIntentManager.register({
  name: "RefreshAIUsageKimiIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("kimi"),
});

export const RefreshAIUsageCopilotIntent = AppIntentManager.register({
  name: "RefreshAIUsageCopilotIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("copilot"),
});

export const RefreshAIUsageZaiIntent = AppIntentManager.register({
  name: "RefreshAIUsageZaiIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("zai"),
});

export const RefreshAIUsageMinimaxIntent = AppIntentManager.register({
  name: "RefreshAIUsageMinimaxIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("minimax"),
});

export const RefreshAIUsageWorkbuddyIntent = AppIntentManager.register({
  name: "RefreshAIUsageWorkbuddyIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("workbuddy"),
});

export const RefreshAIUsageDeepSeekIntent = AppIntentManager.register({
  name: "RefreshAIUsageDeepSeekIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => refreshProviderIntent("deepseek"),
});

export const RefreshAIUsageAllIntent = AppIntentManager.register<RefreshAIUsageAllParams>({
  name: "RefreshAIUsageAllIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (params) => refreshAllIntent(params),
});
