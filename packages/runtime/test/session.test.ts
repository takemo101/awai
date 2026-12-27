import type { CardView, Choice, Cue, Story } from "@sound-adv/story";
import { describe, expect, test } from "vitest";
import { SimulatedClock } from "xstate";
import { type AudioPort, createSession, type SessionEvent, type VoiceEvent, type VoicePort } from "../src";
import { REVEAL_MS } from "../src/timing";

const line = (role: "N" | "C" | "I", text: string): Cue => ({ kind: "line", role, text, dir: "", rate: 1, clip: text });
const choice = (label: string, confirm: string | null = null): Choice => ({
  label,
  clip: `choice-${label}`,
  forms: { vosk: [label], aliases: [] },
  confirm,
});
const card = (id: string, scene: number, choices: Choice[]): CardView => ({
  id,
  title: id,
  scene,
  tone: null,
  music: null,
  ambience: [{ id: `bed-${id}`, db: -10 }],
  enter: [],
  choices,
});

const cards: Record<string, CardView> = {
  a: card("a", 0, []),
  b: card("b", 1, [choice("x"), choice("y")]),
  // x と z は、結末へ直行する（確かめが要る）
  c: card("c", 0, [choice("x", "sure-x"), choice("y"), choice("z", "sure-z")]),
};
const story: Story = {
  start: "a",
  cards: ["a", "b"],
  card: (id) => {
    const c = cards[id];
    if (!c) throw new Error(id);
    return c;
  },
  before: (id) =>
    id === "a" ? [line("N", "one"), line("C", "two"), { kind: "sfx", text: "(息)", sounds: [] }] : [line("I", "q")],
  after: (id, history) =>
    id === "b" ? [line("N", history.has("b=x") ? "chose x" : history.has("b=y") ? "chose y" : "none")] : [],
  next: (id) => (id === "a" ? "b" : null),
  clips: () => [],
  sounds: () => [],
  music: () => [],
  assets: () => ({ clips: [], sounds: [], music: [] }),
};

/** 鳴らした音を記録し、テストが終わらせる（skip は、本物と同じく、待ちを解く）。 */
function fakeAudio() {
  const played: { clip: string; pan: number | undefined }[] = [];
  const calls: string[] = [];
  let pending: (() => void) | null = null;
  const port: AudioPort = {
    play(_role, clip, pan) {
      played.push({ clip, pan });
      const { promise, resolve } = Promise.withResolvers<void>();
      pending = resolve;
      return promise;
    },
    skip() {
      calls.push("skip");
      pending?.();
      pending = null;
    },
    setAmbience: (layers) => calls.push(`ambience:${layers.map((l) => l.id).join("+")}`),
    setMusic: (change) => calls.push("play" in change ? `music:${change.play.id}` : `music-stop:${change.stop}`),
    finishMusic: () => calls.push("music-finish"),
    setListening: (on) => calls.push(`listening:${on}`),
    cue(sounds, signal) {
      if (sounds.length === 0) return Promise.resolve();
      const ids = sounds.map((s) => s.id).join("+");
      calls.push(`cue:${ids}`);
      const { promise, resolve } = Promise.withResolvers<void>();
      pending = resolve;
      signal?.addEventListener("abort", () => calls.push(`cue-stop:${ids}`));
      return promise;
    },
    chime: () => calls.push("chime"),
    tick: (kind) => calls.push(`tick:${kind}`),
  };
  return {
    port,
    played,
    calls,
    finish() {
      pending?.();
      pending = null;
    },
    clips: () => played.map((p) => p.clip),
  };
}

function fakeVoice() {
  let current: ((e: VoiceEvent) => void) | null = null;
  const state = { opened: 0, closed: 0 };
  const port: VoicePort = {
    listen(_choices, on) {
      state.opened++;
      current = on;
      return () => {
        state.closed++;
        current = null;
      };
    },
  };
  return { port, state, say: (e: VoiceEvent) => current?.(e) };
}

/** 解決済みの約束の続きを、順に走らせる（実時間は使わない）。 */
const flush = async () => {
  for (let i = 0; i < 10; i++) await null;
};

