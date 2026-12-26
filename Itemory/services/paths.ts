import { Path } from "scripting";

// Even reading the app group directory must wait for the startup grant.
// All paths, including the recovery workspace, share the same fixed root.
function buildDataPaths() {
  const root = Path.join(FileManager.appGroupDocumentsDirectory, "itemory");
  const restore = Path.join(root, "restore-work");
  return {
    DATA_HOME: root,
    DB_PATH: Path.join(root, "data.sqlite"),
    COVERS_DIR: Path.join(root, "covers"),
    DRAFTS_DIR: Path.join(root, "drafts"),
    PENDING_DIR: Path.join(root, "pending"),
    PREFS_PATH: Path.join(root, "prefs.json"),
    RESTORE_WORK: restore,
    MANIFEST: Path.join(restore, "manifest.json"),
    SINGLE_SNAPSHOT: Path.join(restore, "snapshot.sqlite"),
  } as const;
}

let paths: ReturnType<typeof buildDataPaths> | undefined;
let suspended = false;

export function suspendDataAccess(value: boolean): void {
  suspended = value;
}

export function isDataAccessSuspended(): boolean {
  return suspended;
}

// A view may redraw while the system permission sheet is still open.
// A missing cover should fall back to its icon without doing file I/O.
export function coverIsVisible(path: string): boolean {
  if (suspended) return false;
  try {
    return FileManager.existsSync(path);
  } catch {
    return false;
  }
}

export function initializeDataPaths() {
  if (suspended) throw new Error("尚未确认 Itemory 的数据访问权限。");
  return (paths ??= buildDataPaths());
}

function assertSafeCoverFilename(filename: string): void {
  if (!/^[A-Za-z0-9-]+\.png$/.test(filename)) {
    throw new Error("封面文件名无效");
  }
}

export function coverFilePath(filename: string): string {
  assertSafeCoverFilename(filename);
  return Path.join(initializeDataPaths().COVERS_DIR, filename);
}

/**
 * 显示缓存根目录的字面名（验收安装按这个名字清理临时缓存）。
 * 缓存永远放在宿主临时目录，绝不进入数据根：它不属于数据，不参与备份/交换/恢复，
 * 也未出现在 README 的数据布局里。
 */
export const COVER_CACHE_ROOT_NAME = "itemory-cover-cache";

/**
 * 数据根命名空间：缓存只属于固定的数据根，重启、更新与迁移都不共享文件。
 */
export function coverCacheNamespace(): string {
  const { DATA_HOME } = initializeDataPaths();
  const slash = DATA_HOME.lastIndexOf("/");
  const base = slash >= 0 ? DATA_HOME.slice(slash + 1) : DATA_HOME;
  return base || "itemory";
}

export function coverCacheDirectory(): string {
  const namespace = coverCacheNamespace();
  return Path.join(FileManager.temporaryDirectory, COVER_CACHE_ROOT_NAME, namespace);
}

/** UI 渲染用的临时封面路径：可随时删除，缺失时按需从 asset_blobs 重建。 */
export function coverCacheFilePath(filename: string): string {
  assertSafeCoverFilename(filename);
  return Path.join(coverCacheDirectory(), filename);
}

export function draftFilePath(filename: string): string {
  assertSafeCoverFilename(filename);
  return Path.join(initializeDataPaths().DRAFTS_DIR, filename);
}

export async function ensureDataDirectories(): Promise<void> {
  const { DATA_HOME, COVERS_DIR, DRAFTS_DIR, PENDING_DIR } = initializeDataPaths();
  for (const directory of [DATA_HOME, COVERS_DIR, DRAFTS_DIR, PENDING_DIR]) {
    if (!(await FileManager.exists(directory))) {
      await FileManager.createDirectory(directory, true);
    }
  }
}
