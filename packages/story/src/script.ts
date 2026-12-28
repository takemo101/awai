/**
 * 台本（scenarios/<name>/script/*.md）の読み取り。
 * 読むのは、箇条書きの台詞（`- **役**（演出）：「台詞」`）と、音の指定（`- （音）…`）と、条件だけ。
 * 条件は `[カード=選択肢]`（カンマ区切りは「かつ」）で、節の見出し（`## 「流す」 [react=流す]`）か、行の頭（`- [react=人違い] **C**：「…」`）に書く。
 * 条件のない見出しで、節の条件は解ける。表・見出しの外の文は読まない。
 */

const ROLES = ["N", "I", "ほし", "C", "DM", "同僚", "事務所", "上司", "選択"] as const;
export type Role = (typeof ROLES)[number];

/** 台本に書ける役。「選択」は、選択肢の読み上げに使う内部の役で、台本には書けない。 */
const isScriptRole = (s: string): s is Role => s !== "選択" && (ROLES as readonly string[]).includes(s);

export interface ScriptLine {
  kind: "line";
  role: Role;
  text: string;
  /** 演出の指示（「小さく」「棒読み」など）。声の速さの調整に使う */
  dir: string;
  /** これらの選択（`カード=選択肢`）をすべてした人にだけ流す（空なら、いつも） */
  when: readonly string[];
}

/** 音の指定・沈黙・息。sounds.json で音を結んだ行は鳴らし、ほかは間だけを置く。 */
export interface ScriptSfx {
  kind: "sfx";
  text: string;
  when: readonly string[];
}

export type ScriptCue = ScriptLine | ScriptSfx;

const NON_SPEECH = /[…・。、.．,，!！?？ー—\s　─-]/g;

/** 声にならない台詞（「……」だけ）かどうか。 */
const isSilentText = (text: string): boolean => text.replace(NON_SPEECH, "") === "";

const ITEM = /^- (?:\[([^\]]*)\] )?\*\*([^*]+)\*\*(?:（([^）]*)）)?(?:：)?(.*)$/;

/** 選択の記録の鍵。同じ言葉の選択肢は、別のカードにもある（「休む」「認める」「終了」）ので、カードで区別する。 */
export const choiceKey = (card: string, label: string): string => `${card}=${label}`;

function conditions(list: string, line: string): string[] {
  return list.split(",").map((raw) => {
    const key = raw.trim();
    if (!/^[^=]+=[^=]+$/.test(key)) throw new Error(`条件は [カード=選択肢] で書く：${line}`);
    return key;
  });
}

/** `oldName` は、台本の「［旧名］」（旧名は未決：SPEC §7）に当てる仮の名前。 */
export function parseScript(md: string, oldName: string): ScriptCue[] {
  const cues: ScriptCue[] = [];
  let sectionWhen: readonly string[] = [];
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    if (/^#{2,3} /.test(line)) {
      const marker = /\[([^\]]*)\]/.exec(line)?.[1];
      // 言葉だけの条件は、どのカードの選択かが分からない。黙って全員に流さず、止める
      if (marker === undefined && line.includes("「"))
        throw new Error(`見出しの条件は [カード=選択肢] で書く：${line}`);
      sectionWhen = marker === undefined ? [] : conditions(marker, line);
      continue;
    }
    if (!line.startsWith("- ")) continue;
    if (line.startsWith("- →")) continue;
    if (/^- 「.*\*\*[^*]+\*\*/.test(line)) throw new Error(`行の条件は [カード=選択肢] で書く：${line}`);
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
    const when = inlineWhen === undefined ? sectionWhen : [...sectionWhen, ...conditions(inlineWhen, line)];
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
  ownKeys: readonly string[],
): { before: ScriptCue[]; after: ScriptCue[] } {
  const idx = cues.findIndex((c) => c.when.some((k) => ownKeys.includes(k)));
  return idx < 0 ? { before: [...cues], after: [] } : { before: cues.slice(0, idx), after: cues.slice(idx) };
}