function harness(opts: { voice?: boolean; audio?: AudioPort; story?: Story } = {}) {
  const clock = new SimulatedClock();
  const audio = fakeAudio();
  const voice = fakeVoice();
  const session = createSession({
    story: opts.story ?? story,
    audio: opts.audio ?? audio.port,
    voice: opts.voice === false ? null : voice.port,
    clock,
  });
  const events: SessionEvent[] = [];
  session.on((e) => events.push(e));
  const wait = async (ms: number) => {
    await flush();
    clock.increment(ms);
    await flush();
  };
  /** 鳴っている声を終わらせて、次の間も進める */
  const finish = async (gap = 700) => {
    audio.finish();
    await wait(gap);
  };
  const lines = () => events.flatMap((e) => (e.type === "line" ? [e.text] : []));
  /** b の選択肢が読み終わって、声の窓が開くところまで */
  const toListening = async () => {
    session.start("b");
    await wait(REVEAL_MS);
    await wait(3000);
    await finish(); // q
    await finish(); // x
    await finish(); // y
    await wait(450);
  };
  return { clock, audio, voice, session, events, wait, finish, lines, toListening };
}

describe("進行", () => {
  test("場面を見せ、前置きのあと、台詞を順に鳴らす", async () => {
    const h = harness();
    h.session.start();
    await h.wait(REVEAL_MS);
    expect(h.session.view().scene).toBe(0);
    await h.wait(2999);
    expect(h.audio.clips()).toEqual([]);
    await h.wait(1);
    expect(h.audio.clips()).toEqual(["one"]);
    await h.finish();
    expect(h.audio.clips()).toEqual(["one", "two"]);
    expect(h.lines()).toEqual(["one", "two"]);
  });

  test("選択肢を左から右へ読み上げてから聞き、選んだ言葉の台詞へ進んで、終わる", async () => {
    const h = harness();
    await h.toListening();
    expect(h.audio.played.slice(1)).toEqual([
      { clip: "choice-x", pan: -0.85 },
      { clip: "choice-y", pan: 0.85 },
    ]);
    expect(h.session.view()).toMatchObject({ choices: ["x", "y"], listening: true, canRepeat: true });
    expect(h.audio.calls).toContain("chime");

    h.session.choose(5); // ない番号は、無視する
    expect(h.session.view()).toMatchObject({ phase: "playing", picked: null });
    h.session.choose(1);
    h.session.choose(0); // 二重に選べない
    expect(h.session.view()).toMatchObject({ picked: 1, listening: false });
    await h.wait(1100);
    expect(h.audio.clips().at(-1)).toBe("chose y");
    await h.finish();
    await h.wait(1500);
    expect(h.session.view().phase).toBe("ended");
  });

  test("鳴らせない台詞があれば、失敗を理由つきで返す（黙って飛ばさない）", async () => {
    const audio = fakeAudio();
    const h = harness({ audio: { ...audio.port, play: () => Promise.reject(new Error("読み込んでいない音声")) } });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    expect(h.session.view()).toMatchObject({ phase: "failed", error: "読み込んでいない音声" });
  });
});

