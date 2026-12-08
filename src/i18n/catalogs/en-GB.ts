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
    deleteBody: 'Your profile, friends and private data will be deleted. Your shared game entries will be anonymised. This cannot be undone.',
  },
  participants: { organizer: 'Organiser' },
};
