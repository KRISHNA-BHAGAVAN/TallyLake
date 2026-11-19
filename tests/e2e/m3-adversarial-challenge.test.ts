import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

describe('Milestone M3 Adversarial Challenge: Safe Area Insets, Android Edge-to-Edge & TrueType Binaries', () => {
  const rootDir = process.cwd();

  // All 14 mobile app screens
  const ALL_14_SCREENS = [
    'apps/mobile/src/app/(auth)/login.tsx',
    'apps/mobile/src/app/(tabs)/index.tsx',
    'apps/mobile/src/app/(tabs)/customers/index.tsx',
    'apps/mobile/src/app/(tabs)/customers/create.tsx',
    'apps/mobile/src/app/(tabs)/customers/[id].tsx',
    'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx',
    'apps/mobile/src/app/(tabs)/customers/[id]/consolidated.tsx',
    'apps/mobile/src/app/(tabs)/customers/[id]/convert.tsx',
    'apps/mobile/src/app/(tabs)/invoices/index.tsx',
    'apps/mobile/src/app/(tabs)/invoices/create.tsx',
    'apps/mobile/src/app/(tabs)/invoices/[id].tsx',
    'apps/mobile/src/app/(tabs)/more/index.tsx',
    'apps/mobile/src/app/(tabs)/more/inventory.tsx',
    'apps/mobile/src/app/(tabs)/more/faq.tsx',
  ];

  describe('Adversarial Mission 1: Safe Area Insets Enforcement Across All 14 Screens', () => {
    it('verifies all 14 screens exist on the filesystem', () => {
      assert.equal(ALL_14_SCREENS.length, 14, 'Exactly 14 screens must be evaluated');
      for (const screenRelPath of ALL_14_SCREENS) {
        const fullPath = resolve(rootDir, screenRelPath);
        assert.ok(existsSync(fullPath), `Screen must exist: ${screenRelPath}`);
      }
    });

    for (const screenRelPath of ALL_14_SCREENS) {
      const screenName = screenRelPath.replace('apps/mobile/src/app/', '');

      it(`verifies screen "${screenName}" imports useSafeAreaInsets from react-native-safe-area-context`, () => {
        const content = readFileSync(resolve(rootDir, screenRelPath), 'utf8');
        assert.match(
          content,
          /import\s+.*useSafeAreaInsets.*from\s+['"]react-native-safe-area-context['"]/,
          `Screen ${screenName} must import useSafeAreaInsets`
        );
      });

      it(`verifies screen "${screenName}" invokes useSafeAreaInsets() hook`, () => {
        const content = readFileSync(resolve(rootDir, screenRelPath), 'utf8');
        assert.match(
          content,
          /useSafeAreaInsets\(\)/,
          `Screen ${screenName} must invoke useSafeAreaInsets()`
        );
      });

      it(`verifies screen "${screenName}" dynamically applies insets.top to header or top container`, () => {
        const content = readFileSync(resolve(rootDir, screenRelPath), 'utf8');
        assert.match(
          content,
          /insets\.top/,
          `Screen ${screenName} must reference insets.top to protect against status bar / camera notch overlap`
        );
        // Ensure it uses Math.max or dynamic calculation
        assert.match(
          content,
          /paddingTop:.*insets\.top/,
          `Screen ${screenName} must dynamically assign paddingTop with insets.top`
        );
      });

      it(`verifies screen "${screenName}" dynamically applies insets.bottom to scroll container or bottom action bar`, () => {
        const content = readFileSync(resolve(rootDir, screenRelPath), 'utf8');
        assert.match(
          content,
          /insets\.bottom/,
          `Screen ${screenName} must reference insets.bottom to protect against gesture bar overlap`
        );
        assert.match(
          content,
          /paddingBottom:.*insets\.bottom/,
          `Screen ${screenName} must dynamically assign paddingBottom with insets.bottom`
        );
      });

      it(`verifies screen "${screenName}" has ZERO static hardcoded top paddings for status bar (e.g. paddingTop: 40-60)`, () => {
        const content = readFileSync(resolve(rootDir, screenRelPath), 'utf8');
        // Search for static paddingTop with large constants (>= 20) in StyleSheet styles or inline
        // Except when wrapped with insets.top or dynamic expressions
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const match = line.match(/paddingTop:\s*(\d+)/);
          if (match) {
            const val = parseInt(match[1], 10);
            assert.ok(
              val < 20,
              `Screen ${screenName}:${i + 1} has static paddingTop: ${val} which violates dynamic safe area policy`
            );
          }
        }
      });
    }

    it('verifies RootLayout and TabsLayout coordinate safe area wrapping and tab bar inset dynamics', () => {
      const rootLayoutPath = resolve(rootDir, 'apps/mobile/src/app/_layout.tsx');
      const rootContent = readFileSync(rootLayoutPath, 'utf8');
      assert.match(rootContent, /<SafeAreaProvider>/, 'RootLayout must include <SafeAreaProvider>');
      assert.match(
        rootContent,
        /<StatusBar[\s\S]*?translucent[\s\S]*?\/>/,
        'RootLayout must render translucent StatusBar'
      );

      const tabsLayoutPath = resolve(rootDir, 'apps/mobile/src/app/(tabs)/_layout.tsx');
      const tabsContent = readFileSync(tabsLayoutPath, 'utf8');
      assert.match(
        tabsContent,
        /height:\s*60\s*\+\s*insets\.bottom/,
        'TabsLayout must compute dynamic tab bar height'
      );
      assert.match(
        tabsContent,
        /paddingBottom:\s*Math\.max\(insets\.bottom,\s*8\)/,
        'TabsLayout must compute dynamic tab bar paddingBottom'
      );
      assert.match(
        tabsContent,
        /tabBarStyle:\s*\{\s*display:\s*['"]none['"]\s*\}/,
        'TabsLayout must suppress tab bar on child routes'
      );
    });
  });

  describe('Adversarial Mission 2: Android Edge-to-Edge Configuration Invariants (app.json)', () => {
    const appJsonPath = resolve(rootDir, 'apps/mobile/app.json');

    it('verifies app.json exists and parses as valid JSON', () => {
      assert.ok(existsSync(appJsonPath), 'app.json must exist');
      const raw = readFileSync(appJsonPath, 'utf8');
      assert.doesNotThrow(() => JSON.parse(raw), 'app.json must be valid JSON');
    });

    it('verifies expo.androidStatusBar has translucent: true and barStyle: "dark-content"', () => {
      const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));
      const androidStatusBar = appJson.expo?.androidStatusBar;
      assert.ok(androidStatusBar, 'expo.androidStatusBar must be configured');
      assert.strictEqual(
        androidStatusBar.translucent,
        true,
        'expo.androidStatusBar.translucent MUST be strictly true'
      );
      assert.strictEqual(
        androidStatusBar.barStyle,
        'dark-content',
        'expo.androidStatusBar.barStyle MUST be "dark-content"'
      );
      assert.strictEqual(
        androidStatusBar.backgroundColor,
        '#00000000',
        'expo.androidStatusBar.backgroundColor MUST be "#00000000" (fully transparent)'
      );
    });

    it('verifies expo.androidNavigationBar is configured for dark-content on light background', () => {
      const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));
      const androidNavigationBar = appJson.expo?.androidNavigationBar;
      assert.ok(androidNavigationBar, 'expo.androidNavigationBar must be configured');
      assert.strictEqual(
        androidNavigationBar.barStyle,
        'dark-content',
        'expo.androidNavigationBar.barStyle MUST be "dark-content"'
      );
      assert.strictEqual(
        androidNavigationBar.backgroundColor,
        '#FFFFFF',
        'expo.androidNavigationBar.backgroundColor MUST be "#FFFFFF"'
      );
    });
  });

  describe('Adversarial Mission 3: TrueType Font Asset Binary Integrity & Non-Corruption Verification', () => {
    const FONTS = [
      { filename: 'SegoeUI-Regular.ttf', expectedWeight: 'Regular' },
      { filename: 'SegoeUI-SemiBold.ttf', expectedWeight: 'Semibold' },
      { filename: 'SegoeUI-Bold.ttf', expectedWeight: 'Bold' },
    ];

    const fontsDir = resolve(rootDir, 'apps/mobile/assets/fonts');

    it('verifies fonts directory exists with exactly 3 Segoe UI TrueType binaries', () => {
      assert.ok(existsSync(fontsDir), 'apps/mobile/assets/fonts directory must exist');
      const files = readdirSync(fontsDir);
      assert.ok(files.includes('SegoeUI-Regular.ttf'), 'Must contain SegoeUI-Regular.ttf');
      assert.ok(files.includes('SegoeUI-SemiBold.ttf'), 'Must contain SegoeUI-SemiBold.ttf');
      assert.ok(files.includes('SegoeUI-Bold.ttf'), 'Must contain SegoeUI-Bold.ttf');
    });

    for (const font of FONTS) {
      const fontPath = resolve(fontsDir, font.filename);

      it(`validates binary file size for "${font.filename}" (must be genuine >= 500 KB)`, () => {
        const stats = statSync(fontPath);
        assert.ok(
          stats.size >= 500000,
          `Font ${font.filename} size (${stats.size} bytes) must be >= 500 KB (not a dummy mock file)`
        );
      });

      it(`validates TrueType magic header bytes for "${font.filename}" (must equal 0x00010000)`, () => {
        const buf = readFileSync(fontPath);
        const sfntVersion = buf.readUInt32BE(0);
        assert.strictEqual(
          sfntVersion,
          0x00010000,
          `Font ${font.filename} sfntVersion must be 0x00010000 (standard TrueType 1.0)`
        );
      });

      it(`validates table directory structure and required TrueType tables for "${font.filename}"`, () => {
        const buf = readFileSync(fontPath);
        const numTables = buf.readUInt16BE(4);
        assert.ok(
          numTables >= 10,
          `Font ${font.filename} must have at least 10 tables, found ${numTables}`
        );

        const tableMap = new Map<string, { offset: number; length: number; checksum: number }>();
        for (let i = 0; i < numTables; i++) {
          const entryOffset = 12 + i * 16;
          const tag = buf.toString('ascii', entryOffset, entryOffset + 4);
          const checksum = buf.readUInt32BE(entryOffset + 4);
          const offset = buf.readUInt32BE(entryOffset + 8);
          const length = buf.readUInt32BE(entryOffset + 12);
          tableMap.set(tag, { offset, length, checksum });
        }

        // Required TrueType tables per OpenType standard
        const REQUIRED_TABLES = [
          'cmap',
          'head',
          'hhea',
          'hmtx',
          'maxp',
          'name',
          'post',
          'glyf',
          'loca',
          'OS/2',
        ];
        for (const req of REQUIRED_TABLES) {
          assert.ok(
            tableMap.has(req),
            `Font ${font.filename} must contain essential table "${req}"`
          );
        }

        // Validate 'head' table magic number: ISO/IEC 14496-22 specifies 0x5F0F3CF5 at offset 12 in 'head' table
        const headEntry = tableMap.get('head')!;
        const headMagicNumber = buf.readUInt32BE(headEntry.offset + 12);
        assert.strictEqual(
          headMagicNumber,
          0x5f0f3cf5,
          `Font ${font.filename} 'head' table magicNumber must strictly be 0x5F0F3CF5`
        );

        // Validate 'name' table contains Segoe UI (handling UTF-16BE or UTF-8 encodings)
        const nameEntry = tableMap.get('name')!;
        const stringOffset = buf.readUInt16BE(nameEntry.offset + 4);
        const nameTableBuffer = buf.subarray(
          nameEntry.offset + stringOffset,
          nameEntry.offset + nameEntry.length
        );
        const nameTableString = nameTableBuffer.toString('binary').replace(/\0/g, '');
        assert.ok(
          nameTableString.includes('Segoe UI'),
          `Font ${font.filename} 'name' table must include "Segoe UI"`
        );
      });

      it(`verifies font file "${font.filename}" is not text, html, or dummy mock`, () => {
        const buf = readFileSync(fontPath);
        const textSample = buf.subarray(0, 100).toString('utf8');
        assert.ok(!textSample.includes('<!DOCTYPE'), 'Must not be HTML');
        assert.ok(!textSample.includes('<html'), 'Must not be HTML');
        assert.ok(!textSample.includes('error'), 'Must not be an error text response');
        assert.ok(!textSample.startsWith('{'), 'Must not be JSON');

        // Check non-printable binary byte density
        let nonAsciiCount = 0;
        for (let i = 0; i < 256; i++) {
          if (buf[i] < 32 || buf[i] > 126) nonAsciiCount++;
        }
        assert.ok(
          nonAsciiCount > 100,
          `Must be dense binary data, non-ASCII count: ${nonAsciiCount}/256`
        );
      });
    }
  });

  describe('Adversarial Mission 4: Typography Scale & Sub-12px Font Sizing Elimination', () => {
    function findCodeFiles(dir: string): string[] {
      const results: string[] = [];
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const p = join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...findCodeFiles(p));
        } else if (/\.(tsx|ts)$/.test(entry.name)) {
          results.push(p);
        }
      }
      return results;
    }

    it('scans all ts/tsx files in apps/mobile/src and packages/config/src: ZERO sub-12px font sizes allowed', () => {
      const filesToScan = [
        ...findCodeFiles(resolve(rootDir, 'apps/mobile/src')),
        ...findCodeFiles(resolve(rootDir, 'packages/config/src')),
      ];

      const violations: string[] = [];
      const sub12pxRegex = /fontSize:\s*([0-9]|1[0-1])\b/g;

      for (const filePath of filesToScan) {
        const content = readFileSync(filePath, 'utf8');
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (sub12pxRegex.test(line)) {
            violations.push(`${filePath}:${i + 1} -> ${line.trim()}`);
          }
        }
      }

      assert.deepStrictEqual(
        violations,
        [],
        `Found ${violations.length} sub-12px font sizes in mobile app:\n${violations.join('\n')}`
      );
    });
  });
});
