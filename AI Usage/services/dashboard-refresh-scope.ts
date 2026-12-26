import {
  dashboardAccountCap,
  type DashboardFamily,
} from "../widget/dashboard/model";

/**
 * 桌面（看板小组件）刷新按钮的账号范围。
 *
 * 只覆盖看板真正显示的账号：先按看板偏好剔除被隐藏的账号，再沿用看板的
 * `accountOrder` 排序，最后截断到**按钮所在尺寸**的展示容量：
 * Small 2、Medium 4、Large 8、Extra Large portrait 12（两列六行）。
 * 该尺寸之外的账号在这个小组件里本来就看不到，由 App 内「全部刷新」与自动
 * 刷新负责；因此不能统一按最大容量 12 去刷。
 *
 * 各尺寸上限直接由展示层 `dashboardAccountCap` 推导，刷新范围与可见账号数
 * 共用同一份容量定义，避免两套常量漂移。
 */
export const DASHBOARD_REFRESH_ACCOUNT_LIMITS: Record<DashboardFamily, number> = {
  small: dashboardAccountCap("small"),
  medium: dashboardAccountCap("medium"),
  large: dashboardAccountCap("large"),
  extraLargePortrait: dashboardAccountCap("extraLargePortrait"),
};

/** 兜底上限＝所有尺寸中最大的展示容量（Extra Large portrait 12）。 */
export const DASHBOARD_REFRESH_ACCOUNT_LIMIT =
  DASHBOARD_REFRESH_ACCOUNT_LIMITS.extraLargePortrait;

/**
 * 按尺寸取刷新上限；未知尺寸回落到最大展示容量，
 * 保证任何调用点都不会刷到比最大看板更多的账号。
 */
export function dashboardRefreshLimit(
  family: DashboardFamily | null | undefined,
): number {
  if (
    family &&
    Object.prototype.hasOwnProperty.call(DASHBOARD_REFRESH_ACCOUNT_LIMITS, family)
  ) {
    return DASHBOARD_REFRESH_ACCOUNT_LIMITS[family];
  }
  return DASHBOARD_REFRESH_ACCOUNT_LIMIT;
}

/**
 * 归一化来自 Intent 参数的上限：缺省或非法值（非数字、NaN、Infinity、<=0）
 * 回落到最大展示容量；合法值取整后夹在 [1, 最大展示容量] 之内，
 * 避免被构造的参数把「看板按钮」刷成超出看板范围的全量刷新。
 */
export function normalizeDashboardRefreshLimit(limit?: number | null): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return DASHBOARD_REFRESH_ACCOUNT_LIMIT;
  }
  const rounded = Math.floor(limit);
  if (rounded < 1) return DASHBOARD_REFRESH_ACCOUNT_LIMIT;
  return Math.min(rounded, DASHBOARD_REFRESH_ACCOUNT_LIMIT);
}
