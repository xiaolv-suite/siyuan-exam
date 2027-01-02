import type { AppHost } from "./appContext";
import type { Question } from "../core/types";
import {
  deckNameForBank,
  questionToFlashCardMarkdown,
  selfRatingToRiffRating,
  pickSameKp,
  cramQueue,
  dailySet,
  dsrDailyReviewQueue,
} from "../core/memory";
import {pushDiagError, withDocLock, sanitizeLvUserError} from "../libs/lv-notice-kit";
import {
  ratingOutcome,
  classifyWriteError,
  type RatingOutcomeView,
  type PendingRatingWrite,
} from "../core/ratingOutcome";
import { FlashcardStudySessionError } from "../core/flashcardSession";
import { sha1like } from "../core/answer";
import { sanitizeRichHtml } from "../libs/sanitize";
import { filterEligibleQuestions } from "../core/dispute";
import { seededPickN } from "../core/random";
import { pickRandom } from "../core/session";
import { PENDING_RATING_KEY } from "../constants";
import { queryCardsReadonly } from "./cardsReadonlyBridge";
import { getBridgeSafely } from "../libs/ecosystem-bridge-kit";
import { loadExamTools } from "../libs/chunk-loader";
import { getExamBridgeCallerProof } from "../core/bridge-caller-proof";
import { buildExamCardStructuredFields, pushExamCardSafely } from "./examCardPush";

export interface CardPushOutcome {
  created: number;
  reused: number;
  unknown: number;
  failed: number;
}

export class CardBridgeService {
  private lastPushOutcome: CardPushOutcome = { created: 0, reused: 0, unknown: 0, failed: 0 };
  private deckNameCache = new Map<string, { id: string; ts: number }>();
  private dueCardsCache = new Map<string, { due: Set<string>; ts: number }>();
  private ensuringCardDocPromises = new Map<string, Promise<string>>();
  private static readonly MAX_RENDER_CACHE = 1000;
  private renderCache = new Map<string, string>();
  private readonly cardBlockQidMap = new Map<string, string>();
  private readonly qidCardBlockMap = new Map<string, string>();
  /** 题库块 ID→qid 反向索引（按 questionBlockMap 大小惰性重建，避免每张卡 O(N) 扫描） */
  private readonly questionBlockQidMap = new Map<string, string>();
  private questionBlockIndexSize = -1;
  /** SQL 未命中的块 ID 负缓存，避免无关闪卡反复打内核 */
  private readonly negativeQidBlockCache = new Map<string, number>();
  private static readonly NEGATIVE_QID_TTL_MS = 30_000;

  constructor(private app: AppHost) {}

  getLastPushOutcome(): CardPushOutcome {
    return { ...this.lastPushOutcome };
  }

  private finishCardPush(created: number, reused: number, unknown: number, total: number): number {
    this.lastPushOutcome = {
      created,
      reused,
      unknown,
      failed: Math.max(0, total - created - reused - unknown),
    };
    return reused + created;
  }

  registerCardBlockMapping(qid: string, cardBlockId: string): void {
    if (!qid || !cardBlockId) return;
    this.cardBlockQidMap.set(cardBlockId, qid);
    this.qidCardBlockMap.set(qid, cardBlockId);
    this.negativeQidBlockCache.delete(cardBlockId);
  }

  invalidateQuestionBlockReverseIndex(): void {
    this.questionBlockIndexSize = -1;
    this.questionBlockQidMap.clear();
  }

  private ensureQuestionBlockReverseIndex(): void {
    const size = this.app.questionBlockMap?.size ?? 0;
    if (this.questionBlockIndexSize === size) return;
    this.questionBlockQidMap.clear();
    if (this.app.questionBlockMap) {
      for (const [qid, qBlockId] of this.app.questionBlockMap.entries()) {
        if (qid && qBlockId) this.questionBlockQidMap.set(qBlockId, qid);
      }
    }
    this.questionBlockIndexSize = size;
  }

