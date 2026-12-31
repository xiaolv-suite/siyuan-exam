/**
 * @deprecated T-W2-16 Phase 2 ②：超时原语已收口到 sync-kit 托管投影 src/libs/core/lv-http.ts。
 * 本文件仅保留兼容转发，新代码请直接从 ../libs/core/lv-http 引入 fetchWithTimeout /
 * createLinkedTimeoutSignal / isLvFetchTimeoutError。
 */
export {
  DEFAULT_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
  LvFetchTimeoutError,
  isLvFetchTimeoutError,
  isAbortError,
} from "../libs/core/lv-http";
