import type { AppState, GitHubListSummary, GitHubRepository } from "../types";
import type { GitHubDataStore } from "./data-store";
import { captureCredentialGuard } from "./session-guard";
import { executeGraphQL, fetchListMembershipIds } from "./github-graphql";
import { errorMessage } from "./errors";
import { wait } from "./request-retry";

export type ListChange = "add" | "remove";
export type Rules = ReadonlyMap<string, ListChange>;
export type Target = Pick<GitHubRepository, "nodeId" | "fullName"> & {
  before: string[];
};
export type Change = Target & { after: string[] };
export type Batch = {
  login: string;
  lists: GitHubListSummary[];
  targets: Target[];
};

const searchTextCache = new WeakMap<GitHubRepository, string>();

// The same fields are searchable before, during and after selection.
export function matchesRepository(repo: GitHubRepository, keyword: string): boolean {
  if (!keyword) return true;
  let text = searchTextCache.get(repo);
  if (text === undefined) {
    text = `${repo.fullName} ${repo.description ?? ""} ${repo.language ?? ""}`.toLowerCase();
    searchTextCache.set(repo, text);
  }
  return text.includes(keyword);
}

export function resultCount(total: number, matches: number, filtered: boolean, loaded = total): string {
  if (loaded < total) {
    return filtered ? `已加载 ${loaded} 个，匹配 ${matches} 个` : `已加载 ${loaded} 个，共 ${total} 个`;
  }
  return filtered ? `匹配 ${matches} 个 · 共 ${total} 个` : `共 ${total} 个仓库`;
}

export function ungrouped(state: AppState): GitHubRepository[] | null {
  const snapshot = state.memberships;
  if (!snapshot || state.starsState === "idle" || state.starsState === "error" ||
      state.listsState === "idle" || state.listsState === "error") return null;
  return state.stars.filter(r => !snapshot.repositories[r.nodeId]?.length);
}

export function inList(state: AppState, id: string | null) {
  if (id === null) return ungrouped(state) ?? [];
  return state.stars.filter(repo =>
    state.memberships?.repositories[repo.nodeId]?.some(m => m.listId === id),
  );
}

// Display complete local Stars immediately, including groups too large for a detail page.
// Keep the previous detail order where it exists. A missing snapshot is not an empty list.
export function cachedMembers(state: AppState, id: string | null) {
  if (id === null) return ungrouped(state);
  const group = state.lists.find(list => list.id === id);
  if (!group || !state.memberships) return null;
  const rows = inList(state, id);
  if (rows.length !== group.itemCount) return null;
  const prior = state.listDetails[id];
  if (!prior) return rows;
  const byId = new Map(rows.map(r => [r.nodeId, r]));
  const ordered: GitHubRepository[] = [];
  for (const item of prior.items) {
    const current = byId.get(item.nodeId);
    if (current) ordered.push(current);
    byId.delete(item.nodeId);
  }
  return ordered.concat(Array.from(byId.values()));
}

export function captureBatch(state: AppState, repos: readonly GitHubRepository[]): Batch {
  const { memberships, accountLogin, lists } = state;
  if (!memberships || !accountLogin) throw new Error("请先刷新账户与分组数据。");
  const seen = new Set<string>();
  const targets = repos.map(({ nodeId, fullName }) => {
    if (seen.has(nodeId) || !nodeId || nodeId.startsWith("rest:")) {
      throw new Error("仓库标识不完整，请刷新后重试。");
    }
    seen.add(nodeId);
    const before = (memberships.repositories[nodeId] ?? []).map(m => m.listId);
    return { nodeId, fullName, before };
  });
  return { login: accountLogin, lists, targets };
}

// List totals belong to the Lists tab. This control describes the selection only.
export function selectionStatus(
  picked: readonly Target[], listId: string, action?: ListChange,
) {
  const joined = picked.filter(row => row.before.includes(listId)).length;
  const outside = picked.length - joined;
  const hint = action === "add" ? "待加入" : action === "remove" ? "待移出"
    : joined === 0 ? "" : picked.length === 1 ? "已加入"
    : outside === 0 ? "所选均已加入" : "部分已加入";
  return { joined, outside, hint };
}

export function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every(id => b.includes(id));
}

