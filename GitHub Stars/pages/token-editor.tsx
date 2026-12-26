import {
  Button,
  HStack,
  Image,
  Script,
  SecureField,
  Text,
  VStack,
  useEffect,
  useRef,
  useState,
} from "scripting";
import type { GitHubError } from "../types";
import {
  validateToken,
  type TokenValidationResult,
} from "../services/github-rest";
import { errorMessage } from "../services/errors";
import { GlassActionRow, GlassDivider } from "../ui/glass";

export type TokenEditorMode = "connect" | "replace";

function tokenErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    "message" in error
  ) {
    const githubError = error as GitHubError;
    switch (githubError.kind) {
      case "unauthorized":
        return "Token 无效或已过期，请检查后重试。";
      case "forbidden":
        if (githubError.message.includes("请使用 Personal")) {
          return "请使用 Classic PAT，并授予 user 与 public_repo 权限。";
        }
        if (githubError.message.includes("user")) {
          return "Token 缺少 user 权限。";
        }
        if (githubError.message.includes("public_repo")) {
          return "Token 缺少 public_repo 权限。";
        }
        if (githubError.message.includes("repo")) {
          return "显示私有仓库需要 repo 权限。";
        }
        return "Token 权限不足，请检查 Classic PAT 权限后重试。";
      case "network":
        return "无法连接 GitHub，请检查网络后重试。";
      case "rate_limited":
        return "GitHub API 已限流，请稍后重试。";
      case "invalid_response":
        return "GitHub 返回了无法识别的数据，请稍后重试。";
      default:
        break;
    }
  }
  const message = errorMessage(error);
  if (message.includes("Keychain")) {
    return "无法保存访问凭据，请稍后重试。";
  }
  return "无法验证 Token，请检查后重试。";
}

export function TokenEditor(props: {
  mode: TokenEditorMode;
  includePrivateRepositories: boolean;
  onVerified: (
    token: string,
    result: TokenValidationResult,
  ) => void | Promise<void>;
  onBusyChanged?: (busy: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"paste" | "verify" | null>(null);
  const editor = useRef({ mounted: true, revision: 0, locked: false }).current;
  const busy = pending === "verify";
  const actionTitle = props.mode === "connect" ? "验证并保存" : "验证并替换";

  useEffect(() => {
    editor.mounted = true;
    return () => {
      editor.mounted = false;
      editor.revision++;
    };
  }, [props.mode]);

  function setOperation(operation: typeof pending) {
    if (!editor.mounted) return;
    // 按钮状态刷新前也要拦住重复点击和交叉提交。
    editor.locked = operation !== null;
    setPending(operation);
  }

  async function pasteToken() {
    if (!editor.mounted || editor.locked) return;
    const revision = editor.revision;
    const isCurrent = () => editor.mounted && editor.revision === revision;
    setOperation("paste");
    setError(null);
    let failure = "无法请求剪贴板权限，请重试或手动输入 Token。";
    try {
      if (typeof Script?.requestAccess !== "function") {
        setError("当前版本不支持脚本授权，请更新 Scripting 或手动输入 Token。");
        return;
      }
      const granted = await Script.requestAccess(["clipboard"]);
      if (!isCurrent()) return;
      if (!Array.isArray(granted)) {
        setError(failure);
        return;
      }
      if (!granted.includes("clipboard")) {
        setError(
          `未获剪贴板权限。请在「Scripting → 设置 → 脚本权限 → ${Script.name || "GitHub Stars"}」允许访问剪贴板后重试，或手动输入 Token。`,
        );
        return;
      }

      failure =
        "无法读取剪贴板，请检查系统是否允许 Scripting 从其他 App 粘贴，或手动输入 Token。";
      if (
        typeof Pasteboard === "undefined" ||
        typeof Pasteboard.getString !== "function"
      ) {
        setError("当前版本不支持读取剪贴板，请更新 Scripting 或手动输入 Token。");
        return;
      }
      const value = await Pasteboard.getString();
      if (!isCurrent()) return;
      const token = value?.trim();
      if (!token) {
        setError("剪贴板中没有可用的文本 Token。");
        return;
      }
      setDraft(token);
    } catch {
      if (isCurrent()) setError(failure);
    } finally {
      setOperation(null);
    }
  }

  async function submit() {
    const token = draft.trim();
    if (!token || !editor.mounted || editor.locked) return;
    if (token.length < 20 || /\s/.test(token)) {
      setError("Token 格式不正确，请检查后重试。");
      return;
    }
    setOperation("verify");
    props.onBusyChanged?.(true);
    setError(null);
    try {
      const result = await validateToken(
        token,
        props.includePrivateRepositories,
      );
      if (editor.mounted) await props.onVerified(token, result);
    } catch (value) {
      if (editor.mounted) setError(tokenErrorMessage(value));
    } finally {
      setOperation(null);
      props.onBusyChanged?.(false);
    }
  }

  return (
    <VStack spacing={0} frame={{ maxWidth: "infinity" }}>
      <HStack
        spacing={8}
        alignment="center"
        padding={{ vertical: 12 }}
        frame={{ maxWidth: "infinity" }}
      >
        <SecureField
          title="Token"
          prompt="ghp_…"
          value={draft}
          onChanged={(value: string) => {
            if (!editor.mounted) return;
            editor.revision++;
            setDraft(value);
            if (error) setError(null);
          }}
          disabled={busy}
          frame={{ maxWidth: "infinity" }}
        />
        <Button
          title="粘贴"
          buttonStyle="plain"
          foregroundStyle={pending ? "secondaryLabel" : "accentColor"}
          disabled={pending !== null}
          action={pasteToken}
        />
      </HStack>
      {error ? (
        <HStack
          spacing={6}
          padding={{ top: 8, bottom: 4 }}
          frame={{ maxWidth: "infinity" }}
          alignment="top"
        >
          <Image
            systemName="exclamationmark.triangle.fill"
            foregroundStyle="systemRed"
          />
          <Text
            foregroundStyle="systemRed"
            fixedSize={{ horizontal: false, vertical: true }}
          >
            {error}
          </Text>
        </HStack>
      ) : null}
      <GlassDivider />
      <GlassActionRow
        title={busy ? "正在验证…" : actionTitle}
        centered
        natural
        disabled={!draft.trim() || pending !== null}
        action={() => {
          void submit();
        }}
      />
    </VStack>
  );
}
