import { useBatchSelection } from "./batch-memberships-page";
import { cachedMembers, matchesRepository, resultCount } from "../services/batch-memberships";
import { Button, List, Section, Text, VStack, useEffect, useMemo, useState } from "scripting";
import type { AppState, GitHubListSummary, GitHubRepository } from "../types";
import type { GitHubDataStore } from "../services/data-store";
import { displayError } from "../services/errors";
import { glassListPageProps } from "../ui/glass-list-page";
import { RepositoryCard } from "../ui/repository-row";
import { RepositoryListsSheet } from "./repository-lists-sheet";

export function ListDetailPage(props: {
  store: GitHubDataStore;
  list: GitHubListSummary | null;
}) {
  const { store } = props;
  const list = props.list;
  const id = list?.id ?? null;
  const title = list?.name ?? "未分组";
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<AppState>(() => store.getState());
  const [managedRepository, setManagedRepository] =
    useState<GitHubRepository | null>(null);
  async function openListManager(repository: GitHubRepository) {
    const snapshot = store.getState();
    if (!snapshot.memberships) {
      try {
        await store.refreshMemberships();
      } catch (error) {
        await Dialog.alert({
          title: "无法管理列表",
          message:
            typeof error === "object" && error !== null && "message" in error
              ? String(error.message)
              : String(error),
        });
        return;
      }
    }
    setState(store.getState());
    setManagedRepository(repository);
  }

  const [query, setQuery] = useState("");
  const local = useMemo(() => cachedMembers(state, id),
    [id, state.memberships, state.stars, state.lists, state.listDetails]);
  const detail = id === null ? null : state.listDetails[id];
  const items = local ?? detail?.items;
  const keyword = query.trim().toLowerCase();
  const visible = useMemo(
    () => (items ?? []).filter(repo => matchesRepository(repo, keyword)),
    [items, keyword],
  );
  const partial = local === null && !!detail?.hasNextPage;
  const total = partial ? detail?.itemCount : items?.length;
  const countLabel = items && total !== undefined
    ? resultCount(total, visible.length, !!keyword, items.length)
    : "";
  const batch = useBatchSelection(store, visible, id ?? "ungrouped", countLabel);
  const error = loadError ?? (id && !local ? displayError(state.detailErrors[id] ?? null) : null);
  const status = error ? error : !items ? "正在读取…"
    : !items.length ? (list ? "分组为空" : state.stars.length ? "所有收藏均已分组" : "暂无 Stars")
    : !visible.length ? (partial ? "已加载的仓库中没有匹配结果" : "没有匹配的仓库")
    : null;

  async function refresh() {
    setLoadError(null);
    try {
      await store.refreshStarsAndMemberships();
      if (id !== null && cachedMembers(store.getState(), id) === null) {
        await store.refreshListDetail(id);
      }
    } catch (e) {
      setLoadError("未能更新分组，请下拉重试。");
    }
  }

  useEffect(() => {
    const unsubscribers = [
      store.subscribe("lists", setState),
      store.subscribe("stars", setState),
    ];
    let disposed = false;
    const current = store.getState();
    if (id !== null) unsubscribers.push(store.subscribe(`detail:${id}`, setState));
    // Don't refetch on every navigation. Normal launch sync and pull-to-refresh
    // update the same store. A cold start can fall back to paginated details.
    if (cachedMembers(current, id) === null) {
      const request = id !== null ? store.openListDetail(id)
        : current.listsState === "loaded" && current.starsState === "loaded"
          ? store.refreshMemberships() : store.refreshStarsAndMemberships();
      void request.catch(() => {
        if (!disposed) setLoadError("暂时无法获取分组，请下拉重试。");
      });
    }
    return () => {
      disposed = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [id]);

  return (
    <List
      navigationTitle={batch.active ? `已选 ${batch.count} 个` : title}
      {...glassListPageProps()}
      listRowSpacing={0}
      refreshable={batch.active ? undefined : refresh}
      searchable={{
        value: query, onChanged: setQuery, prompt: "搜索仓库",
        placement: "navigationBarDrawerAlwaysDisplay",
      }}
      toolbar={batch.toolbar ?? {
        topBarTrailing: (
          <Button title="批量管理归属" systemImage="checklist" labelStyle="iconOnly"
            disabled={!visible.length} action={batch.begin} />
        ),
      }}
      sheet={
        managedRepository
          ? {
              isPresented: true,
              onChanged: (presented: boolean) => {
                if (!presented) setManagedRepository(null);
              },
              content: (
                <RepositoryListsSheet
                  store={store}
                  repository={managedRepository}
                  lists={state.lists}
                  initialListIds={(
                    state.memberships?.repositories[managedRepository.nodeId] ??
                    []
                  ).map((membership) => membership.listId)}
                  onClose={() => setManagedRepository(null)}
                />
              ),
            }
          : undefined
      }
    >
      <Section header={
        <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {batch.header ?? (countLabel ? (
            <Text foregroundStyle="secondaryLabel">{countLabel}</Text>
          ) : null)}
          {status ? (
            <Text font="footnote" foregroundStyle={error ? "systemRed" : "secondaryLabel"}>
              {status}
            </Text>
          ) : null}
        </VStack>
      }>
        {visible.map(repo => (
          <RepositoryCard
            key={repo.nodeId}
            repository={repo}
            selection={batch.selection(repo)}
            onManageLists={() => { void openListManager(repo); }}
          />
        ))}
        {id !== null && partial ? (
          <Button title={`加载下一页（还剩 ${Math.max(0, (total ?? 0) - (items?.length ?? 0))} 个）`} action={() => {
            setLoadError(null);
            void store.loadNextListDetailPage(id).catch(() => setLoadError("加载失败，请重试。"));
          }} />
        ) : null}
      </Section>
    </List>
  );
}
