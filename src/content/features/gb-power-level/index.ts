import { type BuildingDefId, eraId } from '../../../shared/ids';
import type { Feature } from '../../core/feature';
import { logError } from '../../core/log';
import { saveSetting } from '../../core/settings';
import { t } from '../../core/texts';
import type { UnlockStock } from '../../domain/gb-unlock-check';
import type { ResourceId } from '../../model/city';
import type { Construction } from '../../model/great-building';
import { COPY_PLAYER, copyBuildingKey, readCopyOptions } from '../gb-own-share/copy-text';
import { ownArcBonus, SECURE, TRUST, viewFlag } from '../shared/gb-own-view';
import { ARC_BUTTON, FACTOR_BUTTONS, FACTOR_BUTTONS_GOLD, ONE_FP, UNLOCK_COSTS } from '../shared/settings';
import { powerLevelCss } from './styles';
import { powerLevelView, tableEm } from './view';
import { clampScroll, powerLevelViewModel, VISIBLE_ROWS } from './view-model';

/** how long a copy button says it copied */
const COPIED_MS = 1500;
/** the box is never narrower than this */
const MIN_WIDTH = 560;
/** the font size of the box, for the table width in em */
const FONT_PX = 12;
/** the padding of the box body on both sides plus room for its vertical scrollbar */
const BODY_EXTRA = 16 + 18;
/** the two buttons beside the table and their gap, while the level rows move */
const NAV_EXTRA = 18 + 4;

declare module '../../core/shell' {
  interface OpenableBoxes {
    /** the Eigenanteil box opens this one */
    gbPowerLevel: [];
  }
}

