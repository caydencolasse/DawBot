import type { PersistStatus } from './persist';

// Text for the storage notice. Kept free of React Native so scripts/check-persist.mjs can test it.
export function storageMessage(s: PersistStatus): { title: string; body: string; dismissable: boolean; retry: boolean } | null {
  switch (s.kind) {
    case 'ok':
      return null;
    case 'recovered':
      return { title: "Couldn't read your saved data", body: 'A copy was kept on this device and DAWbot started fresh.', dismissable: true, retry: false };
    case 'partial':
      return {
        title: `${s.dropped} saved ${s.dropped === 1 ? 'item' : 'items'} couldn't be loaded`,
        body: 'A full copy of your saved data was kept on this device. Everything else loaded.',
        dismissable: true,
        retry: false,
      };
    case 'newer':
      return { title: 'Saved by a newer DAWbot', body: "Update the app to see your data. Changes you make now won't be saved.", dismissable: false, retry: false };
    case 'readOnly':
      return {
        title: "Changes won't be saved",
        body: "DAWbot can't use this device's storage right now, so your saved data is left untouched.",
        dismissable: false,
        retry: false,
      };
    case 'saveFailed':
      return { title: "Changes aren't being saved", body: 'The last save failed. DAWbot tries again when something changes.', dismissable: false, retry: true };
  }
}
