import { z } from 'zod';
import type { WatchItem } from '../types';

export const watchItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().default(''),
  URL: z.string().url(),
  isPaused: z.boolean(),
});

export interface ParsedWatchList {
  items: WatchItem[];
  invalidCount: number;
}

export function parseWatchList(payload: unknown): ParsedWatchList {
  if (!Array.isArray(payload)) {
    throw new Error('Watch list response is not an array');
  }
  const items: WatchItem[] = [];
  let invalidCount = 0;
  for (const entry of payload) {
    const result = watchItemSchema.safeParse(entry);
    if (result.success) items.push(result.data);
    else invalidCount += 1;
  }
  return { items, invalidCount };
}
