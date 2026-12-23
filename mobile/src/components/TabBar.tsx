import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScheme } from '../scheme';
import { colors, fonts } from '../theme';

// Minimal shape of the props expo-router's <Tabs tabBar> passes in.
type TabBarProps = {
  state: { index: number; routes: { key: string; name: string; params?: object }[] };
  descriptors: Record<string, { options: { title?: string; tabBarIcon?: (p: { focused: boolean; color: string; size: number }) => ReactNode } }>;
  navigation: {
    emit: (e: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented: boolean };
    navigate: (name: string, params?: object) => void;
  };
};

// Floating rounded tab bar, modelled on Expo Go: the current tab sits in a soft pill and
// takes the coral accent.
export function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  useScheme();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom - 6, 12), alignItems: 'center' }}>
      <View
        style={{
          flexDirection: 'row',
          width: '88%',
          maxWidth: 440,
          height: 68,
          padding: 6,
          borderRadius: 34,
          backgroundColor: colors.tabBar,
          borderWidth: 1,
          borderColor: colors.line,
          boxShadow: `0 8px 28px ${colors.shadow}`,
        }}
      >
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const { options } = descriptors[route.key];
          const label = options.title ?? route.name;
          const color = focused ? colors.coral : colors.text;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
              }}
              style={({ pressed }) => ({
                flex: 1,
                borderRadius: 28,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: focused ? colors.tabActive : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {options.tabBarIcon?.({ focused, color, size: 24 })}
              <Text numberOfLines={1} style={{ fontFamily: focused ? fonts.semibold : fonts.medium, fontSize: 12, color }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
