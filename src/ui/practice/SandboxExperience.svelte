<script lang="ts">
  import Icon from "../shared/Icon.svelte";
  import { isImeComposing } from "@/libs/core/lv-ime";
  import {
    answerExamSandbox,
    moveExamSandbox,
    restartExamSandbox,
    scoreExamSandbox,
    submitExamSandbox,
    type ExamSandboxState,
  } from "@/core/sandboxMode";

  interface Props {
    open: boolean;
    model: ExamSandboxState;
    t: (key: string, fallback?: string) => string;
    onstate: (next: ExamSandboxState) => void;
    onclear: () => void;
    onclose: () => void;
  }
  let { open, model, t, onstate, onclear, onclose }: Props = $props();

  let cardEl = $state<HTMLDivElement | null>(null);
  let wasOpen = false;
  let returnFocusEl: HTMLElement | null = null;

  const current = $derived(model.questions[model.currentIndex] ?? null);
  const score = $derived(scoreExamSandbox(model));
  const answeredCount = $derived(Object.values(model.answers).filter((v) => String(v ?? "").trim() !== "").length);

  $effect(() => {
    if (open && cardEl && !wasOpen) {
      wasOpen = true;
      returnFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      queueMicrotask(() => cardEl?.focus());
    } else if (!open && wasOpen) {
      wasOpen = false;
      const target = returnFocusEl;
      returnFocusEl = null;
      queueMicrotask(() => target?.focus?.());
    }
  });

  function optionValue(q: { type: string; options?: string[] }, option: string): string {
    return q.type === "single" ? option.trim().charAt(0).toUpperCase() : option;
  }

  function selected(qid: string, value: string): boolean {
    return String(model.answers[qid] ?? "").trim().toUpperCase() === value.trim().toUpperCase();
  }

  function jump(index: number): void {
    if (!model.active || model.submitted) return;
    onstate({ ...model, currentIndex: Math.min(model.questions.length - 1, Math.max(0, index)) });
  }

  const cardStyle = "width:min(760px,100%);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;pointer-events:auto;padding:clamp(14px,3vw,22px);border-radius:var(--lv-r-card,20px);box-shadow:var(--lv-sh-pop);border:1px solid var(--lv-border-subtle);background:var(--b3-theme-background,var(--lv-surface,var(--lv-bg)));color:var(--b3-theme-on-background,var(--lv-text));box-sizing:border-box;";
  const dotBase = "flex:1 1 56px;min-height:32px;border-radius:9px;cursor:pointer;font:inherit;font-variant-numeric:tabular-nums;";
  const optBase = "display:flex;align-items:flex-start;gap:8px;width:100%;min-height:44px;padding:10px 12px;text-align:left;border-radius:12px;cursor:pointer;font:inherit;line-height:1.5;box-sizing:border-box;";
  const actionRow = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;";
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && !isImeComposing(e) && e.key === "Escape") {
      e.stopPropagation();
      onclose();
    }
  }}
/>

