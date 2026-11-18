const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch all files within the monorepo
config.watchFolders = [workspaceRoot];

// Let Metro know where to resolve packages
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Force single canonical instances of singleton packages (React, React Native)
const canonicalReact = path.resolve(workspaceRoot, 'node_modules/react');
const canonicalReactNative = path.resolve(workspaceRoot, 'node_modules/react-native');

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  react: canonicalReact,
  'react-native': canonicalReactNative,
};

config.resolver.blockList = [
  ...(Array.isArray(config.resolver.blockList) ? config.resolver.blockList : []),
  /.*\/node_modules\/\.pnpm\/.*/,
];

// Ensure Metro doesn't duplicate packages
config.resolver.disableHierarchicalLookup = false;

module.exports = config;
