import { Script } from "scripting";

type Permission = "fileSystem" | "clipboard";
const labels = { fileSystem: "文件", clipboard: "剪贴板", photos: "照片" };

class AccessError extends Error {}

function accessHint(api: Permission | "photos"): string {
  const script = Script.name || "Icon Library";
  return `请在「Scripting → 设置 → 脚本权限 → ${script}」中检查${labels[api]}权限后重试。`;
}

export async function requireAccess(api: Permission): Promise<void> {
  // Older hosts enforce access when the operation itself runs.
  if (typeof Script.requestAccess !== "function") return;
  try {
    const granted = await Script.requestAccess([api]);
    if (!Array.isArray(granted)) throw new Error();
    if (granted.includes(api)) return;
  } catch {
    throw new AccessError(`暂时无法检查${labels[api]}权限，请稍后重试。`);
  }
  throw new AccessError(accessHint(api));
}

// Native picker and file errors must not suggest broadening a GitHub token.
export function localErrorMessage(
  error: unknown,
  api: Permission | "photos",
  fallback: string,
): string {
  if (error instanceof AccessError) return error.message;
  const reason = error instanceof Error ? error.message : String(error);
  if (/permission|not authorized|access denied|not permitted|权限|未授权|拒绝访问/i.test(reason)) {
    return accessHint(api);
  }
  return fallback;
}

export async function copyTextToClipboard(
  value: string,
  current: () => boolean,
): Promise<boolean> {
  try {
    await requireAccess("clipboard");
    if (!current()) return false;
    await Pasteboard.setString(value);
    return current();
  } catch (error) {
    if (current()) {
      await Dialog.alert({
        title: "复制失败",
        message: localErrorMessage(error, "clipboard", "无法写入剪贴板，请稍后重试。"),
      });
    }
    return false;
  }
}
