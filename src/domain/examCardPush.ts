/**
 * 考试 → 闪卡结构化推送封装。
 *
 * 共享 kit 的 createCardSafely 只转发 front/back/qid，会把判断/单选/多选的题型信息丢失，
 * 让闪卡把交互题退化成普通问答或挖空卡。这里在不改共享 kit 的前提下，复用 kit 的
 * callBridgeOutcome（协议/授权/超时/并发保护不变），额外透传结构化题型字段。
 */
import {
  callBridgeOutcome,
  type ActionResult,
  type BridgeCallOutcome,
  type BridgeCallerProof,
  type CardsBridgeApi,
} from "../libs/ecosystem-bridge-kit";

export type ExamCardStructuredType = "single" | "multiple" | "judge" | "fill";

export interface ExamCardStructuredFields {
  examType: ExamCardStructuredType;
  options?: string[];
  /** 选择题为规范化字母（如 ABD）；判断题为 对/错；填空题为标准答案文本 */
  answerKeys?: string;
  judgeAnswer?: string;
  analysis?: string;
}

export function buildExamCardStructuredFields(q: {
  type?: string;
  answer?: string;
  options?: string[];
  analysis?: string;
}): ExamCardStructuredFields | null {
  const examType = String(q?.type ?? "").trim().toLowerCase();
  if (!["single", "multiple", "judge", "fill"].includes(examType)) return null;
  const answer = String(q?.answer ?? "").trim();
  const options = Array.isArray(q?.options)
    ? q.options.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
  const fields: ExamCardStructuredFields = {
    examType: examType as ExamCardStructuredType,
  };
  if (examType === "single" || examType === "multiple") {
    fields.options = options;
    fields.answerKeys = answer.toUpperCase().replace(/[^A-J]/g, "") || answer;
  } else if (examType === "judge") {
    fields.judgeAnswer = answer;
    fields.answerKeys = answer;
  } else {
    fields.answerKeys = answer;
  }
  const analysis = String(q?.analysis ?? "").trim();
  if (analysis) fields.analysis = analysis;
  return fields;
}

export interface ExamCardPushOptions {
  requestId?: string;
  sourceBlockId?: string;
  sourceDocId?: string;
  qid?: string;
  deckName?: string;
  front: string;
  back?: string;
  tags?: string[];
  callerProof?: BridgeCallerProof;
  structured?: ExamCardStructuredFields | null;
}

export interface ExamCardPushResult {
  ok: boolean;
  state: BridgeCallOutcome<unknown>["state"];
  createdBlockID?: string;
  createdDocID?: string;
  message?: string;
}

type CardCreateResult = ActionResult<boolean | {
  kind?: string;
  enrolled?: boolean;
  createdBlockID?: string;
  blockID?: string;
  ok?: boolean;
}>;

export async function pushExamCardSafely(options: ExamCardPushOptions): Promise<ExamCardPushResult> {
  if (!options || typeof options.front !== "string" || !options.front.trim()) {
    return { ok: false, state: "rejected", message: "empty-front" };
  }
  const payload: Record<string, unknown> = {
    requestId: options.requestId,
    sourceBlockId: options.sourceBlockId,
    deckName: options.deckName,
    front: options.front,
    back: options.back ?? "",
    tags: options.tags ?? [],
    sourceDocId: options.sourceDocId,
    ...(options.qid ? { qid: options.qid } : {}),
  };
  if (options.structured) {
    payload.examType = options.structured.examType;
    if (options.structured.options) payload.options = options.structured.options;
    if (options.structured.answerKeys) payload.answerKeys = options.structured.answerKeys;
    if (options.structured.judgeAnswer) payload.judgeAnswer = options.structured.judgeAnswer;
    if (options.structured.analysis) payload.analysis = options.structured.analysis;
  }
  const outcome = await callBridgeOutcome<CardsBridgeApi, CardCreateResult>(
    "cards",
    "createCard",
    async (bridge) => {
      if (typeof bridge.createCard !== "function") {
        return { ok: false, code: "createCard-not-supported", message: "createCard-not-supported" };
      }
      return await (bridge.createCard as unknown as (input: Record<string, unknown>) => Promise<CardCreateResult>)(payload);
    },
    { operationId: options.requestId, callerProof: options.callerProof, allowConcurrent: true },
  );
  if (outcome.state !== "applied") {
    return { ok: false, state: outcome.state, message: outcome.message };
  }
  const res = outcome.data;
  const failedData = res?.data && typeof res.data === "object" ? res.data : undefined;
  const details = res?.details && typeof res.details === "object"
    ? res.details as { createdBlockID?: string; docID?: string }
    : undefined;
  const partialId = failedData?.createdBlockID || failedData?.blockID || details?.createdBlockID;
  if (res?.ok !== true || res.data === false) {
    return {
      ok: false,
      state: partialId || details?.docID || res?.code === "write-unknown" ? "unknown" : "rejected",
      createdBlockID: partialId,
      createdDocID: details?.docID,
      message: res?.message,
    };
  }
  const data = typeof res.data === "object" ? res.data : undefined;
  const createdBlockID = data?.createdBlockID || data?.blockID;
  if (!createdBlockID) return { ok: false, state: "unknown", message: "missing-created-card-id" };
  const confirmed = data?.enrolled === true && data.ok !== false && data.kind !== "extract";
  return { ok: confirmed, state: confirmed ? "applied" : "unknown", createdBlockID, message: res.message };
}