describe("一時停止と飛ばし", () => {
  const inFirstLine = async () => {
    const h = harness();
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    return h;
  };

  test("止めている間は何も進まず、再開すると同じ台詞を鳴らし直す（字幕は出し直さない）", async () => {
    const h = await inFirstLine();
    h.session.pause();
    expect(h.audio.calls).toContain("skip");
    await h.wait(60000);
    expect(h.audio.clips()).toEqual(["one"]);
    expect(h.session.view()).toMatchObject({ paused: true, canSkip: true });
    h.session.resume();
    await h.wait(0);
    expect(h.audio.clips()).toEqual(["one", "one"]);
    expect(h.lines()).toEqual(["one"]);
  });

  test("止めている間に「飛ばす」と、再開は次の台詞から", async () => {
    const h = await inFirstLine();
    h.session.pause();
    h.session.skip();
    h.session.resume();
    await h.wait(700);
    expect(h.audio.clips()).toEqual(["one", "two"]);
  });

  test("鳴っている間の「飛ばす」は、次の台詞へ進む", async () => {
    const h = await inFirstLine();
    h.session.skip();
    await h.wait(700);
    expect(h.audio.clips()).toEqual(["one", "two"]);
  });

  test("聞き取り中に止めると、声の窓を閉じて選べなくし、再開で開き直す", async () => {
    const h = harness();
    await h.toListening();
    h.session.pause();
    expect(h.voice.state).toEqual({ opened: 1, closed: 1 });
    h.voice.say({ type: "pick", index: 0, text: "x" });
    h.session.choose(0);
    expect(h.session.view()).toMatchObject({ picked: null, listening: false, canRepeat: true });
    h.session.resume();
    await h.wait(0);
    expect(h.voice.state.opened).toBe(2);
    h.voice.say({ type: "pick", index: 0, text: "x" });
    expect(h.session.view().picked).toBe(0);
  });

  test("止めている間の「もう一度」は、再開してから読み直す", async () => {
    const h = harness();
    await h.toListening();
    h.session.pause();
    h.session.repeat();
    expect(h.audio.clips()).toHaveLength(3);
    h.session.resume();
    await h.wait(0);
    expect(h.audio.clips().at(-1)).toBe("choice-x");
  });
});

describe("声の窓", () => {
  test("選択肢でない言葉は選ばずに聞き続け、「もう一度」は読み直し、選択肢の言葉で選ぶ", async () => {
    const h = harness();
    await h.toListening();
    h.voice.say({ type: "heard" });
    h.voice.say({ type: "reject", text: "んー" });
    expect(h.session.view()).toMatchObject({ picked: null, listening: true, heard: "んー" });
    expect(h.audio.calls).toEqual(expect.arrayContaining(["tick:heard", "tick:rejected"]));

    h.voice.say({ type: "again", text: "もう一度" });
    expect(h.session.view().heard).toBe("もう一度");
    expect(h.voice.state.closed).toBe(1); // 読み直しの間は、自分の声を拾わない
    await h.finish();
    await h.finish();
    await h.wait(450);
    expect(h.session.view().heard).toBeNull(); // 聞き直しのときは、案内に戻す
    h.voice.say({ type: "pick", index: 1, text: "y" });
    expect(h.session.view().picked).toBe(1);
  });

  test("認識の失敗は、次の結果で消える（以後の案内を塞がない）", async () => {
    const h = harness();
    await h.toListening();
    h.voice.say({ type: "error", message: "失敗" });
    expect(h.session.view().voiceError).toBe("失敗");
    h.voice.say({ type: "reject", text: "んー" });
    expect(h.session.view().voiceError).toBeNull();
  });

  test("話している途中と認識中は、読み直さない。受け終わって決まらなければ読み直し、決まれば選ぶ", async () => {
    const h = harness();
    await h.toListening();
    h.voice.say({ type: "busy", busy: true });
    await h.wait(30000);
    expect(h.session.view()).toMatchObject({ listening: true, picked: null });
    h.voice.say({ type: "reject", text: "んー" });
    h.voice.say({ type: "busy", busy: false });
    expect(h.session.view()).toMatchObject({ listening: false, reading: 0 });

    const answered = harness();
    await answered.toListening();
    answered.voice.say({ type: "busy", busy: true });
    await answered.wait(30000);
    answered.voice.say({ type: "pick", index: 1, text: "y" });
    expect(answered.session.view()).toMatchObject({ picked: 1 });
  });

  test("周りの音で受けたままになっても、35 秒で読み直す", async () => {
    const h = harness();
    await h.toListening();
    h.voice.say({ type: "busy", busy: true });
    await h.wait(35000);
    expect(h.session.view()).toMatchObject({ listening: false, reading: 0 });
  });

  test("声を受け終わっていれば、読み直しの時間は、いつもどおり", async () => {
    const h = harness();
    await h.toListening();
    h.voice.say({ type: "busy", busy: true });
    h.voice.say({ type: "busy", busy: false });
    await h.wait(15000);
    expect(h.session.view()).toMatchObject({ listening: false, reading: 0 });
  });

  test("答えがなければ、15 秒ごとに読み直すのは 3 回まで", async () => {
    const h = harness();
    await h.toListening();
    for (let round = 0; round < 3; round++) {
      await h.wait(15000);
      await h.finish();
      await h.finish();
      await h.wait(450);
    }
    const before = h.audio.clips().length;
    expect(before).toBe(9); // q ＋ 読み上げ 4 回分
    await h.wait(120000);
    expect(h.audio.clips()).toHaveLength(before);
    expect(h.session.view().listening).toBe(true);
  });

  test("声がなくても、キーで選べる", async () => {
    const h = harness({ voice: false });
    await h.toListening();
    h.session.choose(0);
    await h.wait(1100);
    expect(h.audio.clips().at(-1)).toBe("chose x");
  });
});

