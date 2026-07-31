import korpusDaten from "@/data/corpus.json";
import { BM25Index } from "./bm25";
import type { Chunk, Corpus } from "./types";

const korpus = korpusDaten as unknown as Corpus;

export const CHUNKS: Chunk[] = korpus.chunks;
export const KORPUS_VERSION = korpus.version;

let cache: BM25Index | null = null;
export function index(): BM25Index {
  if (!cache) cache = new BM25Index(CHUNKS);
  return cache;
}

export function chunkById(id: string): Chunk | undefined {
  return CHUNKS.find((c) => c.id === id);
}

export function statistik() {
  const nach = (t: Chunk["tier"]) => CHUNKS.filter((c) => c.tier === t).length;
  return {
    gesamt: CHUNKS.length,
    gesetz: nach("gesetz"),
    verwaltungsanweisung: nach("verwaltungsanweisung"),
    kanzlei: nach("kanzlei"),
    version: KORPUS_VERSION,
  };
}
