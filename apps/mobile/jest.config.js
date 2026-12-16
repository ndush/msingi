/** Component tests (React Native Testing Library). Pure logic stays on Vitest (*.test.ts). */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  testMatch: ['<rootDir>/src/**/*.test.tsx'],
};