describe("結末へ直行する選択の確認", () => {
  const toConfirmable = async () => {
    const h = harness();
    h.session.start("c");
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    for (let i = 0; i < 4; i++) await h.finish(); // q・x・y・z
    await h.wait(450);
    return h;
  };
  /** 確かめの文が鳴り終わって、声の窓が開くところまで */
  const prompted = async (h: Awaited<ReturnType<typeof toConfirmable>>) => {
    await h.finish(450);
    await h.wait(450);
  };
  const picked = (h: Awaited<ReturnType<typeof toConfirmable>>) => h.session.view().picked;

  test("一度では決まらず、確かめを聞いてから同じ言葉で決まる（読み上げ中の二度押しは数えない）", async () => {
    const h = await toConfirmable();
    h.session.choose(0);
    expect(h.session.view()).toMatchObject({ confirming: 0, picked: null, listening: false });
    expect(h.audio.clips().at(-1)).toBe("sure-x");
    h.session.choose(0);
    expect(picked(h)).toBeNull();
    await prompted(h);
    expect(h.session.view()).toMatchObject({ confirming: 0, listening: true });
    h.session.choose(0);
    expect(h.session.view()).toMatchObject({ picked: 0, confirming: null });
  });

  test("声でも同じ。確かめの文を鳴らしている間は、声の窓を閉じる", async () => {
    const h = await toConfirmable();
    h.voice.say({ type: "pick", index: 0, text: "x" });
    expect(h.session.view()).toMatchObject({ confirming: 0, picked: null, listening: false });
    expect(h.voice.state).toEqual({ opened: 1, closed: 1 });
    await prompted(h);
    h.voice.say({ type: "pick", index: 0, text: "x" });
    expect(picked(h)).toBe(0);
  });

  test("確かめの途中で別の言葉を選ぶと、そちらになる（確かめが要るものは、また尋ねる）", async () => {
    const h = await toConfirmable();
    h.session.choose(0);
    await prompted(h);
    h.session.choose(2);
    expect(h.session.view()).toMatchObject({ confirming: 2, picked: null });
    expect(h.audio.clips().at(-1)).toBe("sure-z");
    await prompted(h);
    h.session.choose(1);
    expect(picked(h)).toBe(1);
  });

  test("「もう一度」で確認待ちは取り消され、次の一度では決まらない", async () => {
    const h = await toConfirmable();
    h.session.choose(0);
    await prompted(h);
    h.session.repeat();
    expect(h.session.view().confirming).toBeNull();
    for (let i = 0; i < 3; i++) await h.finish();
    await h.wait(450);
    h.session.choose(0);
    expect(h.session.view()).toMatchObject({ confirming: 0, picked: null });
  });
});

