import { mkdirSync, rmSync } from "node:fs";
import { PHRASES } from "../data/phrases";

const dir = new URL("../public/say/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
for (const p of PHRASES) {
  if (p.text.trim() === "" || p.category === "edge") continue;
  const aiff = `${dir}${p.id}.aiff`;
  const wav = `${dir}${p.id}.wav`;
  await Bun.$`say -v ${"Kyoko (Enhanced)"} -r 170 -o ${aiff} -- ${p.text}`.quiet();
  await Bun.$`afconvert -f WAVE -d LEI16@16000 -c 1 ${aiff} ${wav}`.quiet();
  rmSync(aiff);
}
console.log("done", PHRASES.length);
