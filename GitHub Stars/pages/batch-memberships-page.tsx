import {
  AppEvents, Button, HStack, Image, List, Navigation,
  NavigationStack, Script, Section, Text, VStack, useEffect, useRef, useState,
  type ScenePhase,
} from "scripting";
import { captureCredentialGuard } from "../auth/token";
import type { GitHubDataStore } from "../services/data-store";
import type { GitHubRepository, GitHubListSummary } from "../types";
import { errorMessage } from "../services/errors";
import {
  applyBatch, captureBatch, planChanges, selectionStatus,
  type Batch, type BatchResult, type ListChange,
} from "../services/batch-memberships";

type Props = { store: GitHubDataStore; batch: Batch };
type Step = "edit" | "preview" | "saving" | "done";

// Selection is local to the visible list. No reads on begin, tap, search or select all.
export function useBatchSelection(
  store: GitHubDataStore,
  visible: readonly GitHubRepository[],
  scope: string,
  countLabel: string,
) {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<Map<string, GitHubRepository>>(() => new Map());
  const [waiting, setWaiting] = useState(false);
  const guard = useRef<(() => void) | null>(null);
  const opening = useRef(false);
  const all = visible.length > 0 && visible.every(r => selected.has(r.nodeId));

  function cancel() {
    guard.current = null;
    setActive(false);
    setSelected(new Map());
    setWaiting(false);
  }
  useEffect(() => {
    cancel();
    const off = store.subscribe("settings", () => {
      try { guard.current?.(); } catch { cancel(); }
    });
    return () => { guard.current = null; off(); };
  }, [store, scope]);

  function begin() {
    guard.current = captureCredentialGuard();
    setActive(true);
  }
  function toggle(rows: readonly GitHubRepository[], add: boolean) {
    if (opening.current) return;
    setSelected(current => {
      const next = new Map(current);
      for (const repo of rows) {
        if (add) next.set(repo.nodeId, repo);
        else next.delete(repo.nodeId);
      }
      return next;
    });
  }
  async function edit() {
    const session = guard.current;
    if (!session || !selected.size || opening.current) return;
    opening.current = true;
    try {
      session();
      const current = store.getState();
      if (!current.memberships && current.listsState === "loaded") {
        // Only a cold start can need a membership read. Never reload all Stars here.
        setWaiting(true);
        await store.refreshMemberships();
      }
      if (session !== guard.current) return;
      session();
      const state = store.getState();
      if (!state.lists.length) throw new Error("请先在「列表」中创建一个列表。");
      const batch = captureBatch(state, Array.from(selected.values()));
      setWaiting(false);
      const changed = await Navigation.present<boolean>({
        element: <BatchPage store={store} batch={batch} />,
        modalPresentationStyle: "pageSheet",
      });
      if (changed && session === guard.current) cancel();
    } catch (error) {
      if (session === guard.current) {
        await Dialog.alert({ title: "无法管理归属", message: errorMessage(error) });
      }
    } finally {
      opening.current = false;
      if (session === guard.current) setWaiting(false);
    }
  }
  const toolbar = active ? {
    topBarTrailing: [
      <Button title="取消" action={cancel} />,
      <Button title={waiting ? "读取中…" : "管理"} disabled={!selected.size || waiting}
        action={() => { void edit(); }} />,
    ],
  } : undefined;
  const hidden = active ? selected.size - visible.filter(r => selected.has(r.nodeId)).length : 0;
  const header = active ? (
    <VStack spacing={3} alignment="leading" frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        <Text foregroundStyle="secondaryLabel" frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {countLabel}
        </Text>
        {visible.length ? (
          <Button title={all ? "取消当前全选" : "全选当前结果"} disabled={waiting}
            action={() => toggle(visible, !all)} />
        ) : null}
      </HStack>
      {hidden > 0 ? (
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {`另有 ${hidden} 个已选仓库不在当前结果中`}
        </Text>
      ) : null}
    </VStack>
  ) : null;
  function selection(repo: GitHubRepository) {
    if (!active) return undefined;
    const checked = selected.has(repo.nodeId);
    return { checked, toggle: () => toggle([repo], !checked) };
  }
  return { active, begin, header, toolbar, selection, count: selected.size };
}

