// The key that identifies this phone to the DAWbot server, kept in the phone's secure storage (web: token.web.ts).
import * as SecureStore from 'expo-secure-store';

const KEY = 'dawbot.token';
export const readToken = () => SecureStore.getItemAsync(KEY);
export const writeToken = (t: string | null) => (t ? SecureStore.setItemAsync(KEY, t) : SecureStore.deleteItemAsync(KEY));
