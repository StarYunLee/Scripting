import { Script } from "scripting";

export const SCRIPT_PERMISSIONS = `Scripting → 设置 → 脚本权限 → ${Script?.name || "Itemory"}`;

// The native Mac SDK adds Device.isMac and the separate SQLite grant.
// An iOS app running on a Mac still uses the iOS permission set.
type Capability = "fileSystem" | "sqlite" | "clipboard";
const labels = { fileSystem: "文件访问", sqlite: "SQLite", clipboard: "剪贴板" };

export interface AccessProblem {
  title: string;
  message: string;
}

async function requestAccess(required: Capability[]): Promise<AccessProblem | null> {
  if (typeof Script.requestAccess !== "function") {
    return {
      title: "无法检查脚本权限",
      message: "当前版本不支持脚本权限请求，请更新 Scripting 后重试。",
    };
  }
  try {
    const host = Script as typeof Script & {
      requestAccess(apis: Capability[]): Promise<Capability[]>;
    };
    const granted = await host.requestAccess(required);
    if (!Array.isArray(granted)) throw new Error();
    const missing = required.filter((api) => !granted.includes(api));
    if (!missing.length) return null;
    return {
      title: "需要脚本权限",
      message: `请允许${missing.map((api) => `「${labels[api]}」`).join("和")}。`,
    };
  } catch {
    return {
      title: "脚本权限请求失败",
      message: "未能确认授权状态，请检查 Scripting 版本和脚本权限后重试。",
    };
  }
}

export function requestDataAccess(): Promise<AccessProblem | null> {
  const device = Device as typeof Device & { readonly isMac?: boolean };
  const mac = device.isMac ?? (device.systemName === "macOS" && !device.isiOSAppOnMac);
  return requestAccess(mac ? ["fileSystem", "sqlite"] : ["fileSystem"]);
}

export async function allowDiagnosticCopy(current: () => boolean): Promise<boolean> {
  const problem = await requestAccess(["clipboard"]);
  if (!current()) return false;
  if (!problem) return true;
  await Dialog.alert({
    title: "诊断未能复制",
    message: `${problem.message}\n${SCRIPT_PERMISSIONS}`,
  });
  return false;
}
