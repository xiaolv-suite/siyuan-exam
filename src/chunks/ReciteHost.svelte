<script lang="ts">
  import ReciteStudioView from "@/ui/practice/ReciteStudioView.svelte";
  import type { Question } from "@/core/types";
  import type { SpeechEvalResult } from "@/core/speechEval";

  export interface ReciteHostProps {
    reciteQueue: Question[];
    reciteCursor: number;
    reciteRevealed: boolean;
    reciteDone: boolean;
    reciteRatings: number[];
    reciteAutoTts: boolean;
    ttsSlowRate: boolean;
    studyFontSize: string;
    speechEvalEnabled?: boolean;
    speechRecording?: boolean;
    speechEvalResult?: SpeechEvalResult | null;
    reciteMaterial: string;
    stemHtml: string;
    reciteHint: number;
    reciteSaving: boolean;
    reciteOutcome: any;
    reciteError: string;
    t: (k: string, fb?: string) => string;
    renderInlineText: (s: string) => string;
    ttsSupported: () => boolean;
    onexit: () => void;
    oncycleStudyFontSize: () => void;
    onstartSpeech?: (target: string, lang: string) => void;
    onjumpSource: (e?: MouseEvent | KeyboardEvent) => void;
    onttsSpeak: (text: string, opt?: any) => void;
    onretryForgot: () => void;
    onforgotToCard: () => void;
    onforgotToActions: () => void;
    onopenReport: () => void;
    onstartNextRecite: () => void;
    onreveal: () => void;
    onrateSelf: (r: 1 | 2 | 3 | 4) => void;
    ondismissSpeechEval?: () => void;
    ontoggleAutoTts: () => void;
    ontoggleTtsSlow: () => void;
    ontoggleHint: () => void;
  }

  let { initialProps }: { initialProps: ReciteHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<ReciteHostProps>({ ...initialProps });

  export function updateProps(nextProps: ReciteHostProps): void {
    currentProps = { ...nextProps };
  }
</script>

<ReciteStudioView
  reciteQueue={currentProps.reciteQueue}
  reciteCursor={currentProps.reciteCursor}
  reciteRevealed={currentProps.reciteRevealed}
  reciteDone={currentProps.reciteDone}
  reciteRatings={currentProps.reciteRatings}
  reciteAutoTts={currentProps.reciteAutoTts}
  ttsSlowRate={currentProps.ttsSlowRate}
  studyFontSize={currentProps.studyFontSize}
  speechEvalEnabled={currentProps.speechEvalEnabled}
  speechRecording={currentProps.speechRecording}
  speechEvalResult={currentProps.speechEvalResult}
  reciteMaterial={currentProps.reciteMaterial}
  stemHtml={currentProps.stemHtml}
  reciteHint={currentProps.reciteHint}
  reciteSaving={currentProps.reciteSaving}
  reciteOutcome={currentProps.reciteOutcome}
  reciteError={currentProps.reciteError}
  t={currentProps.t}
  renderInlineText={currentProps.renderInlineText}
  ttsSupported={currentProps.ttsSupported}
  onexit={currentProps.onexit}
  oncycleStudyFontSize={currentProps.oncycleStudyFontSize}
  onstartSpeech={currentProps.onstartSpeech}
  onjumpSource={currentProps.onjumpSource}
  onttsSpeak={currentProps.onttsSpeak}
  onretryForgot={currentProps.onretryForgot}
  onforgotToCard={currentProps.onforgotToCard}
  onforgotToActions={currentProps.onforgotToActions}
  onopenReport={currentProps.onopenReport}
  onstartNextRecite={currentProps.onstartNextRecite}
  onreveal={currentProps.onreveal}
  onrateSelf={currentProps.onrateSelf}
  ondismissSpeechEval={currentProps.ondismissSpeechEval}
  ontoggleAutoTts={currentProps.ontoggleAutoTts}
  ontoggleTtsSlow={currentProps.ontoggleTtsSlow}
  ontoggleHint={currentProps.ontoggleHint}
/>
