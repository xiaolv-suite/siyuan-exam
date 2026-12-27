<script lang="ts">
  import BankManagerView from "@/ui/practice/BankManagerView.svelte";
  import type { BankInfo } from "@/app";
  import type { BankCategory } from "@/core/bankCategory";
  import type { BankMetrics } from "@/ui/practice/services/bankStatsService";
  import type { SampleBankKind } from "@/ui/practice/services/bankLifecycleService";

  export interface BankManagerHostProps {
    banks: BankInfo[];
    activeBankId: string;
    bankMetrics?: Record<string, BankMetrics>;
    metricsRefreshing?: boolean;
    creating: boolean;
    offline: boolean;
    readLocal: (k: string) => string | null;
    writeLocal: (k: string, v: string) => void;
    t: (k: string, fb?: string) => string;
    onenterBank: (id: string) => Promise<void> | void;
    oncreateBank: (name: string, category: BankCategory, goImport?: boolean) => Promise<boolean>;
    oncreateSampleBank: (kind: SampleBankKind) => void;
    onrenameBank: (id: string, newName: string) => Promise<void>;
    onsetBankCategory: (id: string, category: BankCategory) => Promise<void>;
    onsyncBankToDoc: (id: string) => Promise<void>;
    onremoveBank: (id: string) => Promise<void>;
    onimportToBank: (id?: string) => Promise<void> | void;
    onopenMarketplace: () => void;
    onrefreshMetrics?: () => void;
  }

  let { initialProps }: { initialProps: BankManagerHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<BankManagerHostProps>({ ...initialProps });

  export function updateProps(nextProps: BankManagerHostProps): void {
    currentProps = { ...nextProps };
  }
</script>

<BankManagerView
  banks={currentProps.banks}
  activeBankId={currentProps.activeBankId}
  bankMetrics={currentProps.bankMetrics}
  metricsRefreshing={currentProps.metricsRefreshing}
  creating={currentProps.creating}
  offline={currentProps.offline}
  readLocal={currentProps.readLocal}
  writeLocal={currentProps.writeLocal}
  t={currentProps.t}
  onenterBank={currentProps.onenterBank}
  oncreateBank={currentProps.oncreateBank}
  oncreateSampleBank={currentProps.oncreateSampleBank}
  onrenameBank={currentProps.onrenameBank}
  onsetBankCategory={currentProps.onsetBankCategory}
  onsyncBankToDoc={currentProps.onsyncBankToDoc}
  onremoveBank={currentProps.onremoveBank}
  onimportToBank={currentProps.onimportToBank}
  onopenMarketplace={currentProps.onopenMarketplace}
  onrefreshMetrics={currentProps.onrefreshMetrics}
/>
