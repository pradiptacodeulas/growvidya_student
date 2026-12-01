import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Palette, ThemeType, ThemeColors } from '../constants/theme';

const THEME_STORAGE_KEY = '@student_theme_mode';

interface ThemeContextType {
  theme: ThemeType;
  colors: ThemeColors;
  isDark: boolean;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeType) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Default theme is strictly 'light'
  const [theme, setTheme] = useState<ThemeType>('light');
  const themeRef = useRef<ThemeType>('light');

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  // 2. Load persisted theme on app boot
  useEffect(() => {
    let isMounted = true;
    const loadStoredTheme = async () => {
      try {
        const storedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (isMounted && (storedTheme === 'dark' || storedTheme === 'light')) {
          themeRef.current = storedTheme;
          setTheme(storedTheme);
        }
      } catch (e) {
        console.warn('Failed to load persisted theme mode:', e);
      }
    };

    loadStoredTheme();
    return () => {
      isMounted = false;
    };
  }, []);

  // 3. Persist on toggle (side-effect kept outside React state updater)
  const toggleTheme = useCallback(() => {
    const next: ThemeType = themeRef.current === 'light' ? 'dark' : 'light';
    themeRef.current = next;
    setTheme(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch((e) => {
      console.warn('Failed to persist theme mode:', e);
    });
  }, []);

  // 4. Persist on explicit mode change
  const setThemeMode = useCallback((mode: ThemeType) => {
    themeRef.current = mode;
    setTheme(mode);
    AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch((e) => {
      console.warn('Failed to persist theme mode:', e);
    });
  }, []);

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      theme,
      colors: Palette[theme],
      isDark: theme === 'dark',
      toggleTheme,
      setThemeMode,
    }),
    [theme, toggleTheme, setThemeMode]
  );

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
