import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './src',
  },
  resolve: {
    alias: {
      '@app': './src/app',
      '@core': './src/core',
      '@modules': './src/modules',
      '@infra': './src/infrastructure',
      '@interfaces': './src/interfaces',
    },
  },
});
