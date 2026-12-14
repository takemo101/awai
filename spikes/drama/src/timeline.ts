import { clipId, type Role, roleDuckDb, roleGapMs, roleMuffles } from "./roles";
import type { StoryLine } from "./story";

/** 台詞 1 つの、時間軸の上の位置。 */
export interface Cue {
  index: number;
  role: Role;
  text: string;
  clip: string;
  /** 開始・長さ（秒） */
  start: number;
  dur: number;
  pos: number;
  sig: number;
  amb: StoryLine["amb"];
  sfx: StoryLine["sfx"];
  end: string | null;
}

export interface Timeline {
  cues: Cue[];
  /** 最後の台詞が終わる時刻（秒） */
  end: number;
}

export interface TimelineOptions {
  /** 最初の台詞の前の余白（秒）。環境音だけが鳴る */
  lead?: number;
  /** 開始時刻（秒）。ライブ再生で、場面ごとに足すとき */
  t0?: number;
}

/** 台詞を、間（gap）を挟んで、順に並べる。台詞どうしは、重ねない。 */
export function buildTimeline(
  lines: readonly StoryLine[],
  durationOf: (clip: string) => number,
  opts: TimelineOptions = {},
): Timeline {
  const t0 = opts.t0 ?? 0;
  let t = t0 + (opts.lead ?? 0);
  const cues: Cue[] = lines.map((l, index) => {
    const clip = clipId(l.role, l.text);
    const dur = durationOf(clip);
    if (!(dur > 0)) throw new Error(`音声の長さが不正：${clip}「${l.text}」`);
    const gap = (l.gapMs ?? roleGapMs[l.role]) / 1000;
    // 最初の台詞は、lead だけ待つ（gap は、直前の台詞があるときだけ）
    const start = index === 0 ? t : t + gap;
    t = start + dur;
    return {
      index,
      role: l.role,
      text: l.text,
      clip,
      start,
      dur,
      pos: l.pos,
      sig: l.sig,
      amb: l.amb,
      sfx: l.sfx,
      end: l.end,
    };
  });
  return { cues, end: t };
}

/** 環境音を下げる区間。 */
export interface DuckWindow {
  start: number;
  end: number;
  /** 下げる量（dB。負） */
  db: number;
  /** 高域を削って、こもらせる（心の声） */
  muffle: boolean;
}

const DUCK_LEAD = 0.12;
const DUCK_TAIL = 0.35;

/** 声が鳴る間、環境音を下げる区間。隣り合うものは、つないで、深いほうを採る。 */
export function duckWindows(cues: readonly Cue[]): DuckWindow[] {
  const out: DuckWindow[] = [];
  for (const c of cues) {
    const w: DuckWindow = {
      start: c.start - DUCK_LEAD,
      end: c.start + c.dur + DUCK_TAIL,
      db: roleDuckDb[c.role],
      muffle: roleMuffles[c.role],
    };
    const prev = out.at(-1);
    if (prev && w.start <= prev.end) {
      prev.end = Math.max(prev.end, w.end);
      prev.db = Math.min(prev.db, w.db);
      prev.muffle = prev.muffle || w.muffle;
    } else {
      out.push(w);
    }
  }
  return out;
}
