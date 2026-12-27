/** 例外から、画面や記録に出す文を取り出す。 */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