function BatchPage({ store, batch }: Props) {
  const dismiss = Navigation.useDismiss();
  const [step, setStep] = useState<Step>("edit");
  const [rules, setRules] = useState<Map<string, ListChange>>(() => new Map());
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<BatchResult | null>(null);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  const running = useRef(false);
  const alive = useRef(true);
  const session = useRef<(() => void) | null>(null);

  function stopSaving() {
    if (!running.current) return;
    stop.current = true;
    setStopping(true);
  }

  useEffect(() => {
    alive.current = true;
    session.current = captureCredentialGuard();
    const scene = (phase: ScenePhase) => {
      if (phase === "background") stopSaving();
    };
    const remove = Script.onMinimize?.(stopSaving);
    AppEvents.scenePhase.addListener(scene);
    return () => {
      alive.current = false;
      stop.current = true;
      remove?.();
      AppEvents.scenePhase.removeListener(scene);
    };
  }, []);

  const { targets: picked, lists } = batch;
  const names = new Map(lists.map(list => [list.id, list.name]));
  const label = (ids: string[]) => ids.map(id => names.get(id)).join("、") || "未分组";
  const changes = planChanges(picked, rules);
  const removed = changes.filter(r => r.before.some(id => !r.after.includes(id)));
  const cleared = changes.filter(r => !r.after.length);

  async function editRule(list: GitHubListSummary) {
    const { joined, outside } = selectionStatus(picked, list.id);
    let op: ListChange | undefined;
    if (!rules.has(list.id)) {
      if (!joined) op = "add";
      else if (!outside) op = "remove";
      else {
        const index = await Dialog.actionSheet({
          title: list.name,
          message: `所选仓库中，${joined} 个已在列表，${outside} 个尚未加入。`,
          actions: [
            { label: `加入其余 ${outside} 个` },
            { label: `移出已加入的 ${joined} 个`, destructive: true },
          ],
        });
        if ((index !== 0 && index !== 1) || !alive.current) return;
        op = index === 0 ? "add" : "remove";
      }
    }
    setRules(current => {
      const next = new Map(current);
      if (op) next.set(list.id, op);
      else next.delete(list.id);
      return next;
    });
  }

  async function apply() {
    if (running.current || step !== "preview" || !changes.length) return;
    running.current = true;
    try {
      session.current?.();
      setStep("saving");
      setMessage("正在核对最新归属…");
      const outcome = await applyBatch(store, batch, changes, () => stop.current,
        text => { if (alive.current) setMessage(text); });
      if (!alive.current) return;
      if (!outcome.error && outcome.completed + outcome.unchanged === changes.length) {
        dismiss(true);
        return;
      }
      setResult(outcome);
      setStep("done");
    } catch (e) {
      if (alive.current) {
        setMessage(errorMessage(e));
        setStep("done");
      }
    } finally {
      running.current = false;
    }
  }

  function back() {
    if (step === "saving") return stopSaving();
    if (step === "preview") return setStep("edit");
    dismiss(step === "done");
  }
  const titles: Record<Step, string> = {
    edit: "管理归属",
    preview: "核对变更", saving: "核对变更", done: "处理结果",
  };
  const left = step === "saving" ? "停止" : step === "done" ? "完成" :
    step === "edit" ? "取消" : "返回";
  return (
    <NavigationStack>
      <List
        navigationTitle={titles[step]}
        navigationBarTitleDisplayMode="inline"
        interactiveDismissDisabled={step === "saving"}
        toolbar={{
          cancellationAction: <Button title={left} disabled={step === "saving" && stopping} action={back} />,
          confirmationAction: step === "edit" ? (
            <Button title="核对变更" disabled={!changes.length} action={() => setStep("preview")} />
          ) : step === "preview" ? (
            <Button title="应用变更" action={() => { void apply(); }} />
          ) : undefined,
        }}
      >
        {step === "edit" ? (
          <Section header={<Text>已选 {picked.length} 个仓库</Text>}
            footer={<Text>点列表标记加入或移出，再点撤销。部分已加入时可选操作。应用前不会写入。</Text>}>
            {lists.map(list => {
              const action = rules.get(list.id);
              const { hint, joined, outside } = selectionStatus(picked, list.id, action);
              return (
                <Button key={list.id} buttonStyle="plain" action={() => { void editRule(list); }}>
                  <HStack spacing={8} contentShape="rect" frame={{ minHeight: 44, maxWidth: "infinity" }}>
                    <Text frame={{ maxWidth: "infinity", alignment: "leading" }}>{list.name}</Text>
                    {hint ? (
                      <Text font="footnote" foregroundStyle={action === "remove" ? "systemRed" : action ? "accentColor" : "secondaryLabel"}>
                        {hint}
                      </Text>
                    ) : null}
                    <Image
                      systemName={action ? "arrow.uturn.backward" : !joined ? "plus.circle" : !outside ? "minus.circle" : "chevron.up.chevron.down"}
                      foregroundStyle={action ? "accentColor" : "secondaryLabel"}
                    />
                  </HStack>
                </Button>
              );
            })}
          </Section>
        ) : null}
        {step === "preview" || step === "saving" ? (
          <>
            <Section header={<Text>{step === "saving" ? (stopping ? "核实当前批次后停止…" : message) : "即将更新 GitHub 列表"}</Text>}>
              <Text>已选 {picked.length} 个仓库，将更新 {changes.length} 个。</Text>
              {removed.length ? (
                <Text foregroundStyle="systemRed">
                  {`${removed.length} 个仓库涉及移出操作。${cleared.length ? `其中 ${cleared.length} 个将变为未分组。` : ""}`}
                </Text>
              ) : null}
              <Text foregroundStyle="secondaryLabel">公开列表对其他人可见。移出列表不会取消 Star。</Text>
            </Section>
            <Section header={<Text>原归属 → 最终归属</Text>}>
              {changes.map(row => (
                <VStack key={row.nodeId} spacing={4} alignment="leading">
                  <Text>{row.fullName}</Text>
                  <Text font="footnote" foregroundStyle="secondaryLabel">{label(row.before)} → {label(row.after)}</Text>
                </VStack>
              ))}
            </Section>
          </>
        ) : null}
        {step === "done" ? (
          <Section>
            {result ? <>
              <Text>已核实更新 {result.completed} 个仓库</Text>
              {picked.length > changes.length || result.unchanged > 0 ? (
                <Text>无需更新 {picked.length - changes.length + result.unchanged} 个仓库</Text>
              ) : null}
              {changes.length > result.completed + result.unchanged ? (
                <Text>尚未确认完成 {changes.length - result.completed - result.unchanged} 个仓库</Text>
              ) : null}
              {result.stoppedAt ? <Text>{result.stoppedAt}</Text> : null}
              {result.error ? <Text foregroundStyle="systemRed">{result.error}</Text> : null}
              {result.uncertain ? <Text>请刷新后核对最新归属，不要重复提交。</Text> : null}
            </> : <Text foregroundStyle="systemRed">{message} 请刷新后核对已发送的变更。</Text>}
          </Section>
        ) : null}
      </List>
    </NavigationStack>
  );
}