  private markNegativeQidBlock(blockId: string): void {
    const now = Date.now();
    if (this.negativeQidBlockCache.size >= 2000) {
      const oldest = this.negativeQidBlockCache.keys().next().value;
      if (oldest !== undefined) this.negativeQidBlockCache.delete(oldest);
    }
    this.negativeQidBlockCache.set(blockId, now);
  }

  async resolveQidForCardBlock(blockId: string): Promise<string | null> {
    const cleanId = String(blockId ?? "").trim();
    if (!cleanId) return null;
    const direct = this.cardBlockQidMap.get(cleanId);
    if (direct) {
      this.negativeQidBlockCache.delete(cleanId);
      return direct;
    }

    // 反向索引查题库自身块 ID（O(1) 内存查找，不扫描 SQL）
    this.ensureQuestionBlockReverseIndex();
    const reversedQid = this.questionBlockQidMap.get(cleanId);
    if (reversedQid) {
      this.registerCardBlockMapping(reversedQid, cleanId);
      return reversedQid;
    }

    const negativeTs = this.negativeQidBlockCache.get(cleanId);
    if (negativeTs !== undefined && Date.now() - negativeTs < CardBridgeService.NEGATIVE_QID_TTL_MS) {
      return null;
    }

    // 单块轻量属性查询（仅查 1 行，替代全库 listQuestions）
    if (this.app.kernelOnline && typeof this.app.bridge.sql === "function") {
      try {
        const escaped = cleanId.replace(/'/g, "''");
        const rows = await this.app.bridge.sql<{ ial?: string }>(
          `SELECT ial FROM blocks WHERE id='${escaped}' LIMIT 1`,
        );
        const ial = String(rows?.[0]?.ial ?? "");
        const m = ial.match(/custom-exam-(?:card-q)?id="([^"]+)"/);
        if (m?.[1]) {
          this.registerCardBlockMapping(m[1], cleanId);
          return m[1];
        }
        this.markNegativeQidBlock(cleanId);
      } catch {
        /* 忽略 SQL 探测异常（不写负缓存，允许恢复后重试） */
      }
    }
    return null;
  }

