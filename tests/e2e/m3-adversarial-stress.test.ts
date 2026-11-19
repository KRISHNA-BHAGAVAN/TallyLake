import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { colors, typography, spacing, radii, fontFamilies } from '../../packages/config/src/tokens';

describe('Adversarial Challenge M3: Mobile Design System, Safe Area & Semantic Colors', () => {
  const rootDir = process.cwd();
  const mobileSrcDir = resolve(rootDir, 'apps/mobile/src');
  const configSrcDir = resolve(rootDir, 'packages/config/src');
  const fontsDir = resolve(rootDir, 'apps/mobile/assets/fonts');

  function getSourceFiles(dir: string): string[] {
    const results: string[] = [];
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...getSourceFiles(fullPath));
      } else if (
        entry.isFile() &&
        (extname(entry.name) === '.ts' || extname(entry.name) === '.tsx')
      ) {
        results.push(fullPath);
      }
    }
    return results;
  }

  const allMobileFiles = getSourceFiles(mobileSrcDir);
  const allConfigFiles = getSourceFiles(configSrcDir);
  const allScannedFiles = [...allMobileFiles, ...allConfigFiles];

  // =========================================================================
  // 1. Static AST / Regex Sub-12px Font Sizing Elevation Invariant
  // =========================================================================
  describe('1. Static AST / Regex Sub-12px Font Sizing Elevation Invariant', () => {
    it('scans all TypeScript/TSX source files across mobile and config (count >= 20)', () => {
      assert.ok(
        allScannedFiles.length >= 20,
        `Expected at least 20 files scanned, found ${allScannedFiles.length}`
      );
    });

    it('asserts 0 occurrences of sub-12px numeric font sizes (fontSize: 10, fontSize: 11, etc.) across all mobile files', () => {
      const sub12Regexes = [
        /fontSize:\s*([0-9]|1[0-1])\b/g,
        /fontSize\s*=\s*\{\s*([0-9]|1[0-1])\b\s*\}/g,
        /fontSize:\s*['"]([0-9]|1[0-1])['"]/g,
      ];

      const violations: { file: string; line: number; match: string }[] = [];

      for (const filePath of allScannedFiles) {
        const content = readFileSync(filePath, 'utf8');
        const lines = content.split('\n');

        lines.forEach((lineText, idx) => {
          for (const regex of sub12Regexes) {
            regex.lastIndex = 0;
            const match = regex.exec(lineText);
            if (match) {
              violations.push({
                file: filePath.replace(rootDir + '/', ''),
                line: idx + 1,
                match: lineText.trim(),
              });
            }
          }
        });
      }

      assert.deepEqual(
        violations,
        [],
        `Found sub-12px font sizes in mobile/config files:\n${violations
          .map((v) => `  ${v.file}:${v.line} -> ${v.match}`)
          .join('\n')}`
      );
    });

    it('verifies typography design tokens strictly enforce minimum 12px across all token variants', () => {
      for (const [key, token] of Object.entries(typography)) {
        if ('fontSize' in token) {
          assert.ok(
            token.fontSize >= 12,
            `Typography token '${key}' fontSize (${token.fontSize}) must be >= 12px for mobile readability`
          );
        }
      }
    });

    it('verifies caption typography is elevated to 12px with 16px line height', () => {
      assert.equal(typography.caption.fontSize, 12);
      assert.equal(typography.caption.lineHeight, 16);
      assert.equal(typography.caption.fontFamily, 'Segoe UI');
    });

    it('verifies tabBarLabelStyle in (tabs)/_layout.tsx is explicitly set to 12px Segoe UI', () => {
      const tabsLayoutPath = resolve(mobileSrcDir, 'app/(tabs)/_layout.tsx');
      const content = readFileSync(tabsLayoutPath, 'utf8');

      const labelStyleMatch = content.match(/tabBarLabelStyle:\s*\{[\s\S]*?\}/);
      assert.ok(labelStyleMatch, 'tabBarLabelStyle must exist');
      const block = labelStyleMatch[0];
      assert.match(block, /fontSize:\s*12/, 'tabBarLabelStyle must define fontSize: 12');
      assert.match(
        block,
        /fontFamily:\s*['"]Segoe UI['"]/,
        'tabBarLabelStyle must define fontFamily: Segoe UI'
      );
    });
  });

  // =========================================================================
  // 2. Strict Semantic Color Isolation in Non-Financial Components
  // =========================================================================
  describe('2. Strict Semantic Color Isolation in Non-Financial Components', () => {
    const debitTokens = ['colors.statusDebit', 'colors.statusDebitDark', '#DC2626', '#B91C1C'];
    const creditTokens = ['colors.statusCredit', 'colors.statusCreditDark', '#16A34A', '#15803D'];
    const financialTokens = [...debitTokens, ...creditTokens];

    it('SyncBadge: does NOT use statusCredit or statusDebit, uses neutral slate for ONLINE_SYNCED', () => {
      const syncBadgePath = resolve(mobileSrcDir, 'components/SyncBadge.tsx');
      const content = readFileSync(syncBadgePath, 'utf8');

      for (const token of financialTokens) {
        assert.ok(!content.includes(token), `SyncBadge must NOT use financial token '${token}'`);
      }

      // ONLINE_SYNCED must use neutral slate tokens
      assert.match(
        content,
        /case\s+['"]ONLINE_SYNCED['"][\s\S]*?bgColor\s*=\s*colors\.bgSecondary[\s\S]*?textColor\s*=\s*colors\.textSecondary/,
        'SyncBadge ONLINE_SYNCED state must use colors.bgSecondary and colors.textSecondary'
      );
    });

    it('Sign Out Menu Item: does NOT use statusDebit or red hex, uses neutral slate textSecondary', () => {
      const moreIndexPath = resolve(mobileSrcDir, 'app/(tabs)/more/index.tsx');
      const content = readFileSync(moreIndexPath, 'utf8');

      // Locate the Sign Out touchable block
      const signOutMatch = content.match(
        /<TouchableOpacity[^>]*onPress=\{logout\}[\s\S]*?<\/TouchableOpacity>/
      );
      assert.ok(signOutMatch, 'Sign Out button must exist in more/index.tsx');
      const signOutBlock = signOutMatch[0];

      assert.ok(
        !signOutBlock.includes('colors.statusDebit') &&
          !signOutBlock.includes('#DC2626') &&
          !signOutBlock.includes('red'),
        'Sign Out button must NOT use statusDebit or red colors'
      );

      assert.match(
        signOutBlock,
        /<LogOut[\s\S]*?color=\{colors\.textSecondary\}/,
        'Sign Out LogOut icon must use colors.textSecondary'
      );
      assert.match(
        signOutBlock,
        /<Text[\s\S]*?color:\s*colors\.textSecondary[\s\S]*?>Sign Out<\/Text>/,
        'Sign Out text must use colors.textSecondary'
      );
    });

    it('Row Delete Button in Invoice Creation: does NOT use statusDebit, uses neutral textSecondary', () => {
      const invoiceCreatePath = resolve(mobileSrcDir, 'app/(tabs)/invoices/create.tsx');
      const content = readFileSync(invoiceCreatePath, 'utf8');

      // Verify deleteText style uses colors.textSecondary
      assert.match(
        content,
        /deleteText:\s*\{[\s\S]*?color:\s*colors\.textSecondary[\s\S]*?\}/,
        'deleteText style in invoices/create.tsx must use colors.textSecondary'
      );

      // Verify deleteBtn does NOT apply statusDebit or red color
      const deleteSectionMatch = content.match(/deleteBtn:\s*\{[\s\S]*?\}/);
      assert.ok(deleteSectionMatch, 'deleteBtn style must exist');
      assert.ok(
        !deleteSectionMatch[0].includes('statusDebit') &&
          !deleteSectionMatch[0].includes('#DC2626'),
        'deleteBtn must not define statusDebit color'
      );
    });

    it('Inventory Stock Adjustments: Stock In & Stock Out toggles use brandPrimary/brandSoft, NOT red/green', () => {
      const inventoryPath = resolve(mobileSrcDir, 'app/(tabs)/more/inventory.tsx');
      const content = readFileSync(inventoryPath, 'utf8');

      // Locate the toggle buttons for STOCK_IN and STOCK_OUT
      assert.ok(
        !content.includes(
          "adjType === 'STOCK_IN' && {\n                    backgroundColor: colors.statusCredit"
        ),
        'STOCK_IN toggle must not use statusCredit'
      );
      assert.ok(
        !content.includes(
          "adjType === 'STOCK_OUT' && {\n                    backgroundColor: colors.statusDebit"
        ),
        'STOCK_OUT toggle must not use statusDebit'
      );

      // Verify brandSoft / brandPrimary used for active state
      assert.match(
        content,
        /adjType\s*===\s*['"]STOCK_IN['"]\s*&&\s*\{[\s\S]*?backgroundColor:\s*colors\.brandSoft[\s\S]*?borderColor:\s*colors\.brandPrimary[\s\S]*?\}/,
        'STOCK_IN active pill must use brandSoft & brandPrimary'
      );
      assert.match(
        content,
        /adjType\s*===\s*['"]STOCK_OUT['"]\s*&&\s*\{[\s\S]*?backgroundColor:\s*colors\.brandSoft[\s\S]*?borderColor:\s*colors\.brandPrimary[\s\S]*?\}/,
        'STOCK_OUT active pill must use brandSoft & brandPrimary'
      );
    });

    it('Inventory Low Stock Warning: uses statusWarning (amber), NOT red/statusDebit', () => {
      const inventoryPath = resolve(mobileSrcDir, 'app/(tabs)/more/inventory.tsx');
      const content = readFileSync(inventoryPath, 'utf8');

      assert.match(
        content,
        /lowBadge:\s*\{[\s\S]*?backgroundColor:\s*colors\.statusWarningSoft[\s\S]*?\}/,
        'lowBadge must use colors.statusWarningSoft'
      );
      assert.match(
        content,
        /lowBadgeText:\s*\{[\s\S]*?color:\s*colors\.statusWarning[\s\S]*?\}/,
        'lowBadgeText must use colors.statusWarning'
      );
      assert.ok(
        !content.includes('lowBadge:\n    backgroundColor: colors.statusDebitSoft') &&
          !content.includes('lowBadgeText:\n    color: colors.statusDebit'),
        'Low stock badge must NOT use statusDebit'
      );
    });

    it('Customer Conversion Warning Card: uses statusWarning (amber), NOT statusDebit (red)', () => {
      const convertPath = resolve(mobileSrcDir, 'app/(tabs)/customers/[id]/convert.tsx');
      const content = readFileSync(convertPath, 'utf8');

      assert.match(
        content,
        /warningCard:\s*\{[\s\S]*?backgroundColor:\s*colors\.statusWarningSoft[\s\S]*?borderColor:\s*colors\.statusWarning[\s\S]*?\}/,
        'warningCard must use statusWarningSoft and statusWarning'
      );
      assert.match(
        content,
        /warningTitle:\s*\{[\s\S]*?color:\s*colors\.statusWarning[\s\S]*?\}/,
        'warningTitle must use statusWarning'
      );
      assert.match(
        content,
        /warningText:\s*\{[\s\S]*?color:\s*colors\.statusWarning[\s\S]*?\}/,
        'warningText must use statusWarning'
      );
      assert.ok(
        !content.includes('warningCard: {\n    backgroundColor: colors.statusDebitSoft') &&
          !content.includes('warningTitle: {\n    color: colors.statusDebit'),
        'Hierarchy conversion warning must not use statusDebit red'
      );
    });
  });

  // =========================================================================
  // 3. Indian Khata Semantics in Dashboard ((tabs)/index.tsx)
  // =========================================================================
  describe('3. Indian Khata Semantics in Dashboard ((tabs)/index.tsx)', () => {
    const indexPath = resolve(mobileSrcDir, 'app/(tabs)/index.tsx');
    const content = readFileSync(indexPath, 'utf8');

    it('verifies Total Receivable uses debit red (statusDebit / statusDebitSoft / #DC2626)', () => {
      // In Khata mental model: Total Receivable = money you gave that customers owe you (Debit / Cash Out / Red)
      const receivableCardMatch = content.match(
        /<View\s+style=\{[^}]*styles\.receivableCard[^}]*\}[\s\S]*?<\/View>\s*<\/View>/
      );
      assert.ok(receivableCardMatch, 'receivableCard must exist in (tabs)/index.tsx');
      const block = receivableCardMatch[0];

      assert.match(
        block,
        /backgroundColor:\s*colors\.statusDebitSoft/,
        'Receivable icon badge must use colors.statusDebitSoft'
      );
      assert.match(
        block,
        /<ArrowUpRight[\s\S]*?color=\{colors\.statusDebit\}/,
        'Receivable icon (ArrowUpRight) must use colors.statusDebit'
      );
      assert.match(
        block,
        /<Text[^>]*color:\s*colors\.statusDebit[^>]*>[\s\S]*?metrics\.totalReceivableMinor[\s\S]*?<\/Text>/,
        'Receivable amount text must be colored with colors.statusDebit'
      );
    });

    it('verifies Total Payable uses credit green (statusCredit / statusCreditSoft / #16A34A)', () => {
      // In Khata mental model: Total Payable = advance money you got from customers that you owe (Credit / Cash In / Green)
      const payableCardMatch = content.match(
        /<View\s+style=\{[^}]*styles\.payableCard[^}]*\}[\s\S]*?<\/View>\s*<\/View>/
      );
      assert.ok(payableCardMatch, 'payableCard must exist in (tabs)/index.tsx');
      const block = payableCardMatch[0];

      assert.match(
        block,
        /backgroundColor:\s*colors\.statusCreditSoft/,
        'Payable icon badge must use colors.statusCreditSoft'
      );
      assert.match(
        block,
        /<ArrowDownLeft[\s\S]*?color=\{colors\.statusCredit\}/,
        'Payable icon (ArrowDownLeft) must use colors.statusCredit'
      );
      assert.match(
        block,
        /<Text[^>]*color:\s*colors\.statusCredit[^>]*>[\s\S]*?metrics\.totalPayableMinor[\s\S]*?<\/Text>/,
        'Payable amount text must be colored with colors.statusCredit'
      );
    });

    it('verifies summary card indicator borders align with Khata semantics', () => {
      assert.match(
        content,
        /receivableCard:\s*\{[\s\S]*?borderLeftColor:\s*colors\.statusDebit[\s\S]*?\}/,
        'receivableCard left border must be colors.statusDebit'
      );
      assert.match(
        content,
        /payableCard:\s*\{[\s\S]*?borderLeftColor:\s*colors\.statusCredit[\s\S]*?\}/,
        'payableCard left border must be colors.statusCredit'
      );
    });

    it('verifies lowStock alert on dashboard uses statusWarning (amber), NOT statusDebit (red)', () => {
      const lowStockMatch = content.match(
        /\{metrics\.lowStockCount\s*>\s*0\s*&&\s*\([\s\S]*?<\/View>\s*\)\}/
      );
      assert.ok(lowStockMatch, 'lowStockCount alert must exist');
      const block = lowStockMatch[0];

      assert.match(
        block,
        /backgroundColor:\s*colors\.statusWarningSoft/,
        'lowStock alert background must be statusWarningSoft'
      );
      assert.match(
        block,
        /color=\{colors\.statusWarning\}/,
        'lowStock alert icon must be statusWarning'
      );
      assert.match(
        block,
        /color:\s*colors\.statusWarning/,
        'lowStock alert text must be statusWarning'
      );
      assert.ok(
        !block.includes('statusDebit') && !block.includes('#DC2626'),
        'lowStock alert must NOT contain statusDebit'
      );
    });
  });

  // =========================================================================
  // 4. Android Safe Area & Edge-to-Edge Insets
  // =========================================================================
  describe('4. Android Safe Area & Edge-to-Edge Insets Invariants', () => {
    it('verifies app.json androidStatusBar is translucent with dark-content barStyle', () => {
      const appJsonPath = resolve(rootDir, 'apps/mobile/app.json');
      const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));

      assert.equal(appJson.expo.androidStatusBar.translucent, true);
      assert.equal(appJson.expo.androidStatusBar.barStyle, 'dark-content');
      assert.equal(appJson.expo.androidStatusBar.backgroundColor, '#00000000');
    });

    it('verifies app.json androidNavigationBar has explicit light background and dark icons', () => {
      const appJsonPath = resolve(rootDir, 'apps/mobile/app.json');
      const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));

      assert.equal(appJson.expo.androidNavigationBar.barStyle, 'dark-content');
      assert.equal(appJson.expo.androidNavigationBar.backgroundColor, '#FFFFFF');
      assert.ok(
        ['leanback', 'immersive', 'sticky-immersive', undefined].includes(
          appJson.expo.androidNavigationBar.visible
        ),
        'androidNavigationBar.visible must not be invalid string'
      );
    });

    it('verifies all 14 screens adopt dynamic useSafeAreaInsets to eliminate clipping', () => {
      const screens = [
        'app/(tabs)/index.tsx',
        'app/(tabs)/customers/index.tsx',
        'app/(tabs)/customers/create.tsx',
        'app/(tabs)/customers/[id].tsx',
        'app/(tabs)/customers/[id]/transaction.tsx',
        'app/(tabs)/customers/[id]/consolidated.tsx',
        'app/(tabs)/customers/[id]/convert.tsx',
        'app/(tabs)/invoices/index.tsx',
        'app/(tabs)/invoices/create.tsx',
        'app/(tabs)/invoices/[id].tsx',
        'app/(tabs)/more/index.tsx',
        'app/(tabs)/more/inventory.tsx',
        'app/(tabs)/more/faq.tsx',
        'app/(auth)/login.tsx',
      ];

      for (const screenRel of screens) {
        const fullPath = resolve(mobileSrcDir, screenRel);
        assert.ok(existsSync(fullPath), `Screen ${screenRel} must exist`);
        const content = readFileSync(fullPath, 'utf8');

        assert.match(
          content,
          /useSafeAreaInsets/,
          `Screen ${screenRel} must import/use useSafeAreaInsets for safe area handling`
        );
        assert.match(
          content,
          /insets\.(top|bottom)/,
          `Screen ${screenRel} must reference insets.top or insets.bottom in layout`
        );
      }
    });

    it('verifies customer detail screen pins bottom action bar above gesture pill (insets.bottom)', () => {
      const custDetailPath = resolve(mobileSrcDir, 'app/(tabs)/customers/[id].tsx');
      const content = readFileSync(custDetailPath, 'utf8');

      assert.match(
        content,
        /paddingBottom:\s*Math\.max\(insets\.bottom,\s*spacing\.md\)/,
        'Bottom action bar must pad with Math.max(insets.bottom, spacing.md)'
      );
      assert.match(
        content,
        /paddingBottom:\s*100\s*\+\s*insets\.bottom/,
        'Ledger FlatList contentContainerStyle must pad bottom with 100 + insets.bottom'
      );
    });
  });

  // =========================================================================
  // 5. TrueType Font Binaries & Design Token Consistency
  // =========================================================================
  describe('5. TrueType Font Binaries & Design Token Consistency', () => {
    it('verifies Segoe UI font assets exist and exceed 500KB', () => {
      const fontFiles = ['SegoeUI-Regular.ttf', 'SegoeUI-SemiBold.ttf', 'SegoeUI-Bold.ttf'];

      for (const fontFile of fontFiles) {
        const fontPath = resolve(fontsDir, fontFile);
        assert.ok(existsSync(fontPath), `Font asset ${fontFile} must exist`);
        const stats = statSync(fontPath);
        assert.ok(
          stats.size > 500000,
          `Font asset ${fontFile} size (${stats.size}) must be > 500KB for complete glyph coverage`
        );
      }
    });

    it('verifies TrueType font magic number (0x00010000) for all font assets', () => {
      const fontFiles = ['SegoeUI-Regular.ttf', 'SegoeUI-SemiBold.ttf', 'SegoeUI-Bold.ttf'];

      for (const fontFile of fontFiles) {
        const fontPath = resolve(fontsDir, fontFile);
        const buffer = readFileSync(fontPath);
        const magic = buffer.readUInt32BE(0);
        assert.equal(
          magic,
          0x00010000,
          `Font asset ${fontFile} must have TrueType 0x00010000 header magic number`
        );
      }
    });

    it('verifies fontFamilies token object defines regular, semiBold, bold, and base', () => {
      assert.equal(fontFamilies.regular, 'SegoeUI-Regular');
      assert.equal(fontFamilies.semiBold, 'SegoeUI-SemiBold');
      assert.equal(fontFamilies.bold, 'SegoeUI-Bold');
      assert.equal(fontFamilies.base, 'Segoe UI');
    });

    it('verifies root _layout.tsx uses expo-font useFonts to load font binaries with splash screen lock', () => {
      const rootLayoutPath = resolve(mobileSrcDir, 'app/_layout.tsx');
      const content = readFileSync(rootLayoutPath, 'utf8');

      assert.match(content, /useFonts/, 'Root layout must use useFonts hook');
      assert.match(
        content,
        /'SegoeUI-Regular':\s*require/,
        'Root layout must load SegoeUI-Regular'
      );
      assert.match(
        content,
        /'SegoeUI-SemiBold':\s*require/,
        'Root layout must load SegoeUI-SemiBold'
      );
      assert.match(content, /'SegoeUI-Bold':\s*require/, 'Root layout must load SegoeUI-Bold');
      assert.match(
        content,
        /SplashScreen\.preventAutoHideAsync\(\)/,
        'Must call preventAutoHideAsync'
      );
      assert.match(content, /SplashScreen\.hideAsync\(\)/, 'Must call hideAsync');
    });
  });
});
