import type { LiveCacheEntry } from "./types";

export interface LiveExtractionCache {
  get(key: string): Promise<LiveCacheEntry | undefined>;
  set(key: string, entry: LiveCacheEntry): Promise<void>;
}

export class MemoryLiveExtractionCache implements LiveExtractionCache {
  private readonly entries = new Map<string, LiveCacheEntry>();

  async get(key: string) {
    const entry = this.entries.get(key);
    return entry ? structuredClone(entry) : undefined;
  }

  async set(key: string, entry: LiveCacheEntry) {
    this.entries.set(key, structuredClone(entry));
  }
}
