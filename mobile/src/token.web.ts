const KEY = 'dawbot.token';
export const readToken = async () => localStorage.getItem(KEY);
export const writeToken = async (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));
