const nextJest = require('next/jest');

// next/jest wires up SWC transform, CSS stubbing, and the tsconfig `@/` alias,
// so component tests run the same way the app is built.
const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
};

module.exports = createJestConfig(config);
