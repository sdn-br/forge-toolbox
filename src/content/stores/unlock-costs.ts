import type { BuildingDefId } from '../../shared/ids';
import type { ToolboxBus } from '../core/events';
import {
  combineUnlockCost,
  type LevelUnlockCost,
  shippedUnlockCost,
  type UnlockCost,
  type UnlockCostFile,
} from '../domain/gb-unlock-cost';
import type { GreatBuildingTier } from '../model/catalog';

/**
 * The costs of unlocking great building levels: those shipped with the toolbox and those the game sent for the own
 * buildings in this session. Observed costs are kept in memory only.
 */
export class UnlockCostStore {
  private observed = new Map<BuildingDefId, Map<number, UnlockCost>>();

  constructor(
    private bus: ToolboxBus,
    private file: UnlockCostFile,
  ) {}

  /** the game said what unlocking `level` of this type costs */
  observe(type: BuildingDefId, level: number, cost: UnlockCost): void {
    const levels = this.observed.get(type) ?? new Map<number, UnlockCost>();
    levels.set(level, cost);
    this.observed.set(type, levels);
    this.bus.emit('gbUnlockCosts.changed', { type });
  }

  /** the cost of unlocking `level`; undefined when neither the game nor the file knows it */
  cost(type: BuildingDefId, level: number, maxTier: GreatBuildingTier | undefined): LevelUnlockCost | undefined {
    return combineUnlockCost(this.observed.get(type)?.get(level), shippedUnlockCost(this.file, type, maxTier, level));
  }
}
