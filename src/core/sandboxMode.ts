// ============================================================
// 30 秒可逆体验沙盒（T-P1-09 · 考试仓）
// - 纯内存、零持久化：不写插件 storage、不写思源块/标签/库、不改真实题库/作答流水；
// - 10 题体验卷覆盖单选/判断/填空，进入→作答→交卷→一键清空全链路幂等；
// - 清空后状态回到 EMPTY 且无任何题目/答案/会话残留（零残留由 isExamSandboxClean 断言）。
// ============================================================

export const EXAM_SANDBOX_SIZE = 10;
export const EXAM_SANDBOX_TITLE = "30 秒体验沙盒 · 10 题卷";
export const EXAM_SANDBOX_BANK_NAME = "【体验沙盒】10 题快问快答";

export type SandboxQuestionType = "single" | "judge" | "fill";

export interface SandboxQuestion {
  id: string;
  type: SandboxQuestionType;
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  kp: string;
}

export interface ExamSandboxState {
  active: boolean;
  sessionId: string | null;
  bankName: string;
  questions: SandboxQuestion[];
  answers: Record<string, string>;
  currentIndex: number;
  submitted: boolean;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface SandboxScore {
  total: number;
  answered: number;
  correct: number;
  accuracy: number;
  wrongIds: string[];
}

const QUESTION_SEEDS: readonly Omit<SandboxQuestion, "id">[] = [
  {
    type: "single",
    stem: "「主动回忆」比反复阅读更容易记牢，主要因为？",
    options: ["A. 先尝试提取，能暴露记忆薄弱点", "B. 阅读速度更快", "C. 不需要安排复习", "D. 可以一次看完所有内容"],
    answer: "A",
    analysis: "主动回忆要求先尝试从记忆中提取信息，能及时暴露薄弱点，再对照解析修正。",
    kp: "学习方法/主动回忆",
  },
  {
    type: "judge",
    stem: "错题只要看一遍正确答案，就说明已经真正掌握。",
    options: ["对", "错"],
    answer: "错",
    analysis: "看懂答案不等于能独立提取；需要隔一段时间再做一次，检验是否真正掌握。",
    kp: "学习方法/错题复盘",
  },
  {
    type: "single",
    stem: "增长率计算中，分母应当使用哪一个数值？",
    options: ["A. 本期值", "B. 基期值", "C. 两期平均值", "D. 任意一期"],
    answer: "B",
    analysis: "增长率＝(本期值－基期值)÷基期值，分母是基期值。",
    kp: "基础计算/增长率",
  },
  {
    type: "fill",
    stem: "一段路程 100 米，用时 20 秒，平均速度是 ____ 米/秒。",
    answer: "5",
    analysis: "平均速度＝路程÷时间＝100÷20＝5 米/秒。",
    kp: "基础计算/速度",
  },
  {
    type: "single",
    stem: "信息安全中的「最小权限原则」指的是？",
    options: ["A. 所有账号共用管理员权限", "B. 只授予完成当前任务所需的最小权限", "C. 永远不设置密码", "D. 只在内网使用电脑"],
    answer: "B",
    analysis: "最小权限原则要求账号只拥有完成当前工作所必需的权限，降低误操作与泄露风险。",
    kp: "通识/信息安全",
  },
  {
    type: "judge",
    stem: "间隔复习有助于把短期记忆转化为更稳定的长期记忆。",
    options: ["对", "错"],
    answer: "对",
    analysis: "间隔一定时间再复习，能通过适度遗忘后的提取强化长期记忆。",
    kp: "学习方法/间隔复习",
  },
  {
    type: "single",
    stem: "一道便于复盘的多选题，通常应当具备什么特征？",
    options: ["A. 选项互相矛盾且没有解析", "B. 题干清晰、考点明确并可对照解析", "C. 只有答案没有题干", "D. 越偏越好"],
    answer: "B",
    analysis: "好题应题干清晰、考点明确，并配有可核对的答案与解析，便于定位错因。",
    kp: "学习方法/题目质量",
  },
  {
    type: "fill",
    stem: "一段路程 100 米，走完用了 20 秒，若想用 25 秒走完同样路程，平均速度应为 ____ 米/秒。",
    answer: "4",
    analysis: "平均速度＝100÷25＝4 米/秒。",
    kp: "基础计算/速度",
  },
  {
    type: "single",
    stem: "做完一组练习后，最有助于发现薄弱点的做法是？",
    options: ["A. 只看分数不复盘", "B. 对照解析定位错因，并安排针对性重练", "C. 立刻把错题全部删除", "D. 只重做已经会的题"],
    answer: "B",
    analysis: "复盘错因并针对薄弱点重练，才能把一次练习转化为真正的能力提升。",
    kp: "学习方法/复盘",
  },
  {
    type: "judge",
    stem: "把错题连对两次后移出错题本，是为了把复习精力留给仍不熟悉的题目。",
    options: ["对", "错"],
    answer: "对",
    analysis: "连续答对说明该题已较稳定，移出错题本可把精力集中在仍需巩固的题目上。",
    kp: "学习方法/记忆调度",
  },
];

function buildQuestions(): SandboxQuestion[] {
  return QUESTION_SEEDS.map((seed, index) => ({
    ...seed,
    id: `sandbox-q-${String(index + 1).padStart(2, "0")}`,
    options: seed.options ? [...seed.options] : undefined,
  }));
}

export function createCleanExamSandboxState(): ExamSandboxState {
  return {
    active: false,
    sessionId: null,
    bankName: EXAM_SANDBOX_BANK_NAME,
    questions: [],
    answers: {},
    currentIndex: 0,
    submitted: false,
    startedAt: null,
    finishedAt: null,
  };
}

/** 进入沙盒：幂等——已处于沙盒中直接返回原状态，不重复创建、不覆盖进度。 */
export function enterExamSandbox(state: ExamSandboxState | null | undefined, now: number = Date.now()): ExamSandboxState {
  if (state?.active && state.questions.length === EXAM_SANDBOX_SIZE) return state;
  return {
    active: true,
    sessionId: `sandbox-${now.toString(36)}`,
    bankName: EXAM_SANDBOX_BANK_NAME,
    questions: buildQuestions(),
    answers: {},
    currentIndex: 0,
    submitted: false,
    startedAt: now,
    finishedAt: null,
  };
}

/** 重新开始（不落盘）：清空当前答案与交卷状态，仍留在沙盒内。 */
export function restartExamSandbox(now: number = Date.now()): ExamSandboxState {
  return enterExamSandbox(null, now);
}

export function answerExamSandbox(state: ExamSandboxState, qid: string, answer: string): ExamSandboxState {
  if (!state.active || state.submitted) return state;
  if (!state.questions.some((q) => q.id === qid)) return state;
  return { ...state, answers: { ...state.answers, [qid]: String(answer ?? "") } };
}

export function moveExamSandbox(state: ExamSandboxState, delta: number): ExamSandboxState {
  if (!state.active || !state.questions.length) return state;
  const next = Math.min(state.questions.length - 1, Math.max(0, state.currentIndex + delta));
  return next === state.currentIndex ? state : { ...state, currentIndex: next };
}

function normalizeAnswer(raw: string | undefined, type: SandboxQuestionType): string {
  const value = String(raw ?? "").trim();
  if (type === "fill") return value.replace(/\s+/g, "").toLowerCase();
  return value.toUpperCase();
}

export function scoreExamSandbox(state: ExamSandboxState): SandboxScore {
  const total = state.questions.length;
  let answered = 0;
  let correct = 0;
  const wrongIds: string[] = [];
  for (const q of state.questions) {
    const raw = state.answers[q.id];
    if (raw !== undefined && String(raw).trim() !== "") answered += 1;
    const ok = raw !== undefined && normalizeAnswer(raw, q.type) === normalizeAnswer(q.answer, q.type);
    if (ok) correct += 1;
    else wrongIds.push(q.id);
  }
  return {
    total,
    answered,
    correct,
    accuracy: total ? Math.round((correct / total) * 100) : 0,
    wrongIds,
  };
}

/** 交卷：幂等——已交卷再次调用返回原状态。 */
export function submitExamSandbox(state: ExamSandboxState, now: number = Date.now()): ExamSandboxState {
  if (!state.active || state.submitted) return state;
  return { ...state, submitted: true, finishedAt: now };
}

/** 一键彻底清空：返回全新的未激活空状态（无题目、无答案、无会话），重复调用结果一致。 */
export function clearExamSandbox(): ExamSandboxState {
  return createCleanExamSandboxState();
}

export function isExamSandboxClean(state: ExamSandboxState | null | undefined): boolean {
  if (!state) return true;
  return (
    state.active === false &&
    state.sessionId === null &&
    state.questions.length === 0 &&
    Object.keys(state.answers).length === 0 &&
    state.currentIndex === 0 &&
    state.submitted === false &&
    state.startedAt === null &&
    state.finishedAt === null
  );
}
