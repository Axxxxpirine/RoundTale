import type { DeepPartial } from '../merge';
import type { Catalog } from './fr-FR';

// British English: only the texts that differ from en-US.
export const enGBDiff: DeepPartial<Catalog> = {
  profile: { favoriteFormat: 'Favourite format', favoriteCommander: 'Favourite commander' },
  live: {
    inviteBody: 'Confirm your participation so this game counts towards your history and statistics.',
    organizerOnly: 'Only the organiser can change the result.',
  },
  tracker: { readOnly: 'Read-only counters · the organiser controls the table.' },
  settings: {
    adsBody: 'RoundTale requests non-personalised ads. A one-time purchase removes the banner everywhere.',
  },
  participants: { organizer: 'Organiser' },
};