describe("場面の切り替え", () => {
  test("見た目の番号が同じでも、意味が変われば、画面に知らせてから台詞を始める（記憶の出入りが抜けない）", async () => {
    const two = [card("a", 0, []), { ...card("b", 0, []), tone: "memory" as const }];
    const h = harness({
      story: {
        start: "a",
        cards: ["a", "b"],
        sounds: () => [],
        music: () => [],
        assets: () => ({ clips: [], sounds: [], music: [] }),
        card: (id) => two.find((c) => c.id === id) as CardView,
        before: (id) => [line("N", `in ${id}`)],
        after: () => [],
        next: (id) => (id === "a" ? "b" : null),
        clips: () => [],
      },
    });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    expect(h.session.view()).toMatchObject({ scene: 0, tone: null });
    await h.finish();
    await h.wait(1500); // 余韻
    expect(h.session.view()).toMatchObject({ scene: 0, tone: "memory" });
  });
});

describe("曲", () => {
  const track = { id: "M2", db: -7, loop: true, muffle: null, rate: 1, wobble: 0 };
  // a は曲つきで、2 つ目の台詞でぴたりと止まる。b は曲なし
  const scored: Story = {
    ...story,
    card: (id) => ({ ...card(id, 0, []), music: id === "a" ? track : null }),
    before: (id) =>
      id === "a" ? [line("N", "first"), { ...line("N", "second"), music: { stop: "cut" } }] : [line("I", "next")],
    next: (id) => (id === "a" ? "b" : null),
  };
  const music = (calls: readonly string[]) => calls.filter((c) => c.startsWith("music"));

  test("場面の始まりの曲を鳴らし、指定の行に来て初めて変え、曲のない場面では消し、終わりを伝える", async () => {
    const h = harness({ story: scored });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    expect(h.audio.clips()).toEqual(["first"]);
    expect(music(h.audio.calls)).toEqual(["music:M2"]);
    await h.finish();
    expect(h.audio.clips()).toEqual(["first", "second"]);
    expect(music(h.audio.calls)).toEqual(["music:M2", "music-stop:cut"]);
    await h.finish(); // second
    await h.wait(1500);
    await h.wait(3000);
    await h.finish(); // next
    await h.wait(1500);
    expect(h.session.view().phase).toBe("ended");
    expect(music(h.audio.calls)).toEqual(["music:M2", "music-stop:cut", "music-stop:fade", "music-finish"]);
  });

  test("声の窓が開いている間だけ、曲を下げる（止めている間は、戻す）", async () => {
    const h = await (async () => {
      const x = harness();
      await x.toListening();
      return x;
    })();
    const listening = () => h.audio.calls.filter((c) => c.startsWith("listening:"));
    expect(listening()).toEqual(["listening:true"]);
    h.session.pause();
    expect(listening()).toEqual(["listening:true", "listening:false"]);
    h.session.resume();
    await h.wait(0);
    h.session.choose(1);
    expect(listening()).toEqual(["listening:true", "listening:false", "listening:true", "listening:false"]);
  });
});

