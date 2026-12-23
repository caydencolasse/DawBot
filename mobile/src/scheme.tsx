import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useStore } from './store';
import { applyScheme, type Scheme } from './theme';

const SchemeContext = createContext<Scheme>('dark');

// Picks light or dark from Profile → Appearance (or the phone's setting when that is
// "System") and swaps the shared colour tokens before anything below renders.
export function SchemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { appearance } = useStore();
  const scheme: Scheme = appearance === 'system' ? (system === 'light' ? 'light' : 'dark') : appearance;
  applyScheme(scheme);
  return <SchemeContext.Provider value={scheme}>{children}</SchemeContext.Provider>;
}

export function useScheme() {
  return useContext(SchemeContext);
}
