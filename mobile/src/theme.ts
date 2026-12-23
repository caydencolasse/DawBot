// Design tokens shared with the DAWbot plugin UI. The app follows the phone's light or
// dark setting (or the choice in Profile → Appearance). Layout is modelled on Expo Go:
// big titles, small caps section labels, soft grey rows, coral instead of blue.
import { Appearance } from 'react-native';

const dark = {
  bg: '#161618',
  sheet: '#1D1D21',
  card: '#222226',
  raised: '#2C2C31',
  line: 'rgba(255,255,255,0.07)',
  lineStrong: 'rgba(255,255,255,0.12)',
  text: '#F2F2F3',
  text2: '#A9A9B0',
  text3: '#85858B',
  off: '#4A4A52',
  chipText: '#D4D4D8',
  coral: '#F4613F',
  coralText: '#FF8A70',
  coralBg: '#3A2520',
  coralMuted: '#D9B3A8',
  onCoral: '#141416',
  onCoralIcon: '#FFFFFF',
  green: '#4CC38A',
  greenBg: '#1C2E25',
  greenMuted: '#BFE8D2',
  red: '#FF7A7E',
  redBg: '#3A1F22',
  redMuted: '#F0D3D4',
  onRed: '#2A1214',
  dim: 'rgba(8,8,10,0.62)',
  piano: '#F4F3F1',
  pianoLine: '#C9C7C2',
  pianoBlack: '#141416',
  tabBar: 'rgba(36,36,40,0.97)',
  tabActive: 'rgba(255,255,255,0.09)',
  shadow: 'rgba(0,0,0,0.45)',
};

export type Palette = Record<keyof typeof dark, string>;

const light: Palette = {
  bg: '#FFFFFF',
  sheet: '#F7F7F9',
  card: '#F2F2F5',
  raised: '#E6E6EB',
  line: 'rgba(0,0,0,0.06)',
  lineStrong: 'rgba(0,0,0,0.12)',
  text: '#0B0B0C',
  text2: '#6B6B73',
  text3: '#8A8A91',
  off: '#C7C7CD',
  chipText: '#3A3A40',
  coral: '#F4613F',
  coralText: '#C2391D',
  coralBg: '#FDE8E2',
  coralMuted: '#8A3A28',
  onCoral: '#141416',
  onCoralIcon: '#FFFFFF',
  green: '#1E8F5A',
  greenBg: '#E2F4EA',
  greenMuted: '#1D5C3D',
  red: '#D3363E',
  redBg: '#FBE4E5',
  redMuted: '#7A1E22',
  onRed: '#FFFFFF',
  dim: 'rgba(0,0,0,0.35)',
  piano: '#FFFFFF',
  pianoLine: '#D5D3CE',
  pianoBlack: '#1B1B1E',
  tabBar: 'rgba(255,255,255,0.97)',
  tabActive: 'rgba(0,0,0,0.06)',
  shadow: 'rgba(0,0,0,0.12)',
};

export type Scheme = 'light' | 'dark';

// `colors` and `type` are swapped in place by applyScheme, so every component that reads
// them while rendering picks up the active scheme.
export const colors: Palette = { ...dark };
let current: Scheme = 'dark';

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  brand: 'DMSans_600SemiBold',
} as const;

export const radius = { sm: 8, md: 12, lg: 14, xl: 16, xxl: 24, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

// Bottom padding a tab screen needs so its last row clears the floating tab bar.
export const TAB_BAR_SPACE = 120;

function makeType() {
  return {
    large: { fontFamily: fonts.semibold, fontSize: 34, lineHeight: 41, letterSpacing: -0.9, color: colors.text },
    display: { fontFamily: fonts.semibold, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, color: colors.text },
    title: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 30, letterSpacing: -0.5, color: colors.text },
    heading: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, color: colors.text },
    section: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.text },
    label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, letterSpacing: 0.6, color: colors.text2 },
    body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text },
    bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
    sub: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text2 },
    small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text2 },
    muted: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.text3 },
    eyebrow: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.coralText },
  };
}

export const type = makeType();

export function applyScheme(scheme: Scheme) {
  if (scheme === current && colors.bg === (scheme === 'light' ? light.bg : dark.bg)) return;
  current = scheme;
  Object.assign(colors, scheme === 'light' ? light : dark);
  Object.assign(type, makeType());
}

export function activeScheme(): Scheme {
  return current;
}

applyScheme(Appearance.getColorScheme() === 'light' ? 'light' : 'dark');