describe("場面を飛ばす", () => {
  const sung = (text: string, id: string): Cue => ({
    ...line("N", text),
    music: { play: { id, db: 0, loop: false, muffle: null, rate: 1, wobble: 0 } },
  });
  const skippable: Story = {
    ...story,
    card: (id) => ({ ...card(id, 0, id === "b" ? [choice("x", "sure-x"), choice("y")] : []), enter: [] }),
    before: (id) => (id === "a" ? [line("I", "one"), sung("two", "M5"), sung("three", "M1"), line("N", "four")] : []),
  };
  const start = async () => {
    const h = harness({ story: skippable });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    return h;
  };

  test("残りの台詞を鳴らさずに次の場面へ進み、飛ばした行の曲は最後のものだけ当てて、字幕の終わりを知らせる", async () => {
    const h = await start();
    h.session.skipScene();
    await h.wait(0);
    expect(h.events.filter((e) => e.type === "lineEnd")).toHaveLength(1);
    expect(h.audio.calls.filter((c) => c === "tick:skip")).toHaveLength(1);
    expect(h.events.filter((e) => e.type === "sceneSkipped")).toHaveLength(1);
    expect(h.audio.calls).toContain("music:M1");
    expect(h.audio.calls).not.toContain("music:M5");
    await h.wait(3000);
    expect(h.audio.clips()).not.toContain("two");
    expect(h.session.view().card?.id).toBe("b");
  });

  test("選択肢の読み上げと確かめは飛ばすが、代わりに選ばない", async () => {
    const h = await start();
    h.session.skipScene();
    await h.wait(3000);
    await h.wait(3000);
    expect(h.session.view().reading).toBe(0);
    h.session.skipScene();
    await h.wait(0);
    expect(h.session.view()).toMatchObject({ listening: true, picked: null });
    h.session.choose(0);
    h.session.skipScene();
    await h.wait(0);
    expect(h.session.view()).toMatchObject({ listening: true, picked: null, confirming: 0 });
    // 声の窓が開いている間の Tab は、飛ばせないことを知らせ、何も変えない
    const count = (name: string) => h.audio.calls.filter((c) => c === name).length;
    const skips = count("tick:skip");
    await h.wait(3000);
    h.session.skipScene();
    expect([count("tick:skip"), count("tick:blocked")]).toEqual([skips, 1]);
    expect(h.events.filter((e) => e.type === "skipBlocked")).toHaveLength(1);
    expect(h.session.view()).toMatchObject({ listening: true, picked: null });
    // 選んだ直後の確認の間も、飛ばせない
    h.session.choose(1);
    h.session.skipScene();
    expect(count("tick:blocked")).toBe(2);
    expect(h.session.view()).toMatchObject({ picked: 1 });
  });

  test("場面の始まりの音を止める（再開で鳴らし直しても、残らない）", async () => {
    const loud: Story = {
      ...skippable,
      card: (id) => ({ ...card(id, 0, []), enter: [{ id: "S17", db: 0, at: 0, seconds: null }] }),
    };
    const h = harness({ story: loud });
    h.session.start();
    await h.wait(REVEAL_MS);
    h.session.pause();
    h.session.resume();
    await h.wait(0);
    h.session.skipScene();
    const count = (name: string) => h.audio.calls.filter((c) => c === name).length;
    expect(count("cue:S17")).toBe(2);
    expect(count("cue-stop:S17")).toBe(2);
  });
});

describe("音の指定と環境音", () => {
  const ping: Cue = { kind: "sfx", text: "（音）通知", sounds: [{ id: "S1", db: -9, at: 0, seconds: null }] };
  // 2 枚は、画面の場面の番号が同じで、鳴らし続ける音が違う
  const sounding: Story = {
    ...story,
    card: (id) => card(id, 0, []),
    before: (id) => (id === "a" ? [ping, line("N", "after")] : [line("I", "next")]),
    next: (id) => (id === "a" ? "b" : null),
  };
  const atCue = async () => {
    const h = harness({ story: sounding });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    return h;
  };

  test("音の行は、鳴り終わるまで次の台詞へ進まない", async () => {
    const h = await atCue();
    await h.wait(60000);
    expect(h.audio.calls).toContain("cue:S1");
    expect(h.audio.clips()).toEqual([]);
    await h.finish();
    expect(h.audio.clips()).toEqual(["after"]);
  });

  test("鳴っている音も「飛ばす」で止めて、次へ進める", async () => {
    const h = await atCue();
    h.session.skip();
    await h.wait(700);
    expect(h.audio.calls).toContain("cue-stop:S1");
    expect(h.audio.clips()).toEqual(["after"]);
  });

  test("止めると音も止まり、再開で鳴らし直す", async () => {
    const h = await atCue();
    h.session.pause();
    expect(h.audio.calls).toContain("cue-stop:S1");
    await h.wait(60000);
    expect(h.audio.clips()).toEqual([]);
    h.session.resume();
    await h.wait(0);
    expect(h.audio.calls.filter((c) => c === "cue:S1")).toHaveLength(2);
  });

  test("場面の番号が同じでも、鳴らし続ける音はカードごとに入れ替え、終わったら消す", async () => {
    const h = await atCue();
    await h.finish();
    await h.finish(); // after
    await h.wait(1500);
    await h.wait(3000);
    await h.finish(); // next
    await h.wait(1500);
    expect(h.session.view().phase).toBe("ended");
    expect(h.audio.calls.filter((c) => c.startsWith("ambience:"))).toEqual([
      "ambience:bed-a",
      "ambience:bed-b",
      "ambience:",
    ]);
  });
});

