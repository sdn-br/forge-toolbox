// Types of the pure functions of hammer-unlock-costs.mjs, for the tests.
export type UnlockLists = Partial<Record<'goods' | 'money' | 'supplies' | 'medals' | 'copper' | 'gold', number[]>>;
export function parseUnlockCosts(text: string): Map<string, UnlockLists>;
export interface UnlockCostFile {
  source: string;
  tables: Record<string, Record<'goods' | 'money' | 'supplies' | 'medals' | 'copper' | 'gold', number[]>>;
  buildings: Record<string, string>;
}
export function buildFile(
  parsed: Map<string, UnlockLists>,
  source: string,
): {
  file: UnlockCostFile;
  read: { id: string; levels: number; table: string }[];
  skipped: { id: string; reason: string }[];
};
export function fileJson(file: UnlockCostFile): string;
