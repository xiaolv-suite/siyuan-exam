import { aggregateTodayDiaryFootprint } from "@/domain/diary-footprint-service";
void aggregateTodayDiaryFootprint();
const module = { footprint: true };
const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:diary-footprint"] = module;
