<script lang="ts">
  import ScratchpadDrawer from "@/ui/practice/ScratchpadDrawer.svelte";
  import { scratchpadTestStores } from "./scratchpadTestStores";

  const { qid: qidStore, text: textStore, mode: modeStore } = scratchpadTestStores;

  let {
    t,
    oninput = () => {},
    onclear = () => {},
  }: {
    t: (k: string, fb?: string) => string;
    oninput?: (val: string) => void;
    onclear?: () => void;
  } = $props();
</script>

<ScratchpadDrawer
  open={true}
  mode={$modeStore}
  text={$textStore}
  qid={$qidStore}
  {t}
  onmodeChange={(m) => modeStore.set(m)}
  oninput={(v) => { textStore.set(v); oninput(v); }}
  onclear={() => { textStore.set(""); onclear(); }}
  oncopy={() => {}}
  onclose={() => {}}
/>
