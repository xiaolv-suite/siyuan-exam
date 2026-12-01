<script lang="ts">
  import type { ComponentProps } from "svelte";
  import PdfCropModal from "@/ui/practice/PdfCropModal.svelte";

  type ModalProps = ComponentProps<typeof PdfCropModal>;

  let { initialProps }: { initialProps: ModalProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<ModalProps>({ ...initialProps });

  export function updateProps(nextProps: ModalProps): void {
    currentProps = { ...nextProps };
  }
</script>

<PdfCropModal {...currentProps} />
