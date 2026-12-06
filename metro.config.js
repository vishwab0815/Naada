// https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The 3D violin ships as a binary glTF (assets/models/violin.glb).
config.resolver.assetExts.push('glb');

// three only ships an ES module now. Its CommonJS entry (build/three.cjs) just
// calls Node's process.emitWarning, which React Native lacks, and then loads the
// ES module. @react-three/fiber's native build loads three with require(), so
// on a phone it reached that file and crashed with "undefined is not a
// function". Send every import of 'three' to the ES module.
const THREE_MODULE = path.join(__dirname, 'node_modules', 'three', 'build', 'three.module.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: THREE_MODULE };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
