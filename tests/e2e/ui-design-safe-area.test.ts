import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { colors, typography, spacing, radii } from '../../packages/config/src/tokens';

describe('Tier 1: F22 — Dynamic Android Safe Area Insets & Layout Invariants', () => {
  const rootLayoutPath = resolve(process.cwd(), 'apps/mobile/src/app/_layout.tsx');
  const tabsLayoutPath = resolve(process.cwd(), 'apps/mobile/src/app/(tabs)/_layout.tsx');

  it('verifies RootLayout wraps the entire app tree with SafeAreaProvider', () => {
    assert.ok(existsSync(rootLayoutPath), 'Root layout file must exist');
    const content = readFileSync(rootLayoutPath, 'utf8');

    // Must import SafeAreaProvider from react-native-safe-area-context
    assert.match(
      content,
      /import\s+.*SafeAreaProvider.*from\s+['"]react-native-safe-area-context['"]/,
      'Must import SafeAreaProvider from react-native-safe-area-context'
    );
    // Must wrap JSX with <SafeAreaProvider>
    assert.match(content, /<SafeAreaProvider>/, 'Must include <SafeAreaProvider> wrapper');
    assert.match(content, /<\/SafeAreaProvider>/, 'Must include </SafeAreaProvider> closing tag');
  });

  it('verifies RootLayout configures StatusBar style to prevent status bar invisiblity and enables translucent edge-to-edge', () => {
    const content = readFileSync(rootLayoutPath, 'utf8');
    assert.match(
      content,
      /<StatusBar[\s\S]*?style=['"](dark|auto)['"][\s\S]*?\/>/,
      'Must configure StatusBar with explicit style'
    );
    assert.match(
      content,
      /<StatusBar[\s\S]*?translucent[\s\S]*?\/>/,
      'Must configure StatusBar with translucent prop'
    );
  });

  it('verifies TabsLayout accommodates Android bottom navigation bar with adequate tab bar height', () => {
    assert.ok(existsSync(tabsLayoutPath), 'Tabs layout file must exist');
    const content = readFileSync(tabsLayoutPath, 'utf8');

    // Tab bar must have height >= 56 to avoid overlapping system navigation bar
    const heightMatch = content.match(/height:\s*(\d+)/);
    assert.ok(heightMatch, 'Tab bar height must be explicitly configured');
    const height = parseInt(heightMatch[1], 10);
    assert.ok(
      height >= 56,
      `Tab bar height ${height} must be >= 56 to prevent bottom navigation overlap`
    );
  });

  it('verifies TabsLayout includes vertical padding for safe touch targets', () => {
    const content = readFileSync(tabsLayoutPath, 'utf8');
    assert.match(
      content,
      /paddingBottom:\s*(\d+|Math\.max|.*insets)/,
      'Must configure paddingBottom on tab bar'
    );
    assert.match(content, /paddingTop:\s*\d+/, 'Must configure paddingTop on tab bar');
  });

  it('verifies screen headers or tabs disable default conflicting headers', () => {
    const content = readFileSync(tabsLayoutPath, 'utf8');
    assert.match(
      content,
      /headerShown:\s*false/,
      'Must set headerShown: false to prevent double header clipping'
    );
  });

  it('verifies app.json configures androidStatusBar and androidNavigationBar for edge-to-edge layout', () => {
    const appJsonPath = resolve(process.cwd(), 'apps/mobile/app.json');
    assert.ok(existsSync(appJsonPath), 'app.json must exist');
    const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));
    assert.ok(appJson.expo.androidStatusBar, 'Must configure androidStatusBar');
    assert.equal(
      appJson.expo.androidStatusBar.translucent,
      true,
      'androidStatusBar must be translucent'
    );
    assert.ok(appJson.expo.androidNavigationBar, 'Must configure androidNavigationBar');
    const validNavVisibility = ['leanback', 'immersive', 'sticky-immersive', undefined];
    assert.ok(
      validNavVisibility.includes(appJson.expo.androidNavigationBar.visible),
      `androidNavigationBar.visible must be one of ${JSON.stringify(validNavVisibility)}`
    );
  });

  it('verifies TabsLayout hides tab bar on child detail and form routes', () => {
    const content = readFileSync(tabsLayoutPath, 'utf8');
    assert.match(
      content,
      /tabBarStyle:\s*\{\s*display:\s*['"]none['"]\s*\}/,
      'Child routes must hide bottom tab bar'
    );
  });
});

describe('Tier 1: F23 — Segoe UI Typography Hierarchy & Standard Mobile Scale', () => {
  it('enforces that caption typography has a minimum legible font size (>= 12px)', () => {
    assert.ok(
      typography.caption.fontSize >= 12,
      `Caption fontSize (${typography.caption.fontSize}) must be >= 12px for mobile legibility`
    );
  });

  it('verifies that Segoe UI fontFamily is specified on design tokens', () => {
    assert.equal(typography.headingLarge.fontFamily, 'Segoe UI');
    assert.equal(typography.bodyMedium.fontFamily, 'Segoe UI');
    assert.equal(typography.caption.fontFamily, 'Segoe UI');
  });

  it('verifies TrueType Segoe UI font assets exist in assets/fonts/', () => {
    const fontsDir = resolve(process.cwd(), 'apps/mobile/assets/fonts');
    assert.ok(
      existsSync(resolve(fontsDir, 'SegoeUI-Regular.ttf')),
      'SegoeUI-Regular.ttf must exist'
    );
    assert.ok(
      existsSync(resolve(fontsDir, 'SegoeUI-SemiBold.ttf')),
      'SegoeUI-SemiBold.ttf must exist'
    );
    assert.ok(existsSync(resolve(fontsDir, 'SegoeUI-Bold.ttf')), 'SegoeUI-Bold.ttf must exist');
  });

  it('enforces that body typography scales from small (>= 12px) to large (>= 16px)', () => {
    assert.ok(typography.bodySmall.fontSize >= 12, 'bodySmall must be >= 12px');
    assert.ok(typography.bodyMedium.fontSize >= 14, 'bodyMedium must be >= 14px');
    assert.ok(typography.bodyLarge.fontSize >= 16, 'bodyLarge must be >= 16px');
    assert.ok(
      typography.bodySmall.fontSize < typography.bodyMedium.fontSize,
      'bodySmall must be smaller than bodyMedium'
    );
    assert.ok(
      typography.bodyMedium.fontSize < typography.bodyLarge.fontSize,
      'bodyMedium must be smaller than bodyLarge'
    );
  });

  it('enforces that heading typography provides clear progressive hierarchy (small < medium < large)', () => {
    assert.ok(typography.headingSmall.fontSize >= 16, 'headingSmall must be >= 16px');
    assert.ok(typography.headingMedium.fontSize >= 20, 'headingMedium must be >= 20px');
    assert.ok(typography.headingLarge.fontSize >= 24, 'headingLarge must be >= 24px');
    assert.ok(
      typography.headingSmall.fontSize < typography.headingMedium.fontSize,
      'headingSmall must be smaller than headingMedium'
    );
    assert.ok(
      typography.headingMedium.fontSize < typography.headingLarge.fontSize,
      'headingMedium must be smaller than headingLarge'
    );
  });

  it('enforces that amount typography provides high-prominence sizing (amountLarge >= 24px)', () => {
    assert.ok(
      typography.amountLarge.fontSize >= 24,
      'amountLarge must be >= 24px for quick reading'
    );
    assert.ok(typography.amountMedium.fontSize >= 18, 'amountMedium must be >= 18px');
    assert.equal(
      typography.amountLarge.fontWeight,
      '800',
      'amountLarge must have bold emphasis (800)'
    );
  });

  it('enforces that all typography styles define proportional line heights to avoid text clipping', () => {
    const textStyles = [
      typography.headingLarge,
      typography.headingMedium,
      typography.headingSmall,
      typography.bodyLarge,
      typography.bodyMedium,
      typography.bodySmall,
      typography.caption,
    ];

    for (const style of textStyles) {
      assert.ok(style.lineHeight, 'Line height must be defined');
      assert.ok(
        style.lineHeight >= style.fontSize,
        `Line height (${style.lineHeight}) must be >= font size (${style.fontSize}) to prevent vertical clipping`
      );
    }
  });
});

describe('Tier 1: F24 — Strict Red/Green Semantic Color Isolation', () => {
  // Helper to determine if a hex color is predominantly green or red
  function isGreenHex(hex: string): boolean {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return g > r * 1.3 && g > b * 1.3 && g > 60;
  }

  function isRedHex(hex: string): boolean {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return r > g * 1.5 && r > b * 1.5 && r > 80;
  }

  it('isolates green hues strictly to credit / payment received (statusCredit) tokens', () => {
    const creditTokens = [colors.statusCredit, colors.statusCreditDark];
    for (const hex of creditTokens) {
      assert.ok(isGreenHex(hex), `Credit token ${hex} must be green`);
    }
  });

  it('isolates red hues strictly to debit / payment given (statusDebit) tokens', () => {
    const debitTokens = [colors.statusDebit, colors.statusDebitDark];
    for (const hex of debitTokens) {
      assert.ok(isRedHex(hex), `Debit token ${hex} must be red`);
    }
  });

  it('verifies that brand colors (brandPrimary, brandDark) do NOT use green or red hues', () => {
    assert.ok(!isGreenHex(colors.brandPrimary), 'brandPrimary must not be green');
    assert.ok(!isRedHex(colors.brandPrimary), 'brandPrimary must not be red');
    assert.ok(!isGreenHex(colors.brandDark), 'brandDark must not be green');
    assert.ok(!isRedHex(colors.brandDark), 'brandDark must not be red');
  });

  it('verifies that canvas and background surfaces do NOT contain red or green tints', () => {
    const surfaces = [colors.bgPrimary, colors.bgCanvas, colors.bgSecondary, colors.bgCard];
    for (const surf of surfaces) {
      assert.ok(!isGreenHex(surf), `Surface ${surf} must not be green`);
      assert.ok(!isRedHex(surf), `Surface ${surf} must not be red`);
    }
  });

  it('verifies that text palette (slate hierarchy) contains zero red or green color bleeding', () => {
    const texts = [colors.textPrimary, colors.textSecondary, colors.textMuted];
    for (const txt of texts) {
      assert.ok(!isGreenHex(txt), `Text color ${txt} must not be green`);
      assert.ok(!isRedHex(txt), `Text color ${txt} must not be red`);
    }
  });
});

describe('Tier 1: F26 — Design Token Metric Scale Integrity', () => {
  it('enforces spacing tokens follow an 8-point / 4-point harmonic grid', () => {
    assert.equal(spacing.xs, 4);
    assert.equal(spacing.sm, 8);
    assert.equal(spacing.md, 12);
    assert.equal(spacing.lg, 16);
    assert.equal(spacing.xl, 20);
    assert.equal(spacing.xxl, 24);
    assert.equal(spacing.xxxl, 32);
  });

  it('enforces corner radii tokens provide standard rounded mobile cards and buttons', () => {
    assert.ok(radii.sm >= 4);
    assert.ok(radii.md >= 8);
    assert.ok(radii.lg >= 12);
    assert.equal(radii.full, 9999);
  });
});
