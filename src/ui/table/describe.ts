/* Moves in plain words, for the coach and the bar tab. */
import {shortName, SUIT_SYMBOL} from '../../model/cards.ts';
import type {Action} from '../../model/game.ts';

export function describeAction(action: Action): string {
  switch (action.type) {
    case 'pass':
      return 'Pass';
    case 'orderUp':
      return 'Order up' + (action.alone ? ' alone' : '');
    case 'call':
      return 'Call ' + SUIT_SYMBOL[action.suit] + (action.alone ? ' alone' : '');
    case 'discard':
      return 'Bury ' + shortName(action.card);
    case 'play':
      return 'Play ' + shortName(action.card);
  }
}
