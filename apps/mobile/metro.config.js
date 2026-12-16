// Monorepo: watch the workspace packages and honour their package.json "exports" (e.g. @msingi/ui/tokens).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const config = getDefaultConfig(__dirname);
config.watchFolders = [root];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules'), path.resolve(root, 'node_modules')];
config.resolver.unstable_enablePackageExports = true;
// Browser preview only (`expo start --web`): expo-sqlite runs as WebAssembly, which needs the .wasm asset and a
// cross-origin-isolated page. Native builds ignore both.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};
module.exports = config;
