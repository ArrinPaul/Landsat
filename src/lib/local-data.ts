export const CHAT_STORAGE_KEY = 'earth-insights.chat-history';
export const HISTORY_STORAGE_KEY = 'earth-insights.dashboard-history';

/** Removes one person's data from a shared browser. Call whenever the account changes. */
export function clearLocalUserData(): void {
  window.localStorage.removeItem(CHAT_STORAGE_KEY);
  window.localStorage.removeItem(HISTORY_STORAGE_KEY);
}
