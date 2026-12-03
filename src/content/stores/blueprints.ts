import type { BuildingDefId } from '../../shared/ids';
import type { ToolboxBus } from '../core/events';

/** The complete blueprint sets of a great building: one of each of the nine pieces of a tier makes a set. */
export interface BlueprintSets {
  copper: number;
  gold: number;
}

/** The blueprint sets the player holds per great building type, as the game last said. Nothing is persisted. */
export class BlueprintStore {
  private stock = new Map<BuildingDefId, BlueprintSets>();

  constructor(private bus: ToolboxBus) {}

  /** undefined until the game sent the stock of this type, which is not the same as 0 */
  sets(type: BuildingDefId): BlueprintSets | undefined {
    return this.stock.get(type);
  }

  /** replaces the stock of a type; no event when it equals the one held */
  set(type: BuildingDefId, sets: BlueprintSets): void {
    const held = this.stock.get(type);
    if (held && held.copper === sets.copper && held.gold === sets.gold) return;
    this.stock.set(type, { ...sets });
    this.bus.emit('gbBlueprints.changed', { type });
  }
}
