<script lang="ts">
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import MarketplaceStudioView from "@/ui/practice/MarketplaceStudioView.svelte";
  import { cartItemsToQuestions, type MarketplaceCartItem } from "@/core/marketplaceCart";
  import { installCartQuestionsToBank } from "@/ui/practice/services/marketplaceService";
  import type { ExamApp, BankInfo } from "@/app";
  import type { Question } from "@/core/types";
  import { localDateKeyOf } from "@/core/checkinBridge";

  export interface StudioMarketHostProps {
    app: ExamApp;
    banks: BankInfo[];
    readLocal: (k: string) => string | null;
    writeLocal: (k: string, v: string) => void;
    showMessage: (msg: string, time?: number, type?: "info" | "error") => void;
    t?: (k: string, fb?: string) => string;
    onback?: () => void;
    onbankCreated?: (bankId: string) => void;
    onstartCartDrillPrepared?: (targetBankId: string, qs: Question[], createdNewBank: boolean) => Promise<void>;
    oncloneCartToBankPrepared?: (targetBankId: string, bankName: string, qs: Question[]) => Promise<void>;
  }

  let { initialProps }: { initialProps: StudioMarketHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<StudioMarketHostProps>({ ...initialProps });
  const tr = (key: string, fallback = ""): string => currentProps.t?.(key, fallback) ?? fallback;

  export function updateProps(nextProps: StudioMarketHostProps): void {
    currentProps = { ...nextProps };
  }

  async function handleStartCartDrill(cartItems: MarketplaceCartItem[]) {
    try {
      const qs = cartItemsToQuestions(cartItems);
      const nowStr = localDateKeyOf(Date.now()).slice(5).replace("-", "");
      const bankTitle = `🛒 集市挑选专练-${nowStr}`;
      const existing = currentProps.banks.find((b) => b.name === bankTitle);
      let targetBankId = existing?.id;
      let createdNewBank = false;
      if (!targetBankId) {
        const bRes = await installCartQuestionsToBank(currentProps.app, bankTitle, qs);
        if (!bRes.success || !bRes.bankId) {
          currentProps.showMessage(tr("e4.market.createFailedPrefix", "创建专练题库失败：") + (bRes.error || tr("e4.market.unknownError", "未知错误")), 3500, "error");
          return;
        }
        targetBankId = bRes.bankId;
        createdNewBank = true;
      } else {
        for (const q of qs) {
          await currentProps.app.writeManualQuestion(targetBankId, q);
        }
      }
      await currentProps.onstartCartDrillPrepared?.(targetBankId, qs, createdNewBank);
    } catch (err) {
      currentProps.showMessage(tr("e4.market.basketLaunchFailedPrefix", "启动试题篮练习异常：") + sanitizeLvUserError(err), 3500, "error");
    }
  }

  async function handleCloneCartToBank(cartItems: MarketplaceCartItem[], bankName: string) {
    try {
      const qs = cartItemsToQuestions(cartItems);
      const bRes = await installCartQuestionsToBank(currentProps.app, bankName, qs);
      if (!bRes.success || !bRes.bankId) {
        currentProps.showMessage(tr("e4.market.saveFailedPrefix", "保存题库失败：") + (bRes.error || tr("e4.market.unknownError", "未知错误")), 3500, "error");
        return;
      }
      await currentProps.oncloneCartToBankPrepared?.(bRes.bankId, bankName, qs);
    } catch (err) {
      currentProps.showMessage(tr("e4.market.saveExceptionPrefix", "保存专属题库异常：") + sanitizeLvUserError(err), 3500, "error");
    }
  }
</script>

<MarketplaceStudioView
  app={currentProps.app}
  readLocal={currentProps.readLocal}
  writeLocal={currentProps.writeLocal}
  showMessage={currentProps.showMessage}
  t={currentProps.t}
  onback={currentProps.onback}
  onbankCreated={currentProps.onbankCreated}
  onstartCartDrill={handleStartCartDrill}
  oncloneCartToBank={handleCloneCartToBank}
/>
