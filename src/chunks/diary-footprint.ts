import { aggregateTodayDiaryFootprint } from "@/domain/diary-footprint-service";
import { mountCalmGateBridge } from "@/libs/calm-gate-bridge";
void aggregateTodayDiaryFootprint();
mountCalmGateBridge({ source: "siyuan-exam", rootSelectors: [".exam-app", ".exam-root", ".lv-exam", ".b3-dock"] });
const module = { footprint: true };
const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:diary-footprint"] = module;
