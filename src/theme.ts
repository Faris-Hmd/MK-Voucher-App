import { StyleSheet } from 'react-native';

export type ThemeMode = 'dark' | 'light';

export type ColorPalette = {
  background: string;
  foreground: string;
  cardBg: string;
  cardBgElevated: string;
  headerBg: string;
  modalBg: string;
  modalOverlay: string;
  glassBorder: string;
  glassBorderStrong: string;
  inputBg: string;
  textMuted: string;
  textDim: string;
  secondary: string;

  // Primary — Vibrant Cobalt Blue
  primary: string;
  primaryHover: string;
  primaryActive: string;
  primaryText: string;
  primaryBgSubtle: string;
  primaryBorderSubtle: string;

  // Success — Emerald Green
  success: string;
  successHover: string;
  successText: string;
  successBgSubtle: string;
  successBorderSubtle: string;
  accent: string;

  // Danger — Crimson Red
  danger: string;
  dangerHover: string;
  dangerText: string;
  dangerBgSubtle: string;
  dangerBorderSubtle: string;

  // Warning — Amber
  warning: string;
  warningHover: string;
  warningText: string;
  warningBgSubtle: string;
  warningBorderSubtle: string;

  // Neutral buttons
  slateBtnBg: string;
  white: string;
  black: string;
};

// ─── Single Source of Truth: Font Size Scale (mirrors mikman-app theme.css) ───
export const fontSizes = {
  micro: 7.5,
  '3xs': 10,
  '2xs': 11,
  xs: 12,
  sm: 13,
  base: 14,
  md: 15,
  lg: 16,
  xl: 18,
  '2xl': 21,
  '3xl': 26,
} as const;

export type FontSizes = typeof fontSizes;

// ─── Typography Presets (Single Source of Truth for Font Family + Android Padding) ───
// English uses Nunito (matching mikman-app); Arabic text automatically switches to Cairo in index.ts.
export const fonts = {
  regular: { fontFamily: 'Nunito-Regular', includeFontPadding: false },
  medium: { fontFamily: 'Nunito-Medium', includeFontPadding: false },
  semibold: { fontFamily: 'Nunito-SemiBold', includeFontPadding: false },
  bold: { fontFamily: 'Nunito-Bold', includeFontPadding: false },
  extrabold: { fontFamily: 'Nunito-ExtraBold', includeFontPadding: false },
  mono: { fontFamily: 'monospace', includeFontPadding: false },
} as const;

export const arabicFonts = {
  regular: { fontFamily: 'Cairo-Regular', includeFontPadding: false },
  medium: { fontFamily: 'Cairo-Medium', includeFontPadding: false },
  semibold: { fontFamily: 'Cairo-SemiBold', includeFontPadding: false },
  bold: { fontFamily: 'Cairo-Bold', includeFontPadding: false },
  extrabold: { fontFamily: 'Cairo-ExtraBold', includeFontPadding: false },
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
} as const;

export const radii = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  '2xl': 14,
  '3xl': 16,
  pill: 999,
} as const;

export const darkColors: ColorPalette = {
  background: '#121214',
  foreground: '#f4f4f5',
  cardBg: '#1a1a1d',
  cardBgElevated: '#1e1e22',
  headerBg: '#121214',
  modalBg: '#18181b',
  modalOverlay: 'rgba(0, 0, 0, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.09)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.16)',
  inputBg: '#202024',
  textMuted: '#9ca3af',
  textDim: '#71717a',
  secondary: 'rgba(255, 255, 255, 0.06)',

  primary: '#3b82f6',
  primaryHover: '#2563eb',
  primaryActive: '#1d4ed8',
  primaryText: '#60a5fa',
  primaryBgSubtle: 'rgba(59, 130, 246, 0.2)',
  primaryBorderSubtle: 'rgba(59, 130, 246, 0.45)',

  success: '#10b981',
  successHover: '#059669',
  successText: '#22c55e',
  successBgSubtle: 'rgba(16, 185, 129, 0.14)',
  successBorderSubtle: 'rgba(16, 185, 129, 0.35)',
  accent: '#10b981',

  danger: '#ef4444',
  dangerHover: '#dc2626',
  dangerText: '#ef4444',
  dangerBgSubtle: 'rgba(239, 68, 68, 0.14)',
  dangerBorderSubtle: 'rgba(239, 68, 68, 0.35)',

  warning: '#f59e0b',
  warningHover: '#d97706',
  warningText: '#f59e0b',
  warningBgSubtle: 'rgba(245, 158, 11, 0.14)',
  warningBorderSubtle: 'rgba(245, 158, 11, 0.35)',

  slateBtnBg: '#27272a',
  white: '#ffffff',
  black: '#000000',
};

