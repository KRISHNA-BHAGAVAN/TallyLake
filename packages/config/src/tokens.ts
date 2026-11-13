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

  // Secondary (30%)
  bgSecondary: '#F3F4F6',
  borderSubtle: '#E5E7EB',

  // Brand Accent & Tint
  brandPrimary: '#0052FF',
  brandSoft: '#EEF3FF',

  // Text Colors
  textPrimary: '#0A0B0D',
  textSecondary: '#5B616E',
  textMuted: '#9CA3AF',
  textInverse: '#FFFFFF',

  // Credit / You Got (Green)
  statusCredit: '#008A4B',
  statusCreditSoft: '#E6F4EA',

  // Debit / You Gave (Red)
  statusDebit: '#D92D20',
  statusDebitSoft: '#FEE4E2',

  // Warning / Sync / Pending (Amber)
  statusWarning: '#D97706',
  statusWarningSoft: '#FEF3C7',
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

export const typography = {
  headingLarge: {
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
  },
  headingMedium: {
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 26,
  },
  headingSmall: {
    fontSize: 16,
    fontWeight: '600' as const,
    lineHeight: 22,
  },
  bodyLarge: {
    fontSize: 16,
    fontWeight: '400' as const,
    lineHeight: 22,
  },
  bodyMedium: {
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 20,
  },
  bodySmall: {
    fontSize: 12,
    fontWeight: '400' as const,
    lineHeight: 16,
  },
  caption: {
    fontSize: 11,
    fontWeight: '500' as const,
    lineHeight: 14,
  },
  amountLarge: {
    fontSize: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  amountMedium: {
    fontSize: 18,
    fontWeight: '700' as const,
  },
} as const;
