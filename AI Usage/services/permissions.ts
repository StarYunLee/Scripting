import { Script, useEffect, useRef, useState } from "scripting";

export async function requestOperationAccess(
  api: "clipboard" | "fileSystem",
  current: () => boolean,
): Promise<boolean> {
  if (!current()) return false;
  const name = api === "clipboard" ? "剪贴板" : "文件";
  let title = `未获得${name}权限`;
  try {
    // Older hosts enforce access at the operation itself.
    if (typeof Script.requestAccess !== "function") return true;
    const granted = await Script.requestAccess([api]);
    if (!Array.isArray(granted)) throw new Error();
    if (granted.includes(api)) return current();
  } catch {
    title = `无法申请${name}权限`;
  }
  if (current()) await Dialog.alert({
    title,
    message: `请在「Scripting → 设置 → 脚本权限 → ${Script.name || "AI Usage"}」中检查${name}权限后重试。`,
    buttonLabel: "关闭",
  });
  return false;
}

export async function copyToClipboard(
  text: string,
  current: () => boolean,
  title = "无法复制",
): Promise<boolean> {
  if (!(await requestOperationAccess("clipboard", current)) || !current()) return false;
  try {
    const result: unknown = await Pasteboard.setString(text);
    if (result !== false) return current();
  } catch {
    // Native errors can contain the text being copied.
  }
  if (current()) await Dialog.alert({
    title, message: "无法写入剪贴板，请稍后重试。", buttonLabel: "关闭",
  });
  return false;
}

/** Keep the success indicator scoped to the displayed widget parameter. */
export function useCopyParameter(parameter: string) {
  const [copied, setCopied] = useState(false);
  const state = useRef<{ parameter: string; pending: boolean; timer?: number } | null>(null);
  useEffect(() => {
    state.current = { parameter, pending: false };
    setCopied(false);
    return () => {
      clearTimeout(state.current?.timer);
      state.current = null;
    };
  }, [parameter]);

  async function copy() {
    const task = state.current;
    if (!task || task.parameter !== parameter || task.pending) return;
    const current = () => state.current === task;
    task.pending = true;
    clearTimeout(task.timer);
    setCopied(false);
    try {
      if (!(await copyToClipboard(parameter, current)) || !current()) return;
      setCopied(true);
      task.timer = setTimeout(() => setCopied(false), 1800);
    } finally {
      task.pending = false;
    }
  }
  return { copied, copy };
}
