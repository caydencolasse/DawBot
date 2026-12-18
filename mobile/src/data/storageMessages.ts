import type { PersistStatus } from './persist';

// Text for the storage notice. Kept free of React Native so scripts/check-persist.mjs can test it.
// `readOnly` matches !canSave(status) (checked in scripts/check-persist.mjs): the notice means the app refuses changes, so nothing typed or tapped is silently dropped later.
export function storageMessage(s: PersistStatus): { title: string; body: string; dismissable: boolean; retry: boolean; readOnly: boolean } | null {
  switch (s.kind) {
    case 'ok':
    case 'waiting': // resolves within moments; changes are refused meanwhile
      return null;
    case 'recovered':
      return { title: "Couldn't read your saved data", body: 'A copy was kept on this device and DAWbot started fresh.', dismissable: true, retry: false, readOnly: false };
    case 'partial':
      return {
        title: `${s.dropped} saved ${s.dropped === 1 ? 'item' : 'items'} couldn't be loaded`,
        body: 'A full copy of your saved data was kept on this device. Everything else loaded.',
        dismissable: true,
        retry: false,
        readOnly: false,
      };
    case 'saveFailed':
      return { title: "Changes aren't being saved", body: 'The last save failed. DAWbot tries again when something changes.', dismissable: false, retry: true, readOnly: false };
    case 'newer':
      return { title: 'Saved by a newer DAWbot', body: 'Update the app to use your data. Until then DAWbot is read-only here.', dismissable: false, retry: false, readOnly: true };
    case 'readOnly':
      return {
        title: 'DAWbot is read-only',
        body: "This device's storage can't be used safely right now, so your saved data is left untouched and changes are turned off.",
        dismissable: false,
        retry: false,
        readOnly: true,
      };
    case 'otherTab':
      return {
        title: 'DAWbot is open in another tab',
        body: 'This tab is read-only so the tabs can’t overwrite each other. Close the other tab, then reload this one to make changes.',
        dismissable: false,
        retry: false,
        readOnly: true,
      };
    case 'noTabLock':
      return {
        title: 'This tab is read-only',
        body: "This browser can't stop two DAWbot tabs from overwriting each other, so changes are turned off here.",
        dismissable: false,
        retry: false,
        readOnly: true,
      };
  }
}

// Shown over every screen while a web tab waits to learn whether it may save. Taps are blocked meanwhile, and
// nothing tried during the wait is queued or applied later.
export const PENDING_MESSAGE = 'Checking for other DAWbot tabs…';
