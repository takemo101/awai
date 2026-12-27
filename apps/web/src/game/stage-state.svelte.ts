/** 進行（runtime の Session）の状態と出来事を、画面の状態（字幕・浮かぶコメント・声の案内）にする。 */
import type { Session, SessionEvent, SessionView } from "@sound-adv/runtime";
import { isPublicVoice, presentation, type TextMode } from "./text";

export interface FloatingComment {
  id: number;
  text: string;
  hot: boolean;
  style: string;
}

export interface StageDeps {
  note(entry: string): void;
  mode(): TextMode;
  reducedMotion: boolean;
  showScene(scene: number, tone: SessionView["tone"]): void;
  showSkip(): void;
  showBlocked(): void;
  /** 物語が終わった（または、続けられなくなった） */
  finished(view: SessionView): void;
}

/** 台詞が終わってから、字幕を消し始めるまで（次の台詞が続けば、消さない） */
const CAPTION_LINGER_MS = 350;
/** 視差効果を減らす設定では、コメントは動かさずに、この時間だけ出す */
const STILL_COMMENT_MS = 5000;

export function createStage(deps: StageDeps) {
  let view = $state.raw<SessionView | null>(null);
  let caption = $state.raw({ text: "", inner: false, on: false });
  let comments = $state.raw<readonly FloatingComment[]>([]);
  let hint = $state("");
  /** 選ぶところで飛ばそうとした回数（言葉を揺らすきっかけ。動きを減らす設定では増やさない） */
  let shakes = $state(0);
  let listeningHint = "";
  let scene: number | null = null;
  let tone: SessionView["tone"] = null;
  let commentCount = 0;
  let captionTimer: ReturnType<typeof setTimeout> | undefined;

  const showCaption = (text: string, inner: boolean) => {
    clearTimeout(captionTimer);
    caption = { text, inner, on: true };
  };
  const dropCaption = () => {
    clearTimeout(captionTimer);
    caption = { ...caption, on: false };
  };
  const hideCaption = () => {
    clearTimeout(captionTimer);
    captionTimer = setTimeout(dropCaption, CAPTION_LINGER_MS);
  };

  const removeComment = (id: number) => {
    comments = comments.filter((c) => c.id !== id);
  };
  const addComment = (text: string) => {
    const id = commentCount++;
    const style = deps.reducedMotion
      ? "animation: none; opacity: 0.85"
      : `animation-duration: ${6.5 + Math.random() * 1.5}s`;
    comments = [...comments, { id, text, hot: id % 5 === 2, style }];
    if (deps.reducedMotion) setTimeout(() => removeComment(id), STILL_COMMENT_MS);
  };

  const onEvent = (e: SessionEvent) => {
    if (e.type === "line") {
      const as = presentation(e.role, deps.mode());
      if (as === "comment") addComment(e.text);
      else if (as !== null) showCaption(e.text, as === "inner");
    } else if (e.type === "lineEnd") {
      if (!isPublicVoice(e.role)) hideCaption();
    } else if (e.type === "sceneSkipped") {
      deps.showSkip();
    } else if (e.type === "skipBlocked") {
      deps.showBlocked();
      if (!deps.reducedMotion) shakes++;
    } else {
      deps.note(e.text);
    }
  };

  /** 答えを待つあいだの案内。読み直しの間は、直前の案内を残す。 */
  const hintFor = (next: SessionView): string => {
    if (next.choices === null) return "";
    if (next.voiceError !== null) return `声の認識でエラー：${next.voiceError}。言葉を押すか、キーで選べます`;
    if (next.confirming !== null) return `「${next.choices[next.confirming]}」で決めるなら、もう一度、選んでください`;
    if (next.heard !== null) return `聞き取り：「${next.heard}」`;
    return next.listening ? listeningHint : hint;
  };

  const onView = (next: SessionView) => {
    const previous = view?.phase;
    view = next;
    // 浮かんでいるコメントは消さない：切り替わりの間も、自分の動きでぼけて消える
    if (next.scene !== null && (next.scene !== scene || next.tone !== tone)) {
      scene = next.scene;
      tone = next.tone;
      deps.showScene(scene, tone);
      dropCaption();
    }
    hint = hintFor(next);
    if (next.phase !== previous && (next.phase === "ended" || next.phase === "failed")) {
      dropCaption();
      deps.finished(next);
    }
  };

  return {
    get view() {
      return view;
    },
    get caption() {
      return caption;
    },
    get comments() {
      return comments;
    },
    get hint() {
      return hint;
    },
    get shakes() {
      return shakes;
    },
    removeComment,
    /** 進行につなぐ。voiceHint は、答えを待つあいだの案内。 */
    connect(session: Session, voiceHint: string): void {
      listeningHint = voiceHint;
      session.on(onEvent);
      session.subscribe(onView);
      onView(session.view());
    },
  };
}