  private async findExistingCardBlockId(qid: string, notebookId?: string): Promise<string | null> {
    const cached = this.qidCardBlockMap.get(qid);
    if (cached) return cached;
    if (this.app.kernelOnline && typeof this.app.bridge.sql === "function") {
      const safeQid = qid.replace(/'/g, "''").replace(/\\/g, "\\\\");
      const safeBox = notebookId?.trim() ? notebookId.trim().replace(/'/g, "''") : "";
      const boxClause = safeBox ? `box = '${safeBox}' AND ` : "";
      const rows = await this.app.bridge.sql<{ id?: string }>(
        `SELECT id FROM blocks WHERE ${boxClause}(ial LIKE '%custom-exam-card-qid="${safeQid}"%' OR ial LIKE '%custom-exam-qid="${safeQid}"%') LIMIT 1`,
      );
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
        throw new Error("闪卡写前 SQL 查重返回非法非数组响应，已中止建卡");
      }
      const id = String(rows[0]?.id ?? "").trim();
      if (id) {
        this.registerCardBlockMapping(qid, id);
        return id;
      }
    }
    return null;
  }

  private async ensureCardDoc(notebookId: string, hpath: string, initMd: string): Promise<string> {
    const cacheKey = `${notebookId}\0${hpath}`;
    const inflight = this.ensuringCardDocPromises.get(cacheKey);
    if (inflight) return inflight;
    const task = withDocLock(`card-doc:${cacheKey}`, async () => {
      const rows = await this.app.bridge.sql<{ id: string }>(
        `SELECT id FROM blocks WHERE box = '${notebookId.replace(/'/g, "''")}' AND hpath = '${hpath.replace(/'/g, "''")}' AND type = 'd' LIMIT 1`,
      );
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
        throw new Error("闪卡册写前 SQL 查重返回非法非数组响应，已中止建档");
      }
      if (rows[0]?.id) return String(rows[0].id);
      return await this.app.bridge.createDocWithMd(notebookId, hpath, initMd);
    });
    this.ensuringCardDocPromises.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.ensuringCardDocPromises.get(cacheKey) === task) {
        this.ensuringCardDocPromises.delete(cacheKey);
      }
    }
  }

  async ensureDeck(bankName: string): Promise<string> {
    const full = deckNameForBank(bankName);
    const cached = this.deckNameCache.get(full);
    if (cached && Date.now() - cached.ts < 60_000) return cached.id;
    const decks = await this.app.bridge.getRiffDecks();
    const found = decks.find((d) => d.name === full);
    if (found) {
      this.deckNameCache.set(full, { id: found.id, ts: Date.now() });
      return found.id;
    }
    const createdId = await this.app.bridge.createRiffDeck(full);
    this.deckNameCache.set(full, { id: createdId, ts: Date.now() });
    return createdId;
  }

  /** 3.9 加密本准入：目标题库在加密本内时直接给出可读拒绝，避免内核 313 系统错误。 */
  private async assertBankWritable(bankId: string): Promise<void> {
    if (typeof this.app.assertBankWritable !== "function") return;
    await this.app.assertBankWritable(bankId);
  }

  async convertToCards(
    bankId: string,
    bankName: string,
    questions: (Question & { blockId?: string })[],
  ): Promise<number> {
    if (!questions.length) return 0;
    await this.assertBankWritable(bankId);
    const deckName = deckNameForBank(bankName);

    // 1. 幂等过滤：按 qid 检查是否已推过闪卡（先查内存缓存与限定 box 的单行 SQL，失败 fail-closed）
    const targetBoxId = bankId && typeof this.app.qualifyBankHPath === "function"
      ? this.app.qualifyBankHPath(bankId, "/").notebookId
      : bankId;
    let pendingQuestions: (Question & { blockId?: string })[] = [];
    let reusedCount = 0;
    const unknownQids = new Set<string>();
    this.lastPushOutcome = { created: 0, reused: 0, unknown: 0, failed: 0 };
    for (const q of questions) {
      const existingId = await this.findExistingCardBlockId(q.id, targetBoxId);
      if (existingId) {
        reusedCount++;
        continue;
      }
      pendingQuestions.push(q);
    }
    if (pendingQuestions.length === 0) {
      return this.finishCardPush(0, reusedCount, 0, questions.length);
    }

    // 2. 优先走小驴闪卡官方网关 window.xiaolvCards.createCard（幂等键 + 原生 V2 兼容）
    const cardsBridge = getBridgeSafely("cards");
    if (cardsBridge && typeof (cardsBridge as { createCard?: unknown }).createCard === "function") {
      let gatewayCount = 0;
      for (const q of pendingQuestions) {
        const optsText = q.options?.length
          ? "\n" + q.options.map((o, idx) => `${String.fromCharCode(65 + idx)}. ${o}`).join("\n")
          : "";
        const backText = [q.answer, q.analysis].filter(Boolean).join("\n\n");
        // 判断/单选/多选/填空携带结构化题型字段，避免闪卡只拿到 front/back 后退化成普通问答。
        const structured = buildExamCardStructuredFields(q);
        // M-07：考试题块外层超级块内嵌「解析」子块，零拷贝会让闪卡 direct 题面在翻面前整块渲染泄题。
        // 有解析时禁用零拷贝，改由闪卡创建独立原子卡（front/back 由参数构造，仍保留 qid 映射）。
        const canZeroCopy = !String(q.analysis ?? "").trim();
        const res = await pushExamCardSafely({
          requestId: `exam-wrong:${q.id}`,
          ...(canZeroCopy && q.blockId ? { sourceBlockId: q.blockId } : {}),
          qid: q.id,
          deckName,
          front: `${q.stem}${optsText}`.trim(),
          back: backText || "参考解析见题库",
          tags: q.kp ? [q.kp] : [bankName],
          sourceDocId: q.rootId,
          callerProof: getExamBridgeCallerProof(),
          structured,
        });
        // write-unknown 带 createdBlockID：卡可能已建，按已建计入并登记映射，绝不回退再建一份
        const createdBlockID = res.createdBlockID || (res.ok && canZeroCopy ? q.blockId : "");
        if (res.ok || (res.state === "unknown" && createdBlockID)) {
          if (q.rootId) {
            // 只读桥能力协商：有 queryCards 时旁路核验来源文档卡片状态（不阻塞写入、失败静默）
            void queryCardsReadonly({ docID: q.rootId, pageSize: 20 });
          }
          gatewayCount++;
          if (createdBlockID) {
            this.registerCardBlockMapping(q.id, createdBlockID);
            if (this.app.kernelOnline && typeof this.app.bridge.setExamAttrs === "function") {
              await this.app.bridge.setExamAttrs(createdBlockID, { "exam-card-qid": q.id, "exam-qid": q.id }).catch(() => undefined);
            }
          }
        } else if (res.state === "unknown") {
          // 结果未知且没有块 ID：不能当作失败去 Riff 再建一份，否则同题两张卡
          unknownQids.add(q.id);
        }
      }
      if (unknownQids.size > 0) {
        pendingQuestions = pendingQuestions.filter((q) => !unknownQids.has(q.id));
      }
      if (gatewayCount > 0 || pendingQuestions.length === 0) {
        return this.finishCardPush(gatewayCount, reusedCount, unknownQids.size, questions.length);
      }
    }

    // 3. 兜底：无小驴闪卡运行时走经典 Riff 卡包写入（同样绑定 custom-exam-card-qid 幂等）
    const deckId = await this.ensureDeck(bankName);

    if (this.app.kernelOnline && bankId) {
      const { notebookId, hpath } = this.app.qualifyBankHPath(bankId, "/学习闪卡");
      const cacheKey = `${notebookId}\0${hpath}`;
      const existingFlight = this.ensuringCardDocPromises.get(cacheKey);
      let docId = existingFlight ? await existingFlight.catch(() => "") : "";
      if (!docId) {
        let sqlOk = false;
        const flight = withDocLock(`card-doc:${cacheKey}`, async () => {
          // 写前 SQL 查重严格 fail-closed（抛出异常或非数组响应不走新建或回退分支）
          const rows = await this.app.bridge.sql<{ id: string }>(
            `SELECT id FROM blocks WHERE box = '${notebookId.replace(/'/g, "''")}' AND hpath = '${hpath.replace(/'/g, "''")}' AND type = 'd' LIMIT 1`,
          );
          if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
            throw new Error("闪卡册写前 SQL 查重返回非法非数组响应，已中止建档");
          }
          sqlOk = true;
          if (rows[0]?.id) return String(rows[0].id);
          return await this.app.bridge.createDocWithMd(
            notebookId,
            hpath,
            "# 学习闪卡册\n\n> 本卡册由小驴考试自动生成（卡片与题目）。正面思考，背面核对，已送入 FSRS 间隔重复卡包。\n",
          );
        });
        this.ensuringCardDocPromises.set(cacheKey, flight);
        try {
          docId = await flight;
        } catch (e) {
          if (!sqlOk) throw e;
          pushDiagError({ source: "小驴考试", message: `创建闪卡册文档失败，回退原块转卡：${e instanceof Error ? e.message : sanitizeLvUserError(e)}` });
        } finally {
          if (this.ensuringCardDocPromises.get(cacheKey) === flight) {
            this.ensuringCardDocPromises.delete(cacheKey);
          }
        }
      }

      if (docId) {
        const markdown = pendingQuestions.map((q) => questionToFlashCardMarkdown(q)).join("\n\n");
        try {
          const newBlockIds = await this.app.bridge.appendBlock(docId, markdown);
          if (newBlockIds.length) {
            await this.app.bridge.addRiffCards(deckId, newBlockIds);
            await Promise.all(
              newBlockIds.map(async (blkId, idx) => {
                const q = pendingQuestions[idx];
                if (q && blkId) {
                  this.registerCardBlockMapping(q.id, blkId);
                  if (typeof this.app.bridge.setExamAttrs === "function") {
                    await this.app.bridge.setExamAttrs(blkId, { "exam-card-qid": q.id }).catch(() => undefined);
                  }
                }
              }),
            );
            return this.finishCardPush(pendingQuestions.length, reusedCount, unknownQids.size, questions.length);
          }
        } catch (e) {
          pushDiagError({ source: "小驴考试", message: `追加闪卡块失败，回退原块转卡：${e instanceof Error ? e.message : sanitizeLvUserError(e)}` });
        }
      }
    }

    const blockIds = pendingQuestions.map((q) => q.blockId).filter((s): s is string => !!s);
    if (!blockIds.length) return this.finishCardPush(0, reusedCount, unknownQids.size, questions.length);
    await this.app.bridge.addRiffCards(deckId, blockIds);
    await Promise.all(
      pendingQuestions.map(async (q) => {
        if (q.blockId) {
          this.registerCardBlockMapping(q.id, q.blockId);
          if (this.app.kernelOnline && typeof this.app.bridge.setExamAttrs === "function") {
            await this.app.bridge.setExamAttrs(q.blockId, { "exam-card-qid": q.id }).catch(() => undefined);
          }
        }
      }),
    );
    return this.finishCardPush(blockIds.length, reusedCount, unknownQids.size, questions.length);
  }

  async createFlashCards(
    bankId: string,
    bankName: string,
    cards: { type: string; front: string; back: string; source: string }[],
  ): Promise<{ blockIds: string[] }> {
    if (!this.app.kernelOnline) throw new Error("离线：建卡需要内核可写");
    if (!cards.length) throw new Error("无候选卡");
    await this.assertBankWritable(bankId);
    const deckId = await this.ensureDeck(bankName);
    const { notebookId, hpath } = this.app.qualifyBankHPath(bankId, "/AI 闪卡");
    const docId = await this.ensureCardDoc(
      notebookId,
      hpath,
      "# AI 闪卡\n\n> 由错题解析生成的最小卡候选（116-03）。删除本文档不影响题目与作答流水。\n",
    );
    if (!docId) throw new Error("无法创建「AI 闪卡」文档");
    const markdown = cards.map((c) => `- 【AI·${c.type}】${c.front}\n  - ${c.back}（来源：${c.source}）`).join("\n");
    const blockIds = await this.app.bridge.appendBlock(docId, markdown);
    if (!blockIds.length) throw new Error("卡块写入失败（内核未返回块 id）");
    await this.app.bridge.addRiffCards(deckId, blockIds);
    return { blockIds };
  }

  async dueQuestions(bankName: string, questions: (Question & { blockId?: string })[]): Promise<Question[]> {
    if (!this.app.kernelOnline) return [];
    try {
      const name = deckNameForBank(bankName);
      const now = Date.now();
      const cachedDue = this.dueCardsCache.get(name);
      if (cachedDue && now - cachedDue.ts < 15_000) {
        return questions.filter((q) => q.blockId != null && cachedDue.due.has(q.blockId));
      }
      // 只读路径不得创建卡组：卡组在「转闪卡/建卡」时才创建。此前在这里 ensureDeck
      // 会在 SiYuan 3.9 上调用 v2 saveEntity 并因空响应把内核误判为离线，连带搜索静默失效。
      const cachedDeck = this.deckNameCache.get(name);
      let deckId = cachedDeck && now - cachedDeck.ts < 60_000 ? cachedDeck.id : "";
      if (!deckId) {
        const decks = await this.app.bridge.getRiffDecks();
        const found = decks.find((d) => d.name === name);
        deckId = found?.id ?? "";
        if (deckId) this.deckNameCache.set(name, { id: deckId, ts: now });
      }
      if (!deckId) return [];
      const cards = await this.app.bridge.getDueCards(deckId);
      const due = new Set(cards.map((c) => String((c as { blockID?: string }).blockID ?? "")).filter(Boolean));
      this.dueCardsCache.set(name, { due, ts: now });
      if (!due.size) return [];
      return questions.filter((q) => q.blockId != null && due.has(q.blockId));
    } catch {
      return [];
    }
  }

  async reciteAnswer(
    bankName: string,
    q: Question & { blockId?: string },
    selfRating: 1 | 2 | 3 | 4,
    sessionId: string,
    timeMs = 0,
  ): Promise<RatingOutcomeView> {
    this.app.recordAttempt({
      qid: q.id,
      kind: "recite",
      mode: "recite",
      verdict: "not_attempted",
      myAnswer: null,
      selfRating,
      sessionId,
      queue: "normal",
      timeMs,
    });

    const rating = selfRatingToRiffRating(selfRating);
    let writeResult: "ok" | "timeout" | "network" | "fatal" | null = null;
    let hasCard = false;
    let cardId = "";
    let deckId = "";
    /** 卡片映射反查失败：无法确认该题是否已转卡。
     *  此时不能回落成「未转卡」终态静默跳过，必须按可重试失败如实上报。 */
    let cardLookupUncertain = false;
    /** 3.9 学习会话失败：保留中文可读提示（不直出内核英文原文）。 */
    let sessionFailureNote = "";
    if (q.blockId && this.app.kernelOnline && rating != null) {
      try {
        deckId = await this.ensureDeck(bankName);
        const ids = await this.app.bridge.getCardIDsByBlockIDs([q.blockId], deckId);
        cardId = ids.get(q.blockId) ?? "";
        if (cardId) {
          hasCard = true;
          await this.app.bridge.reviewRiffCard(cardId, deckId, rating);
          writeResult = "ok";
        }
      } catch (e) {
        if (hasCard) {
          // 评级写回请求已发出：保留超时/网络的“结果不明”语义（先核对再重放）。
          writeResult = classifyWriteError(e);
          if (e instanceof FlashcardStudySessionError) {
            // 会话被拒是明确失败（内核没有写入调度），按可重试处理并可展示中文原因。
            writeResult = "fatal";
            sessionFailureNote = e.message;
          }
        } else {
          // 评级尚未发出，失败发生在卡组/映射核对阶段：明确可重试失败。
          cardLookupUncertain = true;
          writeResult = "fatal";
        }
        console.warn(
          `[LvExam] 背诵自评${cardLookupUncertain ? "未能核对卡片映射" : "写回评级失败"}，本次不当作「未转卡」静默跳过：${e instanceof Error ? e.message : sanitizeLvUserError(e)}`,
        );
        if (cardId || deckId) {
          await this.rememberPendingRating({
            qid: q.id,
            blockId: q.blockId,
            deckId,
            cardId,
            rating,
            sessionId,
            requestedAt: this.app.deps.now?.() ?? Date.now(),
          }).catch(() => undefined);
        }
      }
    }

    const outcome = ratingOutcome({
      hasCard: hasCard || cardLookupUncertain,
      kernelOnline: this.app.kernelOnline,
      ratingValid: rating != null,
      writeResult,
    });
    return sessionFailureNote ? { ...outcome, note: sessionFailureNote } : outcome;
  }

  private async rememberPendingRating(p: PendingRatingWrite): Promise<void> {
    const list = (await this.app.loadAux<PendingRatingWrite[]>(PENDING_RATING_KEY)) ?? [];
    const rest = list.filter((x) => !(x.sessionId === p.sessionId && x.qid === p.qid));
    rest.push(p);
    await this.app.saveAux(PENDING_RATING_KEY, rest);
  }

  async listPendingRatings(): Promise<PendingRatingWrite[]> {
    return (await this.app.loadAux<PendingRatingWrite[]>(PENDING_RATING_KEY)) ?? [];
  }

  async clearPendingRating(sessionId: string, qid: string): Promise<void> {
    const list = (await this.app.loadAux<PendingRatingWrite[]>(PENDING_RATING_KEY)) ?? [];
    await this.app.saveAux(PENDING_RATING_KEY, list.filter((x) => !(x.sessionId === sessionId && x.qid === qid)));
  }

  async queryQuestions(bankId: string, stmt: string): Promise<(Question & { blockId: string })[]> {
    const rows = await this.app.bridge.sql<Record<string, string>>(stmt);
    const ids = new Set(rows.map((r) => String(r.id ?? r.block_id ?? r.blockId ?? "")).filter(Boolean));
    if (!ids.size) return [];
    const all = await this.app.listQuestions(bankId);
    return all.filter((q) => ids.has(q.blockId));
  }

  peekRenderedStem(q: Question): string {
    if (!q?.stem) return "";
    const key = `${q.id}#${sha1like(q.stem)}`;
    return this.renderCache.get(key) ?? "";
  }

  async renderStem(q: Question): Promise<string> {
    const key = `${q.id}#${sha1like(q.stem)}`;
    if (this.renderCache.has(key)) {
      const cached = this.renderCache.get(key)!;
      this.renderCache.delete(key);
      this.renderCache.set(key, cached);
      return cached;
    }
    if (!this.app.kernelOnline) return "";
    try {
      const { renderMathDiagramsInText } = await loadExamTools();
      const stemWithDiagrams = renderMathDiagramsInText(q.stem);
      const raw = await this.app.bridge.renderMarkdown(stemWithDiagrams);
      const html = sanitizeRichHtml(raw);
      if (this.renderCache.size >= CardBridgeService.MAX_RENDER_CACHE) {
        const oldest = this.renderCache.keys().next().value;
        if (oldest !== undefined) this.renderCache.delete(oldest);
      }
      this.renderCache.set(key, html);
      return html;
    } catch {
      return "";
    }
  }

  invalidateRenderCache(qid?: string): void {
    if (!qid) {
      this.renderCache.clear();
      return;
    }
    const prefix = `${qid}#`;
    for (const k of Array.from(this.renderCache.keys())) {
      if (k.startsWith(prefix)) {
        this.renderCache.delete(k);
      }
    }
  }

  recitePool(questions: Question[]): Question[] {
    const eligible = filterEligibleQuestions(questions);
    const graduated = new Set([...this.app.derived().reciteStreak.entries()].filter(([, s]) => s >= 4).map(([qid]) => qid));
    const wrongs = this.wrongDrill(eligible).filter((q) => !graduated.has(q.id));
    const wrongIds = new Set(wrongs.map((q) => q.id));
    const rest = eligible.filter((q) => !graduated.has(q.id) && !wrongIds.has(q.id));
    return wrongs.length ? wrongs : rest;
  }

  quickDrill(questions: Question[], n: number, seed?: string, opts?: { avoid?: Set<string> }): Question[] {
    const eligible = filterEligibleQuestions(questions);
    const avoid = opts?.avoid;
    const pool =
      avoid && avoid.size
        ? eligible.filter((q) => !avoid.has(q.id)).length >= n
          ? eligible.filter((q) => !avoid.has(q.id))
          : eligible
        : eligible;
    return seed ? seededPickN(pool, n, seed) : pickRandom(pool, n);
  }

  sameKpDrill(all: Question[], seed: Question, n: number, excludeIds: Set<string>): Question[] {
    return pickSameKp(all, seed, n, excludeIds);
  }

  cramDrill(questions: Question[], minWrong = 2, limit = 50): Question[] {
    const counts = new Map<string, number>();
    for (const w of this.app.derived().wrongbook.values()) counts.set(w.qid, w.wrongCount);
    return cramQueue(questions, counts, minWrong, limit);
  }

  dailyDrill(questions: Question[], dueFirst: Question[], n: number): Question[] {
    const counts = new Map<string, number>();
    for (const w of this.app.derived().wrongbook.values()) counts.set(w.qid, w.wrongCount);
    return dailySet(questions, dueFirst, counts, n);
  }

  dsrDailyDrill(questions: Question[], n: number, options?: { desiredRetention?: number; rnd?: () => number }): Question[] {
    return dsrDailyReviewQueue(questions, this.app.attempts.all(), n, options);
  }

  favDrill(questions: Question[]): Question[] {
    return questions.filter((q) => q.fav);
  }

  wrongDrill(questions: Question[]): Question[] {
    const active = new Set(this.app.wrongItems().map((w) => w.qid));
    return questions.filter((q) => active.has(q.id));
  }
}
