import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  darkColors,
  lightColors,
  createStyles,
  fontSizes,
  ColorPalette,
  FontSizes,
  ThemeMode,
} from './theme';

type ThemeContextType = {
  mode: ThemeMode;
  colors: ColorPalette;
  fontSizes: FontSizes;
  styles: ReturnType<typeof createStyles>;
  toggleTheme: () => void;
};

const defaultStyles = createStyles(darkColors);

const ThemeContext = createContext<ThemeContextType>({
  mode: 'dark',
  colors: darkColors,
  fontSizes,
  styles: defaultStyles,
  toggleTheme: () => {},
});

const THEME_KEY = '@theme_mode';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('dark');
  const userToggledRef = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_KEY)
      .then((saved) => {
        if (!active || userToggledRef.current) return;
        if (saved === 'light' || saved === 'dark') setMode(saved);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    userToggledRef.current = true;
    setMode((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const colors = mode === 'dark' ? darkColors : lightColors;
  const styles = useMemo(() => createStyles(colors), [colors]);

  const value = useMemo(
    () => ({ mode, colors, fontSizes, styles, toggleTheme }),
    [mode, colors, styles, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/**
 * Memoizes a component's StyleSheet against the active theme palette and mode.
 * Pass a stable module-level factory: `const s = useThemedStyles(makeStyles);`
 */
export function useThemedStyles<T>(
  factory: (colors: ColorPalette, mode: ThemeMode) => T
): T {
  const { colors, mode } = useTheme();
  return useMemo(() => factory(colors, mode), [factory, colors, mode]);
}
