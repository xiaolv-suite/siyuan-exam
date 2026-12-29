<script lang="ts">
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import { onDestroy, onMount, tick } from "svelte";
  import { invalidateChunk, loadChunk, type ChunkName, type ExamChunkMount } from "@/libs/chunk-loader";
  import Icon from "./Icon.svelte";

  interface Props {
    chunkName: ChunkName;
    title: string;
    loadingText?: string;
    chunkProps: Record<string, unknown>;
    modalOverlay?: boolean;
    onback?: () => void;
    t?: (key: string, fallback?: string) => string;
  }

  let {
    chunkName,
    title,
    loadingText = "正在按需加载功能模块…",
    chunkProps,
    modalOverlay = false,
    onback,
    t,
  }: Props = $props();

  const tr = (key: string, fallback = ""): string => t?.(key, fallback) ?? fallback;

  let mountTarget: HTMLDivElement | undefined = $state();
  let loading = $state(true);
  let errorMsg = $state("");
  let alive = true;
  let loadSeq = 0;
  let mountedHandle: { update?(nextProps: Record<string, unknown>): void; destroy(): void } | null = null;

  async function loadAndMount(forceRetry = false): Promise<void> {
    const seq = ++loadSeq;
    if (forceRetry) {
      invalidateChunk(chunkName);
    }
    loading = true;
    errorMsg = "";
    try {
      const mod = await loadChunk<ExamChunkMount>(chunkName);
      if (!alive || seq !== loadSeq) return;
      if (!mod || typeof mod.mount !== "function") {
        throw new Error(`模块 ${chunkName} 未注册有效的 mount 入口`);
      }
      loading = false;
      await tick();
      if (!alive || seq !== loadSeq || !mountTarget) return;
      mountedHandle?.destroy();
      mountedHandle = mod.mount(mountTarget, chunkProps);
    } catch (err) {
      if (!alive || seq !== loadSeq) return;
      errorMsg = `${title}分包加载失败：${sanitizeLvUserError(err)}。请确认 chunks/${chunkName}.js 完整后重试。`;
      loading = false;
    }
  }

  $effect(() => {
    const nextProps = chunkProps;
    if (mountedHandle && !loading && !errorMsg) {
      mountedHandle.update?.(nextProps);
    }
  });

  onMount(() => {
    void loadAndMount();
  });

  onDestroy(() => {
    alive = false;
    loadSeq += 1;
    mountedHandle?.destroy();
    mountedHandle = null;
  });
</script>

{#if loading}
  <div class={modalOverlay ? "lv-modal-mask" : "lv-pad"} role="status" aria-live="polite">
    <div class={modalOverlay ? "lv-modal-card lv-empty" : "lv-empty"} style={modalOverlay ? "max-width:420px;padding:28px" : ""}>
      <div class="lv-empty-icon"><Icon name="rotate" size={28} /></div>
      <b>{tr("e4.chunk.loading", "正在加载")} {title}</b>
      <p class="lv-muted" style="margin-top:6px;font-size:12.5px">{loadingText}</p>
    </div>
  </div>
{:else if errorMsg}
  <div class={modalOverlay ? "lv-modal-mask" : "lv-pad"} role="alert">
    <div class={modalOverlay ? "lv-modal-card lv-empty" : "lv-empty"} style={modalOverlay ? "max-width:460px;padding:28px" : ""}>
      <div class="lv-empty-icon"><Icon name="alert-triangle" size={28} /></div>
      <b>{title}{tr("e4.chunk.failed", "加载失败")}</b>
      <p class="lv-muted" style="margin-top:6px;font-size:12.5px;max-width:460px;margin-inline:auto">{errorMsg}</p>
      <div class="lv-row" style="justify-content:center;margin-top:14px;gap:8px">
        <button type="button" class="lv-btn lv-btn--primary" onclick={() => void loadAndMount(true)}>{tr("e4.chunk.retry", "重试加载")}</button>
        {#if onback}
          <button type="button" class="lv-btn lv-btn--ghost" onclick={onback}>{modalOverlay ? "关闭" : "返回"}</button>
        {/if}
      </div>
    </div>
  </div>
{:else}
  <div class="lv-chunk-host" bind:this={mountTarget}></div>
{/if}
