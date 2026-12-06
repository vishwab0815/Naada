// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // React Three Fiber elements take three.js props that are not DOM attributes.
    files: ['src/violin3d/**/*.tsx'],
    rules: {
      'react/no-unknown-property': ['warn', { ignore: ['args', 'attach', 'object'] }],
    },
  },
]);
