/**
 * Tally Lake Design Tokens & Color Presets
 * Exact ratios:
 * • 60% Dominant: Backgrounds & canvases
 * • 30% Secondary: Surfaces & borders
 * • 10% Accent & Semantic: Actions, credit, debit, warnings
 */

export const colors = {
  // Dominant (60%)
  bgPrimary: '#FFFFFF',
  bgCanvas: '#F8FAFC',

  // Secondary (30%)
  bgSecondary: '#F1F5F9',
  bgCard: '#FFFFFF',
  borderSubtle: '#E2E8F0',
  borderLight: '#F1F5F9',

  // Brand Accent & Tint
  brandPrimary: '#0052FF',
  brandSoft: '#EFF6FF',
  brandDark: '#0040C8',

  // Text Colors (Premium Slate Palette)
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  // Credit / You Got (Green)
  statusCredit: '#16A34A',
  statusCreditSoft: '#ECFDF5',
  statusCreditDark: '#15803D',

  // Debit / You Gave (Red)
  statusDebit: '#DC2626',
  statusDebitSoft: '#FEF2F2',
  statusDebitDark: '#B91C1C',

  // Warning / Pending (Amber)
  statusWarning: '#D97706',
  statusWarningSoft: '#FFFBEB',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export const fontFamilies = {
  regular: 'SegoeUI-Regular',
  semiBold: 'SegoeUI-SemiBold',
  bold: 'SegoeUI-Bold',
  base: 'Segoe UI',
} as const;

export const typography = {
  headingLarge: {
    fontFamily: 'Segoe UI',
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
  },
  headingMedium: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 26,
  },
  headingSmall: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '600' as const,
    lineHeight: 22,
  },
  bodyLarge: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '400' as const,
    lineHeight: 22,
  },
  bodyMedium: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 20,
  },
  bodySmall: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '400' as const,
    lineHeight: 16,
  },
  caption: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '500' as const,
    lineHeight: 16,
  },
  amountLarge: {
    fontFamily: 'Segoe UI',
    fontSize: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  amountMedium: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700' as const,
  },
} as const;
