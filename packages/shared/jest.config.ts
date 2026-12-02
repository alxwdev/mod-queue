import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': '@swc/jest' },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts'],
  // `global` covers src only: collectCoverageFrom has no other files.
  coverageThreshold: { global: { lines: 80 } },
};

export default config;
