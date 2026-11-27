module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test', '<rootDir>/../../tests/seo'],
  moduleNameMapper: {
    '^@valuos/valuation-rules$': '<rootDir>/../../packages/valuation-rules/dist/index.js',
    '^@valuos/shared-types$': '<rootDir>/../../packages/shared-types/dist/index.js',
    '^@valuos/vnsg-shield$': '<rootDir>/../../packages/vnsg-shield/dist/index.js',
  },
  testMatch: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.test.json',
      },
    ],
  },
};