{#if open}
  <button
    type="button"
    class="lv-hotkeys-backdrop"
    aria-label={t("sandbox.close", "关闭体验沙盒")}
    onclick={onclose}
  ></button>
  <div class="lv-hotkeys-wrap" style="padding:12px;align-items:flex-end;box-sizing:border-box;">
    <div
      bind:this={cardEl}
      class="lv-card"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      aria-label={t("sandbox.title", "30 秒体验沙盒")}
      data-testid="exam-sandbox"
      style={cardStyle}
    >
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
        <div class="lv-dialog-title-wrap">
          <span class="lv-dialog-title-icon"><Icon name="flask" size={13} /></span>
          <span>{t("sandbox.title", "30 秒体验沙盒")}</span>
          <span class="lv-dialog-title-tag num">{t("sandbox.badge", "10 题卷")}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          {#if model.active && !model.submitted}
            <span class="lv-chip num" data-testid="exam-sandbox-progress" style="max-width:150px;">
              {t("sandbox.progress", "已答")} {answeredCount}/{model.questions.length}
            </span>
          {/if}
          <button class="lv-btn sm lv-btn--ghost" onclick={onclose} aria-label={t("sandbox.close", "关闭体验沙盒")} title={t("sandbox.close", "关闭体验沙盒")}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </div>

      <p data-testid="exam-sandbox-note" style="display:flex;align-items:flex-start;gap:6px;margin:0 0 12px;font-size:12px;line-height:1.5;color:var(--b3-theme-on-surface,var(--lv-muted));">
        <Icon name="sparkles" size={12} />
        {t("sandbox.note", "纯内存体验：不写题库、不做题流水、不落盘；点顶栏「清空沙盒」即刻归零。")}
      </p>

      {#if !model.submitted && current}
        <div role="group" aria-label={t("sandbox.questionNav", "题目导航")} style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
          {#each model.questions as q, i (q.id)}
            {@const done = String(model.answers[q.id] ?? "").trim() !== ""}
            {@const cur = i === model.currentIndex}
            <button
              type="button"
              class="num"
              data-done={done ? "true" : "false"}
              data-current={cur ? "true" : "false"}
              aria-label={`${t("sandbox.question", "第")} ${i + 1} ${t("sandbox.questionSuffix", "题")}`}
              aria-current={cur ? "true" : undefined}
              onclick={() => jump(i)}
              style={`${dotBase}border:1px solid ${done ? "var(--lv-accent)" : "var(--lv-border-subtle)"};background:${done ? "var(--lv-accent-soft)" : "var(--b3-theme-surface,var(--lv-surface))"};color:${done ? "var(--lv-accent)" : "inherit"};${cur ? "outline:2px solid var(--lv-accent);outline-offset:1px;font-weight:700;" : ""}`}
            >{i + 1}</button>
          {/each}
        </div>

        <div data-testid="exam-sandbox-question" style="border:1px solid var(--lv-border-subtle);border-radius:14px;padding:14px;background:var(--b3-theme-surface,var(--lv-surface));">
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <span class="lv-chip sm num">{t("sandbox.question", "第")} {model.currentIndex + 1} / {model.questions.length} {t("sandbox.questionSuffix", "题")}</span>
            <span class="lv-chip sm">{current.kp}</span>
            <span class="lv-chip sm">{current.type === "single" ? t("sandbox.typeSingle", "单选") : current.type === "judge" ? t("sandbox.typeJudge", "判断") : t("sandbox.typeFill", "填空")}</span>
          </div>
          <h3 style="margin:0 0 12px;font-size:16px;line-height:1.55;overflow-wrap:anywhere;">{current.stem}</h3>

          {#if current.type === "fill"}
            <label for="lv-sandbox-fill" style="display:grid;gap:6px;font-size:12px;color:var(--b3-theme-on-surface,var(--lv-muted));">
              {t("sandbox.fillLabel", "你的答案")}
              <input
                id="lv-sandbox-fill"
                type="text"
                autocomplete="off"
                data-testid="exam-sandbox-fill"
                value={model.answers[current.id] ?? ""}
                placeholder={t("sandbox.fillPlaceholder", "输入答案后点「下一题」")}
                oninput={(e) => onstate(answerExamSandbox(model, current.id, (e.currentTarget as HTMLInputElement).value))}
                style="width:100%;min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--lv-border-subtle);background:var(--b3-theme-background,var(--lv-surface));color:inherit;font:inherit;box-sizing:border-box;"
              />
            </label>
          {:else}
            <div role="group" aria-label={t("sandbox.options", "选项")} style="display:grid;gap:8px;">
              {#each current.options ?? [] as opt, oi (current.id + ":" + oi)}
                {@const val = optionValue(current, opt)}
                {@const on = selected(current.id, val)}
                <button
                  type="button"
                  aria-pressed={on}
                  onclick={() => onstate(answerExamSandbox(model, current.id, val))}
                  style={`${optBase}border:1px solid ${on ? "var(--lv-accent)" : "var(--lv-border-subtle)"};background:${on ? "var(--lv-accent-soft)" : "var(--b3-theme-background,var(--lv-surface))"};color:${on ? "var(--lv-accent)" : "inherit"};`}
                >
                  <span aria-hidden="true" style="width:18px;height:18px;flex-shrink:0;border-radius:50%;border:1px solid currentColor;display:inline-flex;align-items:center;justify-content:center;font-size:12px;line-height:1;">{on ? "✓" : ""}</span>
                  <span>{opt}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>

        <div style={actionRow}>
          <button
            type="button"
            class="lv-btn sm lv-btn--ghost"
            disabled={model.currentIndex === 0}
            onclick={() => onstate(moveExamSandbox(model, -1))}
          >
            <Icon name="arrow-left" size={13} /> {t("sandbox.prev", "上一题")}
          </button>
          <span class="fn__flex-1"></span>
          {#if model.currentIndex < model.questions.length - 1}
            <button
              type="button"
              class="lv-btn sm lv-btn--primary"
              data-testid="exam-sandbox-next"
              onclick={() => onstate(moveExamSandbox(model, 1))}
            >
              {t("sandbox.next", "下一题")} <Icon name="arrow-right" size={13} />
            </button>
          {:else}
            <button
              type="button"
              class="lv-btn sm lv-btn--primary"
              data-testid="exam-sandbox-submit"
              onclick={() => onstate(submitExamSandbox(model))}
            >
              <Icon name="check" size={13} /> {t("sandbox.submit", "交卷看结果")}
            </button>
          {/if}
        </div>
      {:else if model.submitted}
        <div data-testid="exam-sandbox-result" style="display:grid;gap:12px;">
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px;border-radius:14px;background:var(--lv-accent-soft);border:1px solid var(--lv-border-subtle);">
            <span class="num" style="font-size:34px;font-weight:800;line-height:1;color:var(--lv-accent);">{score.correct}<small style="font-size:15px;font-weight:600;">/{score.total}</small></span>
            <div>
              <b>{t("sandbox.resultTitle", "体验完成")}</b>
              <p class="lv-muted" style="margin:4px 0 0;overflow-wrap:anywhere;">
                {t("sandbox.resultDetail", "答对")} {score.correct} / {score.total} · {t("sandbox.accuracy", "正确率")} {score.accuracy}% · {t("sandbox.answered", "已作答")} {score.answered}/{score.total}
              </p>
            </div>
          </div>
          {#if score.wrongIds.length}
            <div style="display:grid;gap:8px;">
              <b>{t("sandbox.reviewTitle", "错题速览")}</b>
              {#each model.questions.filter((q) => score.wrongIds.includes(q.id)) as q (q.id)}
                <div style="padding:10px 12px;border-radius:12px;border:1px solid var(--lv-border-subtle);background:var(--b3-theme-surface,var(--lv-surface));">
                  <p style="margin:0 0 6px;font-weight:600;line-height:1.5;overflow-wrap:anywhere;">{q.stem}</p>
                  <p style="display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 4px;font-size:12px;overflow-wrap:anywhere;">
                    <span>{t("sandbox.yourAnswer", "你的答案")}：{model.answers[q.id] || t("sandbox.unanswered", "未作答")}</span>
                    <span style="color:var(--lv-green);">{t("sandbox.correctAnswer", "正确答案")}：{q.answer}</span>
                  </p>
                  <p class="lv-muted" style="margin:0;font-size:12px;line-height:1.5;overflow-wrap:anywhere;">{q.analysis}</p>
                </div>
              {/each}
            </div>
          {:else}
            <p style="display:flex;align-items:center;gap:8px;margin:0;padding:10px 12px;border-radius:12px;background:var(--lv-green-soft);color:var(--lv-green);font-weight:600;">
              <Icon name="award" size={15} /> {t("sandbox.perfect", "10 题全对，体验满分！")}
            </p>
          {/if}
          <div style={actionRow}>
            <button type="button" class="lv-btn sm" onclick={() => onstate(restartExamSandbox())}>
              <Icon name="rotate" size={13} /> {t("sandbox.retry", "再体验一次")}
            </button>
            <span class="fn__flex-1"></span>
            <button type="button" class="lv-btn sm lv-btn--ghost" data-testid="exam-sandbox-clear" onclick={onclear} style="color:var(--lv-red);">
              <Icon name="trash" size={13} /> {t("sandbox.clear", "一键清空并退出")}
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}