// Untouched lists retain each repository's own original membership.
export function planChanges(selected: Target[], rules: Rules): Change[] {
  const result: Change[] = [];
  for (const repo of selected) {
    const ids = new Set(repo.before);
    for (const [id, op] of rules) {
      if (op === "add") ids.add(id);
      if (op === "remove") ids.delete(id);
    }
    const after = Array.from(ids);
    if (!sameIds(repo.before, after)) result.push({ ...repo, after });
  }
  return result;
}

type Page = { pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Slice = Page & { nodes: ({ id: string } | null)[] };
type RepoState = { id: string; nameWithOwner: string; viewerHasStarred: boolean };
type MembershipQuery = {
  viewer: {
    login: string;
    lists: Page & {
      totalCount: number;
      nodes: Array<{
        id: string; name: string; isPrivate: boolean;
        items: Slice & { totalCount: number };
      } | null>;
    };
  };
  nodes: (RepoState | null)[];
};
const query = `query MembershipSnapshot($after: String, $ids: [ID!]!) {
  viewer {
    login
    lists(first: 30, after: $after) {
      totalCount pageInfo { hasNextPage endCursor }
      nodes { id name isPrivate
        items(first: 100) {
          totalCount pageInfo { hasNextPage endCursor }
          nodes { ... on Repository { id } }
        }
      }
    }
  }
  nodes(ids: $ids) { ... on Repository { id nameWithOwner viewerHasStarred } }
}`;

type Members = Map<string, Set<string>>;
function nextPage(page: Page, seen: Set<string>): string | null {
  const { hasNextPage, endCursor } = page.pageInfo;
  if (hasNextPage === false) return null;
  if (!hasNextPage || !endCursor || seen.has(endCursor)) {
    throw new Error("GitHub 分页不完整，操作已停止。");
  }
  seen.add(endCursor);
  return endCursor;
}

// One complete list snapshot per chunk, shared by every target in that chunk.
async function readMembers(batch: Batch, rows: Change[], check: () => void): Promise<Members> {
  const known = new Map(batch.lists.map(l => [l.id, l]));
  const snapshot: Members = new Map();
  const pages = new Set<string>();
  const ids = rows.map(row => row.nodeId);
  let after: string | null = null;
  do {
    check();
    const response: MembershipQuery = await executeGraphQL<MembershipQuery>(query, { after, ids }, true);
    check();
    const { viewer, nodes } = response;
    if (viewer.login !== batch.login || nodes?.length !== ids.length || rows.some((row, index) => {
      const node = nodes[index];
      return node?.id !== row.nodeId || node.nameWithOwner !== row.fullName || node.viewerHasStarred !== true;
    })) throw new Error("账户、仓库或 Star 状态已变化，请刷新后重新选择。");
    if (viewer.lists.totalCount !== known.size) throw new Error("列表数量已变化，请刷新后重试。");
    for (const group of viewer.lists.nodes) {
      const original = group && known.get(group.id);
      if (!group || !original || snapshot.has(group.id) || original.name !== group.name ||
          original.isPrivate !== group.isPrivate) throw new Error("列表已变化，请刷新后重试。");
      const cursors = new Set<string>();
      const members = new Set<string>();
      let slice: Slice = group.items;
      while (true) {
        for (const item of slice.nodes) {
          if (!item?.id || members.has(item.id)) throw new Error("列表成员不完整，请刷新后重试。");
          members.add(item.id);
        }
        const next = nextPage(slice, cursors);
        if (!next) break;
        check();
        const more = await fetchListMembershipIds(group.id, next);
        check();
        if (!more || more.id !== group.id || more.name !== group.name) throw new Error("列表已改变。");
        slice = more.items;
      }
      if (members.size !== group.items.totalCount) throw new Error("成员数量有变化，请刷新后重试。");
      snapshot.set(group.id, members);
    }
    after = nextPage(viewer.lists, pages);
  } while (after);
  if (snapshot.size !== known.size) throw new Error("尚未读完所有列表，请刷新后重试。");
  return snapshot;
}

function currentIds(snapshot: Members, id: string) {
  return Array.from(snapshot.keys()).filter(group => snapshot.get(group)!.has(id));
}

// Aliases only use array indexes. All GitHub identifiers travel in typed variables.
async function submit(rows: Change[]) {
  const variables: Record<string, unknown> = {};
  const fields = rows.map(({ nodeId, after }, i) => {
    variables[`v${i}`] = { itemId: nodeId, listIds: after };
    return `r${i}: updateUserListsForItem(input: $v${i}) { item { ... on Repository { id } } lists { id } }`;
  });
  const params = rows.map((_, i) => `$v${i}: UpdateUserListsForItemInput!`);
  type Receipt = { item: { id: string } | null; lists: { id: string }[] | null };
  const receipts = await executeGraphQL<Record<string, Receipt | null>>(
    `mutation SaveMemberships(${params.join(", ")}) { ${fields.join("\n")} }`, variables,
  );
  for (const [index, row] of rows.entries()) {
    const receipt = receipts[`r${index}`];
    if (receipt?.item?.id !== row.nodeId || !Array.isArray(receipt.lists) ||
        !sameIds(row.after, receipt.lists.map(list => list.id))) {
      throw new Error("GitHub 未完整确认归属。");
    }
  }
}

export type BatchResult = {
  completed: number;
  unchanged: number;
  stoppedAt?: string;
  uncertain?: boolean;
  error?: string;
};

const CHUNK_SIZE = 10;

export async function applyBatch(
  store: GitHubDataStore,
  batch: Batch,
  changes: Change[],
  shouldStop: () => boolean,
  progress: (text: string) => void,
): Promise<BatchResult> {
  const check = captureCredentialGuard();
  const result: BatchResult = { completed: 0, unchanged: 0 };
  const known = new Set(batch.lists.map(l => l.id));
  const original = new Map(batch.targets.map(r => [r.nodeId, r]));
  const seen = new Set<string>();
  for (const row of changes) {
    const source = original.get(row.nodeId);
    if (!source || source.fullName !== row.fullName || seen.has(row.nodeId) ||
        !sameIds(source.before, row.before) || new Set(row.after).size !== row.after.length ||
        [...row.before, ...row.after].some(id => !known.has(id))) {
      throw new Error("变更范围无效，请重新选择。");
    }
    seen.add(row.nodeId);
  }

  return store.withMembershipQueue(async () => {
    let lastWrite = 0;
    for (let start = 0; start < changes.length; start += CHUNK_SIZE) {
      check();
      if (shouldStop()) break;
      const rows = changes.slice(start, start + CHUNK_SIZE);
      const range = changes.length > CHUNK_SIZE ? `（${start + 1}–${start + rows.length} / ${changes.length}）` : "";
      progress(`核对最新归属${range}…`);
      // Pace HTTP mutations, not individual repositories within one mutation.
      const delay = lastWrite + 1000 - Date.now();
      if (delay > 0) await wait(delay);
      check();
      if (shouldStop()) break;
      let snapshot: Members;
      try {
        snapshot = await readMembers(batch, rows, check);
      } catch (e) {
        check();
        result.error = errorMessage(e);
        break;
      }
      check();
      if (shouldStop()) break;
      const pending: Change[] = [];
      for (const row of rows) {
        const current = currentIds(snapshot, row.nodeId);
        if (sameIds(row.after, current)) result.unchanged++;
        else if (sameIds(row.before, current)) pending.push(row);
        else {
          result.stoppedAt = row.fullName;
          result.error = "归属已在其他位置修改。本批未写入，请重新核对。";
          break;
        }
      }
      if (result.error || !pending.length) {
        store.publishMemberships(batch.login, snapshot);
        if (result.error) break;
        continue;
      }
      if (store.getState().accountLogin !== batch.login) throw new Error("账户已变化。");
      if (shouldStop()) break;
      progress(`正在保存${range}…`);
      lastWrite = Date.now();
      try {
        await submit(pending);
        check();
        for (const row of pending) {
          for (const [groupId, members] of snapshot) {
            if (row.after.includes(groupId)) members.add(row.nodeId);
            else members.delete(row.nodeId);
          }
        }
        result.completed += pending.length;
      } catch (e) {
        check();
        // Aliased mutations are not atomic. A failed HTTP request can still have
        // changed a subset. Reconcile once without repeating ANY write.
        progress(`确认已发送的变更${range}…`);
        try {
          snapshot = await readMembers(batch, pending, check);
        } catch (readError) {
          check();
          result.error = `${errorMessage(e)}。无法核实本批结果，${errorMessage(readError)}`;
          result.uncertain = true;
          break;
        }
        for (const row of pending) {
          if (sameIds(row.after, currentIds(snapshot, row.nodeId))) result.completed++;
          else result.stoppedAt ??= row.fullName;
        }
        if (result.stoppedAt) result.error = errorMessage(e);
      }
      check();
      store.publishMemberships(batch.login, snapshot);
      if (result.error) break;
    }
    return result;
  });
}
