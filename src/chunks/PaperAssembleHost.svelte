<script lang="ts">
  import type { ComponentProps } from "svelte";
  import PaperAssembleModal from "@/ui/practice/PaperAssembleModal.svelte";

  type ModalProps = ComponentProps<typeof PaperAssembleModal>;

  let { initialProps }: { initialProps: ModalProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<ModalProps>({ ...initialProps });

  export function updateProps(nextProps: ModalProps): void {
    currentProps = { ...nextProps };
  }
</script>

<PaperAssembleModal {...currentProps} />
