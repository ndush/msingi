/* global jest */
// jest-expo's expo-font mock does not support @expo/vector-icons' font check; icons are decoration in tests.
jest.mock('@expo/vector-icons/Ionicons', () => {
  const Icon = () => null;
  Icon.glyphMap = {};
  return { __esModule: true, default: Icon };
});
