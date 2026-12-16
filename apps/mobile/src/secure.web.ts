/**
 * DEV-ONLY browser preview of the field app. A browser has no keystore, so tokens and the database key live in
 * sessionStorage (gone when the tab closes). Never ship the web build to site staff: it is for testing screens.
 */
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 0;
export const getItemAsync = async (key: string): Promise<string | null> => sessionStorage.getItem(key);
export const setItemAsync = async (key: string, value: string, _options?: unknown): Promise<void> => sessionStorage.setItem(key, value);
export const deleteItemAsync = async (key: string): Promise<void> => sessionStorage.removeItem(key);