export const lightColors: ColorPalette = {
  background: '#f8fafc',
  foreground: '#0f172a',
  cardBg: '#ffffff',
  cardBgElevated: '#f1f5f9',
  headerBg: '#f8fafc',
  modalBg: '#ffffff',
  modalOverlay: 'rgba(15, 23, 42, 0.6)',
  glassBorder: 'rgba(148, 163, 184, 0.24)',
  glassBorderStrong: 'rgba(148, 163, 184, 0.4)',
  inputBg: '#f1f5f9',
  textMuted: '#64748b',
  textDim: '#94a3b8',
  secondary: 'rgba(241, 245, 249, 0.9)',

  primary: '#3b82f6',
  primaryHover: '#2563eb',
  primaryActive: '#1d4ed8',
  primaryText: '#3b82f6',
  primaryBgSubtle: '#dbeafe',
  primaryBorderSubtle: '#93c5fd',

  success: '#15803d',
  successHover: '#166534',
  successText: '#15803d',
  successBgSubtle: '#dcfce7',
  successBorderSubtle: '#86efac',
  accent: '#15803d',

  danger: '#b91c1c',
  dangerHover: '#991b1b',
  dangerText: '#b91c1c',
  dangerBgSubtle: '#fee2e2',
  dangerBorderSubtle: '#fca5a5',

  warning: '#b45309',
  warningHover: '#92400e',
  warningText: '#b45309',
  warningBgSubtle: '#fef3c7',
  warningBorderSubtle: '#fcd34d',

  slateBtnBg: '#27272a',
  white: '#ffffff',
  black: '#000000',
};

export const createStyles = (c: ColorPalette) =>
  StyleSheet.create({
    flex1: {
      flex: 1,
    },
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    content: {
      padding: 14,
      flex: 1,
    },
    title: {
      fontSize: fontSizes['2xl'],
      color: c.foreground,
      marginBottom: spacing.md,
      ...fonts.extrabold,
    },
    card: {
      backgroundColor: c.cardBg,
      borderRadius: radii['2xl'],
      padding: 14,
      borderWidth: 1,
      borderColor: c.glassBorder,
      marginBottom: spacing.md,
    },
    label: {
      color: c.textMuted,
      fontSize: fontSizes.xs,
      marginBottom: 6,
      ...fonts.semibold,
    },
    input: {
      backgroundColor: c.inputBg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      borderRadius: radii.lg,
      color: c.foreground,
      paddingVertical: 11,
      paddingHorizontal: 13,
      fontSize: fontSizes.base,
      marginBottom: spacing.md,
      ...fonts.regular,
    },
    button: {
      backgroundColor: c.primary,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 7,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonText: {
      color: c.white,
      fontSize: fontSizes.sm,
      letterSpacing: 0.15,
      ...fonts.bold,
    },
    buttonSlate: {
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorderStrong,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 7,
    },
    buttonSlateText: {
      color: c.foreground,
      fontSize: fontSizes.sm,
      letterSpacing: 0.15,
      ...fonts.bold,
    },
    buttonSuccess: {
      backgroundColor: c.success,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 7,
    },
    buttonDanger: {
      backgroundColor: c.danger,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 7,
    },
  });