/** `copy` writes to the clipboard; tests pass their own. */
export function createGbPowerLevelFeature(
  copy: (text: string) => Promise<void> = (text) => navigator.clipboard.writeText(text),
): Feature {
  return {
    id: 'gbPowerLevel',
    setup(ctx) {
      const unlockSwitch = ctx.settings.register(UNLOCK_COSTS);
      /** the last own construction opened, as in the Eigenanteil box; a foreign one does not replace it */
      let shown: Construction | undefined;
      let from: number | undefined;
      let to: number | undefined;
      /** index of the first level row in view; a new building or range starts at the top, other redraws keep it */
      let top = 0;
      let copied: string | undefined;
      let copiedTimer: ReturnType<typeof setTimeout> | undefined;

      /** the ids of the five goods of the era of a building */
      const goodsOf = (def: BuildingDefId): string[] => {
        const era = ctx.catalog.get(def)?.greatBuilding?.era;
        return era ? ctx.catalog.goodsOfEra(eraId(era)) : [];
      };
      /** the stock towards unlocking: coins, supplies, medals and the five goods of the era, and the blueprint sets */
      const unlockStock = (def: BuildingDefId | undefined): UnlockStock => {
        const goods = def ? goodsOf(def) : [];
        const name = (id: string) => ctx.catalog.resourceName(id) ?? id;
        return {
          goodNames: goods.map(name),
          // without the five goods the stock cannot be told either
          ...(ctx.resources.known &&
            goods.length > 0 && {
              resources: {
                money: ctx.resources.amount('money'),
                supplies: ctx.resources.amount('supplies'),
                medals: ctx.resources.amount('medals'),
                goods: goods.map((id) => ({ name: name(id), amount: ctx.resources.amount(id as ResourceId) })),
              },
            }),
          ...(def && ctx.blueprints.sets(def) && { sets: ctx.blueprints.sets(def) }),
        };
      };
      const vm = () => {
        const def = shown?.entity?.def;
        return powerLevelViewModel({
          construction: shown,
          greatBuildingName: (id) => ctx.catalog.greatBuildingName(id),
          greatBuilding: (id) => ctx.catalog.get(id)?.greatBuilding,
          levelCosts: ctx.gbLevelCosts,
          unlockCost: def && ((level) => ctx.gbUnlockCosts.cost(def, level)),
          unlockStock: unlockStock(def),
          goodIds: def ? goodsOf(def) : [],
          showUnlock: unlockSwitch.get(),
          factors: ctx.gbOwn.state(def ?? ''),
          factorButtons: ctx.settings.of(FACTOR_BUTTONS).get(),
          factorButtonsGold: ctx.settings.of(FACTOR_BUTTONS_GOLD).get(),
          arcBonus: ownArcBonus(ctx.settings.of(ARC_BUTTON).get(), ctx.playerBonuses),
          tiers: ctx.catalog.greatBuildingTiers(),
          secureExisting: viewFlag(ctx.ui, SECURE, true),
          trust: viewFlag(ctx.ui, TRUST, false),
          exts: ctx.gbOwn.ext(def ?? '', shown?.entity?.level),
          oneFpForNoReward: ctx.settings.of(ONE_FP).get(),
          copy: readCopyOptions(ctx.settings),
          copyPlayer: ctx.settings.of(COPY_PLAYER).get() || ctx.session.current?.name,
          copyBuilding: def ? ctx.ui.pref(copyBuildingKey(def)) : undefined,
          from,
          to,
          top,
        });
      };
      /** a change to the factors of the building shown; the state announces it and the box follows */
      const onFactors = (change: (def: string) => void) => {
        const def = shown?.entity?.def;
        if (def) change(def);
      };
      const box = ctx.createBox({
        id: 'gbPowerLevel',
        css: powerLevelCss,
        title: () => t('gbPower.title'),
        // follows the table: two more place columns on a gold level, the harvest column, the buttons of moving rows
        width: () => {
          const v = vm();
          if (v.kind !== 'table') return MIN_WIDTH;
          const nav = v.rows.length > VISIBLE_ROWS ? NAV_EXTRA : 0;
          return Math.max(
            MIN_WIDTH,
            Math.ceil(tableEm(v.places, v.harvestColumn, v.unlock !== undefined) * FONT_PX) + BODY_EXTRA + nav,
          );
        },
        render: () =>
          powerLevelView(
            vm(),
            {
              setFactor: (value, tier) => onFactors((d) => ctx.gbOwn.setAll(d, { value, arc: false }, tier)),
              useArc: () => onFactors((d) => ctx.gbOwn.setAll(d, { value: 0, arc: true })),
              setPlaceFactor: (rank, value, tier) => onFactors((d) => ctx.gbOwn.setPlace(d, rank, value, tier)),
              saveFactors: () => onFactors((d) => ctx.gbOwn.save(d)),
              resetFactors: () => onFactors((d) => ctx.gbOwn.reset(d)),
              adoptFactors: () => onFactors((d) => ctx.gbOwn.adopt(d)),
              setFrom: (level) => {
                from = level;
                top = 0;
                box.update();
              },
              setUnlock: (on) => saveSetting(unlockSwitch, on),
              setTo: (level) => {
                to = level;
                top = 0;
                box.update();
              },
              scroll: (rows) => {
                const v = vm();
                top = clampScroll(top + rows, v.kind === 'table' ? v.rows.length : 0);
                box.update();
              },
              copy: (text, id) => {
                copy(text)
                  .then(() => {
                    copied = id;
                    box.update();
                    clearTimeout(copiedTimer);
                    copiedTimer = setTimeout(() => {
                      copied = undefined;
                      box.update();
                    }, COPIED_MS);
                  })
                  .catch((error) => logError('copying failed', error));
              },
            },
            copied,
            (path) => ctx.assets.url(path),
          ),
      });

      const follow = () => {
        const current = ctx.greatBuildings.current();
        if (!current?.own) return false;
        shown = current;
        return true;
      };

      ctx.registerOpen('gbPowerLevel', () => box.open());
      // either box changed the factors or Ext of a building
      ctx.bus.on('gbOwn.factorsChanged', () => box.update());
      ctx.bus.on('gbOwn.extChanged', () => box.update());
      // another own building starts with the default levels again
      ctx.bus.on('greatBuilding.opened', () => {
        if (!follow()) return;
        from = undefined;
        to = undefined;
        top = 0;
        box.update();
      });
      ctx.bus.on('greatBuilding.changed', () => {
        if (follow()) box.update();
      });
      ctx.bus.on('catalog.updated', () => box.update());
      // the index of the game's images arrived: the icons of the block
      ctx.bus.on('assets.loaded', () => box.update());
      // the game said what a level costs, or what the player holds
      ctx.bus.on('gbUnlockCosts.changed', () => box.update());
      ctx.bus.on('gbBlueprints.changed', () => box.update());
      ctx.bus.on('resources.changed', () => box.update());
      ctx.settings.onChange(() => box.update());
    },
  };
}

export const gbPowerLevelFeature = createGbPowerLevelFeature();
