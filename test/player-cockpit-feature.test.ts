// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notesFeature } from '../src/content/features/notes/index';
import { playersFeature, TABS_PREF } from '../src/content/features/players/index';
import { COCKPIT_SETTING } from '../src/content/features/shared/cockpit';
import type { PlayerObservation } from '../src/content/model/player';
import { ownerVm } from '../src/content/ui/owner-line';
import { eraId, guildId, playerId, worldId } from '../src/shared/ids';
import { featureContext } from './helpers/feature-context';
import { playerLookups } from './helpers/player-lookups';

const world = worldId('de20');
const obs = (id: number, name: string, guild?: string): PlayerObservation => ({
  id: playerId(id),
  name,
  avatar: '',
  cityName: '',
  era: eraId('IronAge'),
  score: 1234567,
  rank: 42,
  active: true,
  guild: guild ? { id: guildId(id * 10), name: guild } : null,
});

type Env = ReturnType<typeof featureContext>;

/** the cockpit on a context; `before` fills the stores as loading does before the features start */
function setup(before?: (env: Env) => void) {
  const env = featureContext();
  before?.(env);
  playersFeature.setup(env.ctx);
  const box = () => env.boxes.get('players') as NonNullable<ReturnType<typeof env.boxes.get>>;
  const root = () => box().root;
  const tabLabels = () =>
    [...root().querySelectorAll('.tabs:not(.pl-sub-tabs) button')].map((b) => b.textContent?.trim());
  const rowNames = () => [...root().querySelectorAll('.pl-table tbody td.pl-name')].map((td) => td.textContent?.trim());
  const typeSearch = (text: string) => {
    const input = root().querySelector('input[type=search]') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };
  return { ...env, box, root, tabLabels, rowNames, typeSearch };
}

afterEach(() => vi.useRealTimers());

