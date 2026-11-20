import type { CaptureReport } from "./types";

interface Sequenced {
  seq: number;
}

export interface RingBuffer<T extends Sequenced> {
  /** Stores the entry and returns its seq */
  push(entry: Omit<T, "seq">): number;
  /** A copy of the kept entry with this seq */
  find(seq: number): T | null;
  /**
   * The newest `limit` entries with a seq above `since` (oldest first) that pass `accept`, as copies.
   * `missed` counts the entries that were pushed out of the buffer after `since`, whether or not `accept`
   * would have taken them, plus the accepted ones cut by `limit`.
   */
  read(since: number, limit: number, accept?: (entry: T) => boolean): CaptureReport<T>;
}

export function createRingBuffer<T extends Sequenced>(capacity: number): RingBuffer<T> {
  const items: T[] = [];
  let lastSeq = 0;

  return {
    push(entry) {
      lastSeq += 1;
      items.push({ ...entry, seq: lastSeq } as T);
      if (items.length > capacity) items.shift();
      return lastSeq;
    },
    find(seq) {
      const found = items.find((item) => item.seq === seq);
      return found ? { ...found } : null;
    },
    read(requestedSince, limit, accept) {
      // A `since` beyond the newest seq is from an earlier page (numbering restarts on every load): read it all
      const since = requestedSince > lastSeq ? 0 : Math.max(0, requestedSince);
      const after = items.filter((item) => item.seq > since);
      const oldestKept = items.length ? items[0].seq : lastSeq + 1;
      // Everything between `since` and the oldest kept entry was pushed out
      const pushedOut = Math.max(0, oldestKept - 1 - since);
      const wanted = accept ? after.filter(accept) : after;
      const entries = limit > 0 ? wanted.slice(-limit) : [];
      const cut = wanted.length - entries.length;
      return { entries: entries.map((entry) => ({ ...entry })), lastSeq, missed: pushedOut + cut };
    },
  };
}
