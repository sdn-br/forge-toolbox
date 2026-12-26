import { html } from 'lit-html';
import type { Feature } from '../../core/feature';
import { t } from '../../core/texts';
import { icons } from '../../ui/icons';
import { selectionList } from '../../ui/selection-list';
import { buildingSearch } from '../shared/building-search';

const ID = 'buildingSearch';

/**
 * Box "Gebäudesuche": one field that suggests the names and products of the buildings in the own city, and the selection of
 * the own city below it. A picked name or product adds all its buildings to the selection and empties the field; the arrows in the game
 * show the selection. The city map shows and changes the same selection.
 */
export const buildingSearchFeature: Feature = {
  id: ID,
  setup(ctx) {
    const { field, toggle } = buildingSearch(ctx, {
      placeholder: () => t('buildingSearch.placeholder'),
      update: () => box.update(),
      inline: true,
    });
    const box = ctx.createBox({
      id: ID,
      title: () => t('buildingSearch.title'),
      width: 300,
      render: () => {
        if (!ctx.cities.own()) return html`<p class="muted">${t('cityMap.noCity')}</p>`;
        return html`${field.render()}${toggle()}${selectionList(ctx.selection)}`;
      },
    });
    ctx.bus.on('selection.changed', () => box.update());
    ctx.bus.on('city.ownChanged', () => box.update());
    ctx.bus.on('catalog.updated', () => box.update());
    ctx.bus.on('assets.loaded', () => box.update());
    ctx.menu.add({
      id: ID,
      icon: icons.buildingSearch,
      label: () => t('buildingSearch.menu'),
      action: () => {
        box.toggle();
        // ready to type once the box opens (Nutzer, 2026-11-16)
        if (box.isOpen) field.focus();
      },
    });
  },
};
