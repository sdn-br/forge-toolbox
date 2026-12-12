// What is recorded about the visited player, loaded from the stores while the box shows it (`playerRecord`).
import type { PlayerId } from '../../../shared/ids';
import type { FeatureContext } from '../../core/feature';
import { type PlayerRecord, playerRecord } from '../shared/player-record';

export type VisitedRecord = PlayerRecord;

/** the record of the player whose city is visited; every visit loads all parts anew, also one of the player visited before */
export function visitedRecord(
  ctx: FeatureContext,
  onChange: () => void,
  active: () => boolean,
): { current(owner: PlayerId): VisitedRecord; sync(owner: PlayerId): void } {
  const record = playerRecord(ctx, () => ctx.cities.visited()?.owner, onChange, active);
  ctx.bus.on('city.visited', ({ owner }) => record.invalidate(owner));
  return { current: record.current, sync: record.sync };
}
