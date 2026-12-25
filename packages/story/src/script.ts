/**
 * 台本（scenarios/<name>/script/*.md）の読み取り。
 * 読むのは、箇条書きの台詞（`- **役**（演出）：「台詞」`）と、音の指定（`- （音）…`）、
 * 「選択に依る」節（`## 「流す」`）と、一行の条件（`- 「流す」：**C**「…」`）だけ。表・見出しの外の文は読まない。
 */

export const ROLES = ["N", "I", "ほし", "C", "DM", "同僚", "事務所", "上司", "選択"] as const;
export type Role = (typeof ROLES)[number];

/** 台本に書ける役。「選択」は、選択肢の読み上げに使う内部の役で、台本には書けない。 */
const isScriptRole = (s: string): s is Role => s !== "選択" && (ROLES as readonly string[]).includes(s);

export interface ScriptLine {
  kind: "line";
  role: Role;
  text: string;
  /** 演出の指示（「小さく」「棒読み」など）。声の速さの調整に使う */
  dir: string;
  /** この選択をした人にだけ流す（なければ、いつも） */
  when: string | null;
}

/** 音の指定・沈黙・息。音は鳴らさず、間だけを置く。 */
export interface ScriptSfx {
  kind: "sfx";
  text: string;
  when: string | null;
}

export type ScriptCue = ScriptLine | ScriptSfx;

const NON_SPEECH = /[…・。、.．,，!！?？ー—\s　─-]/g;

/** 声にならない台詞（「……」だけ）かどうか。 */
const isSilentText = (text: string): boolean => text.replace(NON_SPEECH, "") === "";

const ITEM = /^- (?:「([^」]+)」：)?\*\*([^*]+)\*\*(?:（([^）]*)）)?(?:：)?(.*)$/;

/** `oldName` は、台本の「［旧名］」（旧名は未決：SPEC §7）に当てる仮の名前。 */
export function parseScript(md: string, oldName: string): ScriptCue[] {
  const cues: ScriptCue[] = [];
  let sectionWhen: string | null = null;
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    if (/^#{2,3} /.test(line)) {
      sectionWhen = /「([^」]+)」/.exec(line)?.[1] ?? null;
      continue;
    }
    if (!line.startsWith("- ")) continue;
    if (line.startsWith("- →")) continue;
    if (line.startsWith("- （音）")) {
      cues.push({ kind: "sfx", text: line.slice(2), when: sectionWhen });
      continue;
    }
    const m = ITEM.exec(line);
    if (!m) continue;
    const [, inlineWhen, roleRaw, dir, rest] = m;
    const role = (roleRaw ?? "").trim();
    // 台本の外の役は、黙って落とさず、止める
    if (!isScriptRole(role)) throw new Error(`未知の役「${role}」：${line}`);
    const when = inlineWhen ?? sectionWhen;
    const body = (rest ?? "").trim().replaceAll("［旧名］", oldName);
    const quoted = [...body.matchAll(/「([^」]*)」/g)].map((q) => q[1] ?? "");
    const texts = quoted.length > 0 ? quoted : body === "" ? [] : [body];
    for (const text of texts) {
      if (isSilentText(text)) cues.push({ kind: "sfx", text: `（${role}：息・沈黙）`, when });
      else cues.push({ kind: "line", role, text, dir: dir ?? "", when });
    }
  }
  return cues;
}

/**
 * 選択の場面は、「選ぶ前の台詞」と「選んだあとの台詞」に分ける。
 * 分かれ目は、そのカード自身の選択肢に依る台詞が、最初に出る所（なければ、台詞のあと）。
 */
export function splitAtChoice(
  cues: readonly ScriptCue[],
  ownChoices: readonly string[],
): { before: ScriptCue[]; after: ScriptCue[] } {
  const idx = cues.findIndex((c) => c.when !== null && ownChoices.includes(c.when));
  return idx < 0 ? { before: [...cues], after: [] } : { before: cues.slice(0, idx), after: cues.slice(idx) };
}
