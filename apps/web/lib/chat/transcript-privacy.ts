export function purgeLegacyChatCache() {
  try {
    if (typeof indexedDB !== "undefined") indexedDB.deleteDatabase("zeal-chat-cache");
  } catch {
    // Browsers can disable storage. Chat does not read or write this database.
  }
}
