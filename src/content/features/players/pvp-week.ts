// The short PvP statistic of the sub tab "Übersicht" (Nutzer, 2026-12-06, decision 15): only PvP, the last 7 days.
// The stores sum over all time only, so the rows of the player are read newest first, page by page, until one is older.
import type { PlayerId } from '../../../shared/ids';
import type { Battle, IncomingAttack, Plunder } from '../../../shared/model';
import type { FeatureContext } from '../../core/feature';

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE = 50;

export interface PvpWeek {
  /** my battles against the player: won (inferred ones count as won) and the rest */
  won: number;
  lost: number;
  /** the player's battles against my city: my defense held, or broke */
  repelled: number;
  broken: number;
  /** my successful plunders in the player's city */
  plunders: number;
}

/** the rows of the last 7 days, read newest first until a row is older or the list ends */
async function since<T extends { at: number }>(
  list: (page: { limit: number; offset: number }) => Promise<T[]>,
  from: number,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await list({ limit: PAGE, offset });
    for (const row of page) {
      if (row.at < from) return rows;
      rows.push(row);
    }
    if (page.length < PAGE) return rows;
  }
}

/** counts the rows of one player since `from` */
export function countWeek(battles: Battle[], incoming: IncomingAttack[], plunders: Plunder[]): PvpWeek {
  const attacks = incoming.filter((a) => a.kind === 'battle');
  return {
    won: battles.filter((b) => b.result === 'won').length,
    lost: battles.filter((b) => b.result !== 'won').length,
    repelled: attacks.filter((a) => a.defense === 'held').length,
    broken: attacks.filter((a) => a.defense === 'broken').length,
    plunders: plunders.filter((p) => p.outcome === 'plundered').length,
  };
}

export async function loadPvpWeek(
  ctx: Pick<FeatureContext, 'battles' | 'incoming' | 'plunders'>,
  player: PlayerId,
  now: number,
): Promise<PvpWeek> {
  const from = now - WEEK_MS;
  const opponents = [player];
  const [battles, incoming, plunders] = await Promise.all([
    since((page) => ctx.battles.list({ opponents, ...page }), from),
    since((page) => ctx.incoming.list({ opponents, ...page }), from),
    since((page) => ctx.plunders.list({ opponents, ...page }), from),
  ]);
  return countWeek(battles, incoming, plunders);
}
