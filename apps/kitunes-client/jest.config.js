/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/**/*.test.ts', '<rootDir>/tests/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(jest-expo|expo|@expo|expo-modules-core|expo-router|@react-native|react-native|nativewind|react-native-reanimated|react-native-screens|react-native-safe-area-context|react-native-drawer-layout)/)',
  ],
};
