#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');
const entryFile = resolve(__dirname, 'e2e/index.ts');
const distDir = resolve(rootDir, 'dist/e2e');

if (!existsSync(distDir)) {
  mkdirSync(distDir, { recursive: true });
}

const bundleOut = resolve(distDir, 'all-e2e.mjs');
const esbuildBin = resolve(rootDir, 'node_modules/.bin/esbuild');

console.log(`[TallyLake E2E Test Runner] Bundling E2E test suite from ${entryFile}...`);

const esbuildArgs = [
  entryFile,
  '--bundle',
  '--platform=node',
  '--format=esm',
  '--alias:expo-sqlite=./tests/adapters/sqlite-test-adapter.ts',
  '--alias:react-native=./tests/adapters/react-native-test-adapter.ts',
  '--alias:react-native/Libraries/Utilities/codegenNativeComponent=./tests/adapters/react-native-test-adapter.ts',
  '--alias:expo-contacts=./tests/adapters/expo-contacts-test-adapter.ts',
  '--external:react-native-svg',
  '--external:expo-image-picker',
  '--external:expo-document-picker',
  '--external:expo-file-system',
  '--external:expo-print',
  '--external:expo-sharing',
  '--external:node:*',
  `--outfile=${bundleOut}`,
];

const buildProc = spawn(esbuildBin, esbuildArgs, { stdio: 'inherit' });

buildProc.on('close', (buildCode) => {
  if (buildCode !== 0) {
    console.error(`[TallyLake E2E Test Runner] Bundling failed with code ${buildCode}`);
    process.exit(buildCode ?? 1);
  }

  console.log(
    `[TallyLake E2E Test Runner] Executing complete 4-tier test suite with node:test...\n`
  );
  const testProc = spawn(process.execPath, ['--test', bundleOut], { stdio: 'inherit' });

  testProc.on('close', (testCode) => {
    if (testCode === 0) {
      console.log(`\n🎉 [TallyLake E2E Test Runner] ALL TESTS PASSED!`);
    } else {
      console.error(`\n❌ [TallyLake E2E Test Runner] Tests failed with exit code ${testCode}`);
    }
    process.exit(testCode ?? 1);
  });
});