describe('player cockpit', () => {
  it('has its menu entry and its settings group, the box closed until opened', () => {
    const { menuHidden, box, menu } = setup();
    expect(menuHidden('players')).toBe(false);
    expect(box().box.isOpen).toBe(false);
    menu('players');
    expect(box().box.isOpen).toBe(true);
    expect(box().options.width).toBe(400);
    expect(box().options.resizable).toBeFalsy();
  });

  describe('search', () => {
    const fill = ({ ctx }: Env) => {
      ctx.session.start({ world, playerId: playerId(1), name: 'Ich', era: eraId('IronAge') });
      ctx.players.apply(
        world,
        [obs(1, 'Ich'), obs(2, 'bert', 'Eisenfaust'), obs(3, 'Anna', 'Nachtwache'), obs(4, 'Carla')],
        'visit',
      );
      // a player of another world is not listed
      ctx.players.apply(worldId('de10'), [obs(5, 'Anderswo')], 'visit');
      ctx.players.applySocialList(world, { neighbor: [obs(4, 'Carla')], guildMember: [], friend: [] });
    };

    it('lists every known player of the world by name, without the own player', () => {
      const { menu, rowNames, box } = setup(fill);
      menu('players');
      expect(rowNames()).toEqual(['Anna', 'bert', 'Carla']);
      expect(box().text).toContain('3 Spieler');
    });

    it('filters by a part of the name or of the guild, any case', () => {
      const { menu, rowNames, typeSearch } = setup(fill);
      menu('players');
      typeSearch('ER');
      expect(rowNames()).toEqual(['bert']);
      typeSearch('nacht');
      expect(rowNames()).toEqual(['Anna']);
      typeSearch('xyz');
      expect(rowNames()).toEqual([]);
    });

    it('filters by the relation toggles of the notes and investments', () => {
      const { menu, rowNames, box } = setup(fill);
      menu('players');
      box().click('Andere, ohne Beziehung');
      expect(rowNames()).toEqual(['Carla']);
      box().click('Nachbarn');
      expect(box().text).toContain('Kein Spieler zu diesem Filter.');
    });

    it('shows the note as the tooltip of its icon and keeps an ignored player listed but dimmed', () => {
      const { menu, root, ctx } = setup(fill);
      ctx.notes.setPlayerText(playerId(3), 'Plündert **morgens**', 'Anna');
      ctx.players.setFlag(playerId(2), 'ignored', true);
      menu('players');
      const rows = [...root().querySelectorAll('.pl-table tbody tr')];
      expect(rows[0]?.querySelector('.pl-note [data-tip]')?.getAttribute('data-tip')).toBe('Plündert morgens');
      expect(rows[1]?.querySelector('.pl-note [data-tip]')).toBeNull();
      expect(rows[1]?.classList.contains('ignored')).toBe(true);
      expect(rows[0]?.classList.contains('ignored')).toBe(false);
    });

    it('draws a window of rows that the buttons scroll', () => {
      const { menu, rowNames, box, ctx } = setup();
      ctx.players.apply(
        world,
        Array.from({ length: 20 }, (_, i) => obs(100 + i, `P${String(i).padStart(2, '0')}`)),
        'visit',
      );
      menu('players');
      expect(rowNames()).toHaveLength(15);
      expect(box().text).toContain('noch 5 weitere unten');
      box().click('Nach unten');
      expect(rowNames()[0]).toBe('P01');
    });

    it('opens a player from the search', () => {
      const { menu, root, box, tabLabels } = setup(fill);
      menu('players');
      box().follow('Anna');
      expect(tabLabels()).toEqual(['Suche', 'Anna']);
      expect(root().querySelector('.pl-head')?.textContent).toContain('Nachtwache');
    });
  });

  describe('player tabs', () => {
    it('a name opens the closed box on a new tab, an open one switches to it', () => {
      const { ctx, box, tabLabels } = setup((env) => env.ctx.players.apply(world, [obs(2, 'Bert')], 'visit'));
      ctx.open('players', playerId(2), 'Bert');
      expect(box().box.isOpen).toBe(true);
      expect(tabLabels()).toEqual(['Suche', 'Bert']);
      box().click('Suche');
      ctx.open('players', playerId(2), 'Bert');
      expect(tabLabels()).toEqual(['Suche', 'Bert']);
      expect(box().root.querySelector('.tabs:not(.pl-sub-tabs) button.active')?.textContent?.trim()).toBe('Bert');
    });

    it('closes a tab with its close icon', () => {
      const { ctx, root, tabLabels } = setup((env) => env.ctx.players.apply(world, [obs(2, 'Bert')], 'visit'));
      ctx.open('players', playerId(2), 'Bert');
      (root().querySelector('[aria-label="Bert schließen"]') as HTMLElement).click();
      expect(tabLabels()).toEqual(['Suche']);
    });

    it('keeps five player tabs at most', () => {
      const { ctx, tabLabels } = setup();
      for (const id of [1, 2, 3, 4, 5, 6]) ctx.open('players', playerId(id), `P${id}`);
      expect(tabLabels()).toEqual(['Suche', 'P2', 'P3', 'P4', 'P5', 'P6']);
    });

    it('opens a player the store does not know with the name and id of the opening box', () => {
      const { ctx, root, tabLabels } = setup();
      ctx.open('players', playerId(77), 'Fremder');
      expect(tabLabels()).toEqual(['Suche', 'Fremder']);
      const head = root().querySelector('.pl-head') as HTMLElement;
      expect(head.textContent).toContain('Fremder');
      expect(head.querySelector('a.ext-link')?.getAttribute('href')).toBe('https://foestats.com/de/de20/players/77');
      // an unknown player cannot be marked
      expect(head.querySelectorAll('.pl-marks button')).toHaveLength(0);
    });

    it('shows the head: name with the external icon, guild as a direct link, era, score and rank', () => {
      const { ctx, root } = setup((env) => env.ctx.players.apply(world, [obs(2, 'Bert', 'Eisenfaust')], 'visit'));
      ctx.open('players', playerId(2), 'Bert');
      const head = root().querySelector('.pl-head') as HTMLElement;
      const links = [...head.querySelectorAll('a')].map((a) => [a.textContent?.trim(), a.getAttribute('href')]);
      expect(links).toEqual([
        ['', 'https://foestats.com/de/de20/players/2'],
        ['Eisenfaust', 'https://foestats.com/de/de20/guilds/20'],
      ]);
      expect(head.textContent).toContain('IronAge');
      expect(head.textContent).toContain('1.234.567 Punkte · Rang 42');
    });

    it('toggles the five marks in three groups through the store, which keeps the pairs exclusive', () => {
      const { ctx, root } = setup((env) => env.ctx.players.apply(world, [obs(2, 'Bert')], 'visit'));
      ctx.open('players', playerId(2), 'Bert');
      const groups = () =>
        [...root().querySelectorAll('.pl-mark-group')].map((g) =>
          [...g.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')),
        );
      expect(groups()).toEqual([
        ['In den Investitionen merken', 'In den Investitionen ignorieren'],
        ['Im PvP gut zu plündern', 'Im PvP nicht angreifen'],
        ['In der Arena nicht angreifen'],
      ]);
      const press = (label: string) => (root().querySelector(`[aria-label="${label}"]`) as HTMLElement).click();
      press('In den Investitionen merken');
      press('In den Investitionen ignorieren');
      expect(ctx.players.flag(playerId(2), 'ignored')).toBe(true);
      expect(ctx.players.flag(playerId(2), 'marked')).toBe(false);
      press('Im PvP gut zu plündern');
      press('In der Arena nicht angreifen');
      expect(ctx.players.flag(playerId(2), 'plunderWorthy')).toBe(true);
      expect(ctx.players.flag(playerId(2), 'arenaNoAttack')).toBe(true);
      expect(groups()[2]).toEqual(['In der Arena wieder angreifen']);
    });

    it('remembers the open tabs as a view choice and drops a remembered player the store does not know', () => {
      const first = setup((env) =>
        env.ctx.players.apply(world, [obs(2, 'Bert'), obs(3, 'Anna'), obs(4, 'Carla')], 'visit'),
      );
      for (const id of [2, 3, 4]) first.ctx.open('players', playerId(id), '');
      const saved = first.ctx.ui.pref(TABS_PREF);
      // a reload where the store knows Bert and Carla only, and Anna is a player of another world
      const second = setup((env) => {
        env.ctx.ui.savePref(TABS_PREF, saved as string);
        env.ctx.players.apply(world, [obs(2, 'Bert'), obs(4, 'Carla')], 'visit');
        env.ctx.players.apply(worldId('de10'), [obs(3, 'Anna')], 'visit');
      });
      second.menu('players');
      expect(second.tabLabels()).toEqual(['Suche', 'Bert', 'Carla']);
      expect(second.root().querySelector('.tabs:not(.pl-sub-tabs) button.active')?.textContent?.trim()).toBe('Carla');
    });
  });

  describe('switched off', () => {
    it('hides the menu entry, closes the box and opens nothing', async () => {
      vi.useFakeTimers();
      const { ctx, box, menuHidden } = setup();
      ctx.open('players', playerId(2), 'Bert');
      void ctx.settings.of(COCKPIT_SETTING).set(false);
      await vi.advanceTimersByTimeAsync(0);
      expect(menuHidden('players')).toBe(true);
      expect(box().box.isOpen).toBe(false);
      ctx.open('players', playerId(3), 'Anna');
      expect(box().box.isOpen).toBe(false);
    });
  });
});

describe('player names in the boxes', () => {
  /** the notes box on the page of player 2, with or without the cockpit */
  function notesWith(cockpit: 'none' | 'on' | 'off') {
    const env = featureContext();
    env.ctx.players.apply(world, [obs(2, 'Bert')], 'visit');
    env.ctx.notes.setPlayerText(playerId(2), 'stark', 'Bert');
    if (cockpit !== 'none') playersFeature.setup(env.ctx);
    if (cockpit === 'off') void env.ctx.settings.of(COCKPIT_SETTING).set(false);
    notesFeature.setup(env.ctx);
    env.menu('notes');
    const notes = env.boxes.get('notes') as NonNullable<ReturnType<typeof env.boxes.get>>;
    (notes.root.querySelector('ul.rows li') as HTMLElement).click();
    const links = () =>
      [...notes.root.querySelectorAll('.main p:first-child a')].map((a) => [
        a.textContent?.trim(),
        a.getAttribute('href'),
        a.getAttribute('target'),
      ]);
    return { ...env, notes, links };
  }

  it('without the cockpit the name stays the external link, without an icon', () => {
    expect(notesWith('none').links()).toEqual([['Bert', 'https://foestats.com/de/de20/players/2', '_blank']]);
  });

  it('switched off, the name is the external link as before', async () => {
    const { links, notes } = notesWith('off');
    await Promise.resolve();
    notes.box.update();
    expect(links()).toEqual([['Bert', 'https://foestats.com/de/de20/players/2', '_blank']]);
  });

  it('with the cockpit on, the name opens the player there and the icon beside it the external page', () => {
    const { links, notes, boxes } = notesWith('on');
    expect(links()).toEqual([
      ['Bert', '#', null],
      ['', 'https://foestats.com/de/de20/players/2', '_blank'],
    ]);
    notes.follow('Bert');
    const cockpit = boxes.get('players') as NonNullable<ReturnType<typeof boxes.get>>;
    expect(cockpit.box.isOpen).toBe(true);
    expect(
      [...cockpit.root.querySelectorAll('.tabs:not(.pl-sub-tabs) button')].map((b) => b.textContent?.trim()),
    ).toEqual(['Suche', 'Bert']);
  });

  it('the owner line of the great building boxes carries what opens the owner only while the lookups offer it', () => {
    const open = vi.fn();
    expect(ownerVm(playerLookups(), playerId(2), 'Bert').ownerOpen).toBeUndefined();
    const vm = ownerVm(playerLookups({ playerOpen: () => open }), playerId(2), 'Bert');
    vm.ownerOpen?.();
    expect(open).toHaveBeenCalledOnce();
  });
});
