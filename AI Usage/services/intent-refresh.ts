import {
  refreshAllAuthorizedAccounts,
  refreshDashboardAccounts,
  refreshProviderAccounts,
} from "./refresh";
import { writeLog } from "./logger";
import { requestWidgetReloadAfterStorage } from "./widgets";
import { createIntentRefreshRunner } from "./intent-refresh-core";
import { createDashboardRefreshRunner } from "./dashboard-refresh-state";

// 执行器只负责刷新与去重，重载统一交给 Intent 调度层的完成处理。
const refreshDashboard = createDashboardRefreshRunner((limit) =>
  refreshDashboardAccounts({ force: true, source: "intent" }, limit),
);

export const runIntentRefresh = createIntentRefreshRunner({
  refreshAll: () =>
    refreshAllAuthorizedAccounts({ force: true, source: "intent" }),
  refreshDashboard,
  refreshProvider: (provider) =>
    refreshProviderAccounts(provider, { force: true, source: "intent" }),
  // 一次立即请求，加一次合并的尾随请求；不是存储落盘屏障或立即绘制保证。
  requestWidgetReload: requestWidgetReloadAfterStorage,
  writeLog,
});
