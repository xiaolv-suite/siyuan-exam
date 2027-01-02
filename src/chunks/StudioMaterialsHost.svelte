<script lang="ts">
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import { safeCopyText } from "@/libs/core/lv-window-bus";
  import { onMount } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import MaterialsView from "@/ui/practice/MaterialsView.svelte";
  import type { ExamApp } from "@/app";
  import type { MaterialDoc } from "@/core/materials";
  import type { MaterialNote } from "@/core/materialNotes";
  import { locatorLabel, needsRelocate } from "@/core/materialNotes";
  import { resolveLink } from "@/core/externalLinks";
  import { redactUrlForDisplay } from "@/core/urlRedaction";
  import { escapeHtml } from "@/libs/sanitize";
  import {
    getMaterialIconName as matIconName,
    registerMaterialFile as serviceRegisterMaterialFile,
    registerMaterialLinkInput as serviceRegisterMaterialLinkInput,
    removeMaterialWithConfirm as serviceRemoveMaterialWithConfirm,
    saveMaterialNoteItem as serviceSaveMaterialNoteItem,
    removeMaterialNoteWithConfirm as serviceRemoveMaterialNoteWithConfirm,
    resolveMaterialLocatedUrl as serviceResolveMaterialLocatedUrl,
    bridgeMaterialToManualAsync as serviceBridgeMaterialToManual,
    bridgeMaterialToAiAsync as serviceBridgeMaterialToAi,
    createBlankNoteFormState,
    getNoteDraftSignature,
    isNoteFormDirty,
    extractNoteEditValues,
    filterMaterialsList,
    type MaterialExtractMeta,
  } from "@/ui/practice/services/materialManagementService";

  export interface StudioMaterialsHostProps {
    app: ExamApp | null;
    offline: boolean;
    t: (k: string, fb?: string) => string;
    showMessage: (msg: string, time?: number, type?: "info" | "error") => void;
    onback: () => void;
    onchangeView: (view: "manual" | "siyuan" | "materials" | "import" | "ai") => void;
    onbridgedToManual: (payload: { source: string; stem?: string; toast: string }) => void;
    onbridgedToAi: (payload: {
      content: string;
      origin: string;
      material: MaterialDoc;
      meta: MaterialExtractMeta | null;
      toast: string;
    }) => void;
  }

  let { initialProps }: { initialProps: StudioMaterialsHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<StudioMaterialsHostProps>({ ...initialProps });
  const tr = (key: string, fallback = ""): string => currentProps.t?.(key, fallback) ?? fallback;

  export function updateProps(nextProps: StudioMaterialsHostProps): void {
    const prevApp = currentProps.app;
    currentProps = { ...nextProps };
    if (nextProps.app && nextProps.app !== prevApp) {
      loadMaterials();
    }
  }

  let materialsList = $state<MaterialDoc[]>([]);
  const materialNoteCounts = new SvelteMap<string, number>();
  const materialQuestionCounts = new SvelteMap<string, number>();
  let materialsBusy = $state(false);
  let materialFileInput = $state<HTMLInputElement | null>(null);
  let materialsNote = $state("");
  let matSubject = $state("");
  let matChapter = $state("");
  let matLink = $state("");
  let matLinkTitle = $state("");
  let materialsSearch = $state("");
  let selectedMaterialId = $state("");

  const materialsFiltered = $derived(filterMaterialsList(materialsList, materialsSearch));
  const selectedMaterial = $derived(
    materialsFiltered.find((m) => m.id === selectedMaterialId) ?? materialsFiltered[0] ?? null,
  );

  let notesOpenId = $state("");
  let notesCache = $state<MaterialNote[]>([]);
  let noteEditingId = $state("");
  let noteText = $state("");
  let notePage = $state("");
  let noteTime = $state("");
  let noteQuote = $state("");
  let noteTags = $state("");
  let noteFormError = $state("");
  let noteBaseline = $state("");
  const noteDrafts = new SvelteMap<
    string,
    { editingId: string; text: string; page: string; time: string; quote: string; tags: string; baseline: string }
  >();

  function currentNoteFormValues() {
    return { editingId: noteEditingId, text: noteText, page: notePage, time: noteTime, quote: noteQuote, tags: noteTags };
  }
  const noteDirty = $derived(isNoteFormDirty(currentNoteFormValues(), noteBaseline));

  function refreshMaterialNoteCount(materialId: string) {
    const notes = currentProps.app ? currentProps.app.listMaterialNotes(materialId) : [];
    materialNoteCounts.set(materialId, notes.length);
    return notes;
  }

  function refreshMaterialQuestionCount(materialId: string) {
    const count = currentProps.app ? currentProps.app.listQuestionRefs(materialId).length : 0;
    materialQuestionCounts.set(materialId, count);
    return count;
  }

  function loadMaterials() {
    if (!currentProps.app) return;
    materialsList = currentProps.app.listMaterials();
    materialNoteCounts.clear();
    materialQuestionCounts.clear();
    for (const material of materialsList) {
      refreshMaterialNoteCount(material.id);
      refreshMaterialQuestionCount(material.id);
    }
    if (selectedMaterialId && !materialsList.some((m) => m.id === selectedMaterialId)) selectedMaterialId = "";
    if (notesOpenId) {
      if (materialsList.some((m) => m.id === notesOpenId)) {
        notesCache = refreshMaterialNoteCount(notesOpenId);
      } else {
        notesOpenId = "";
        notesCache = [];
      }
    }
  }

  onMount(() => {
    loadMaterials();
  });

  async function onMaterialFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || materialsBusy || !currentProps.app) return;
    materialsBusy = true;
    materialsNote = "";
    try {
      const res = await serviceRegisterMaterialFile(
        currentProps.app,
        file,
        { subject: matSubject, chapter: matChapter },
        currentProps.t,
      );
      loadMaterials();
      if (res.material?.id) selectedMaterialId = res.material.id;
      materialsNote = res.message;
      currentProps.showMessage(tr("e4.materials.uploadedPrefix", "学习资料《") + file.name + tr("e4.materials.uploadedSuffix", "》已成功登记入库并选中，可立即带入出题！✓"), 3400, "info");
    } catch (err) {
      const msg = sanitizeLvUserError(err);
      materialsNote = msg;
      currentProps.showMessage(tr("e4.materials.uploadFailedPrefix", "资料上传失败：") + msg, 4000, "error");
    } finally {
      materialsBusy = false;
    }
  }

  async function registerMaterialLink() {
    if (!matLink.trim() || materialsBusy || !currentProps.app) return;
    materialsBusy = true;
    materialsNote = "";
    try {
      const res = await serviceRegisterMaterialLinkInput(
        currentProps.app,
        matLink,
        matLinkTitle,
        { subject: matSubject, chapter: matChapter },
        currentProps.t,
      );
      loadMaterials();
      matLink = "";
      matLinkTitle = "";
      materialsNote = res.message;
    } catch (err) {
      materialsNote = sanitizeLvUserError(err);
    } finally {
      materialsBusy = false;
    }
  }

  async function gatedOpen(url: string): Promise<void> {
    const link = resolveLink(url, window.location.href);
    if (link.disposition === "blocked") return;
    if (link.disposition === "internal") {
      window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    const { confirmDialogSync } = await import("@/libs/dialog");
    const ok = await confirmDialogSync({
      title: currentProps.t("gate.linkTitle"),
      content:
        "<div style='word-break:break-all;font-size:var(--lv-font-size-meta)'>" +
        escapeHtml(redactUrlForDisplay(link.href)) +
        "</div><p class='lv-hint' style='text-align:left'>" +
        currentProps.t("gate.linkDesc") +
        "</p>",
    });
    if (ok) {
      window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (await safeCopyText(link.href, typeof document !== "undefined" ? document : null)) {
      currentProps.showMessage(currentProps.t("gate.linkCopied"), 2400, "info");
    } else {
      currentProps.showMessage(tr("e4.materials.copyLinkFailed", "复制链接失败，请手动长按链接复制"), 2400, "error");
    }
  }

  function openMaterial(m: MaterialDoc) {
    selectedMaterialId = m.id;
    if (!currentProps.app) return;
    const url = serviceResolveMaterialLocatedUrl(currentProps.app, m);
    if (!url) {
      materialsNote = currentProps.t("materials.cannotOpen");
      return;
    }
    void gatedOpen(url);
  }

  async function bridgeMaterialToManual(m: MaterialDoc, note = "") {
    if (!currentProps.app) return;
    const b = await serviceBridgeMaterialToManual(currentProps.app, m, note);
    currentProps.onbridgedToManual({ source: b.source, stem: b.stem, toast: b.toast });
  }

  async function bridgeMaterialToAi(m: MaterialDoc, note = "") {
    if (!currentProps.app) return;
    materialsBusy = true;
    try {
      const bridged = await serviceBridgeMaterialToAi(currentProps.app, m, note);
      currentProps.onbridgedToAi({
        content: bridged.content,
        origin: `来源学习资料：${m.title}`,
        material: m,
        meta: bridged.meta,
        toast: bridged.toast,
      });
    } finally {
      materialsBusy = false;
    }
  }

  async function removeMaterialEntry(m: MaterialDoc) {
    if (!currentProps.app) return;
    const { confirmDialogSync } = await import("@/libs/dialog");
    materialsBusy = true;
    materialsNote = "";
    try {
      const res = await serviceRemoveMaterialWithConfirm(currentProps.app, m, confirmDialogSync, currentProps.t);
      if (res.success) {
        loadMaterials();
        if (notesOpenId === m.id) {
          notesOpenId = "";
          notesCache = [];
        }
        materialsNote = res.message;
      }
    } catch (err) {
      materialsNote = sanitizeLvUserError(err);
    } finally {
      materialsBusy = false;
    }
  }

  function refreshNotes(m: MaterialDoc) {
    notesCache = refreshMaterialNoteCount(m.id);
  }

  function resetNoteForm() {
    const b = createBlankNoteFormState();
    noteEditingId = b.editingId;
    noteText = b.text;
    notePage = b.page;
    noteTime = b.time;
    noteQuote = b.quote;
    noteTags = b.tags;
    noteFormError = b.formError;
    noteBaseline = getNoteDraftSignature(currentNoteFormValues());
  }

  function toggleNotes(m: MaterialDoc) {
    if (materialsBusy) return;
    if (notesOpenId) noteDrafts.set(notesOpenId, { ...currentNoteFormValues(), baseline: noteBaseline });
    notesOpenId = notesOpenId === m.id ? "" : m.id;
    if (notesOpenId) {
      refreshNotes(m);
      resetNoteForm();
      const draft = noteDrafts.get(m.id);
      if (draft) {
        noteEditingId = draft.editingId;
        noteText = draft.text;
        notePage = draft.page;
        noteTime = draft.time;
        noteQuote = draft.quote;
        noteTags = draft.tags;
        noteBaseline = draft.baseline;
      }
    }
  }

  async function startEditNote(n: MaterialNote) {
    if (materialsBusy || noteEditingId === n.id) return;
    if (noteDirty) {
      const { confirmDialogSync } = await import("@/libs/dialog");
      if (
        !(await confirmDialogSync({
          title: currentProps.t("materials.replaceDraftTitle"),
          content: currentProps.t("materials.replaceDraftConfirm"),
        }))
      ) {
        return;
      }
    }
    if (materialsBusy) return;
    const v = extractNoteEditValues(n);
    noteEditingId = v.editingId;
    noteText = v.text;
    notePage = v.page;
    noteTime = v.time;
    noteQuote = v.quote;
    noteTags = v.tags;
    noteFormError = "";
    noteBaseline = getNoteDraftSignature(currentNoteFormValues());
  }

  async function saveNote(m: MaterialDoc) {
    if (!noteText.trim() || materialsBusy || !currentProps.app) return;
    const signature = getNoteDraftSignature(currentNoteFormValues());
    noteFormError = "";
    materialsBusy = true;
    try {
      const res = await serviceSaveMaterialNoteItem(
        currentProps.app,
        m,
        {
          editingId: noteEditingId,
          text: noteText,
          page: notePage,
          time: noteTime,
          quote: noteQuote,
          tags: noteTags,
        },
        currentProps.t,
      );
      const savedNotes = refreshMaterialNoteCount(m.id);
      if (notesOpenId === m.id) {
        notesCache = savedNotes;
        if (signature === getNoteDraftSignature(currentNoteFormValues())) {
          resetNoteForm();
          noteDrafts.delete(m.id);
        }
      }
      materialsNote = res.message;
    } catch (err) {
      noteFormError = sanitizeLvUserError(err);
    } finally {
      materialsBusy = false;
    }
  }

  async function removeNoteEntry(m: MaterialDoc, n: MaterialNote) {
    if (materialsBusy || !currentProps.app) return;
    const { confirmDialogSync } = await import("@/libs/dialog");
    materialsBusy = true;
    try {
      const res = await serviceRemoveMaterialNoteWithConfirm(currentProps.app, n, confirmDialogSync, currentProps.t);
      if (res.success) {
        refreshNotes(m);
        if (noteEditingId === n.id) noteEditingId = "";
      }
    } catch (err) {
      materialsNote = sanitizeLvUserError(err);
    } finally {
      materialsBusy = false;
    }
  }

  function openMaterialAt(m: MaterialDoc, n: MaterialNote) {
    if (!currentProps.app) return;
    const url = serviceResolveMaterialLocatedUrl(currentProps.app, m, n.locator);
    if (!url) {
      materialsNote = currentProps.t("materials.cannotOpen");
      return;
    }
    void gatedOpen(url);
  }
</script>

<MaterialsView
  app={currentProps.app}
  offline={currentProps.offline}
  {materialsList}
  {materialsFiltered}
  {selectedMaterial}
  {materialsBusy}
  {materialsNote}
  bind:materialsSearch
  bind:matLink
  bind:matLinkTitle
  bind:matSubject
  bind:matChapter
  {notesOpenId}
  {notesCache}
  {noteEditingId}
  bind:notePage
  bind:noteTime
  bind:noteQuote
  bind:noteText
  bind:noteTags
  {noteDirty}
  {noteFormError}
  {materialNoteCounts}
  {materialQuestionCounts}
  t={currentProps.t}
  {matIconName}
  {locatorLabel}
  {needsRelocate}
  onback={currentProps.onback}
  onchangeView={(v) => {
    if (v === "materials") loadMaterials();
    currentProps.onchangeView(v);
  }}
  bind:materialFileInput
  onpickFile={() => materialFileInput?.click()}
  onfileChange={onMaterialFile}
  onregisterLink={registerMaterialLink}
  onselectMaterial={(id) => { selectedMaterialId = id; }}
  onopenMaterial={openMaterial}
  ontoggleNotes={toggleNotes}
  onbridgeToManual={bridgeMaterialToManual}
  onbridgeToAi={bridgeMaterialToAi}
  onremoveMaterial={(m) => void removeMaterialEntry(m)}
  onopenMaterialAt={openMaterialAt}
  onstartEditNote={(n) => void startEditNote(n)}
  onremoveNote={(m, n) => void removeNoteEntry(m, n)}
  onsaveNote={(m) => void saveNote(m)}
  onresetNoteForm={resetNoteForm}
/>