describe("失敗", () => {
  test("機械の中で例外が出ても、黙って止まらず、失敗の画面にして、音を止める", async () => {
    const broken: Story = {
      ...story,
      card: () => {
        throw new Error("知らないカード：z");
      },
    };
    const h = harness({ story: broken });
    const phases: string[] = [];
    h.session.subscribe((v) => phases.push(v.phase));
    h.session.start("z");
    await h.wait(0);
    expect(h.session.view()).toMatchObject({ phase: "failed", error: "知らないカード：z" });
    expect(phases.at(-1)).toBe("failed");
    expect(h.audio.calls).toEqual(expect.arrayContaining(["ambience:", "music-stop:fade"]));
  });

  test("声が鳴らせなかったら、環境音と曲も止める", async () => {
    const audio = fakeAudio();
    const h = harness({
      audio: { ...audio.port, play: () => Promise.reject(new Error("鳴らせない")) },
    });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    expect(h.session.view().phase).toBe("failed");
    expect(audio.calls.filter((c) => c.startsWith("ambience:")).at(-1)).toBe("ambience:");
    expect(audio.calls.filter((c) => c.startsWith("music")).at(-1)).toBe("music-stop:fade");
  });

  test("例外で止まったら、鳴っている場面の始まりの音も止める", async () => {
    const audio = fakeAudio();
    const loud: Story = {
      ...story,
      card: (id) => ({ ...card(id, 0, []), enter: [{ id: "S17", db: 0, at: 0, seconds: null }] }),
    };
    const port: AudioPort = {
      ...audio.port,
      setMusic: (change) => {
        if ("play" in change) throw new Error("読み込んでいない音声：M1");
      },
    };
    const playing: Story = {
      ...loud,
      before: () => [
        { ...line("N", "one"), music: { play: { id: "M1", db: 0, loop: true, muffle: null, rate: 1, wobble: 0 } } },
      ],
    };
    const h = harness({ audio: port, story: playing });
    h.session.start();
    await h.wait(REVEAL_MS);
    await h.wait(3000);
    expect(h.session.view().phase).toBe("failed");
    expect(audio.calls).toContain("cue-stop:S17");
  });
});

describe("カードの音の読み込み", () => {
  const waiting = () => {
    const gate = Promise.withResolvers<void>();
    const asked: string[] = [];
    const audio = fakeAudio();
    const session = createSession({
      story,
      audio: audio.port,
      voice: null,
      prepare: (card) => {
        asked.push(card);
        return gate.promise;
      },
      clock: new SimulatedClock(),
    });
    return { gate, asked, audio, session };
  };

  test("音がそろうまで、そのカードの音を鳴らし始めない", async () => {
    const { gate, asked, audio, session } = waiting();
    session.start("a");
    await flush();
    expect(asked).toEqual(["a"]);
    expect(audio.calls).toEqual([]);
    gate.resolve();
    await flush();
    expect(audio.calls[0]).toBe("ambience:bed-a");
  });

  test("読み込めなければ、失敗にして理由を出す（黙って止まらない）", async () => {
    const { gate, session } = waiting();
    session.start("a");
    gate.reject(new Error("one：404"));
    await flush();
    expect(session.view()).toMatchObject({ phase: "failed", error: "one：404" });
  });
});

test("場面に入るたびに、そこまでの選択を知らせる（続きから始めるのに使う）", async () => {
  const audio = fakeAudio();
  const session = createSession({ story, audio: audio.port, voice: null, clock: new SimulatedClock() });
  const entered: string[] = [];
  session.on((e) => {
    if (e.type === "card") entered.push(`${e.card}:${e.history.join(",")}`);
  });
  session.start("b", ["a=x"]);
  expect(entered).toEqual(["b:a=x"]);
});
