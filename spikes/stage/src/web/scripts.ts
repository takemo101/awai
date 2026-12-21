const scripts: Record<string, string> = import.meta.glob("../../../../scenarios/streamer/script/*.md", { query: "?raw", import: "default", eager: true });

/** カード id → 台本（Markdown）。 */
export const scriptOf = (id: string): string => {
  const hit = Object.entries(scripts).find(([path]) => path.endsWith(`/${id}.md`));
  if (!hit) throw new Error(`台本がない：${id}`);
  return hit[1];
};
