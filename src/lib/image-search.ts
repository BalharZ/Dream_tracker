/** S90: free photos for dreams, goals and rewards. Pixabay when the server has a key, otherwise Openverse. */
export interface FoundImage {
  id: string;
  url: string;
  thumb: string;
  alt: string;
  author?: string;
}
export type ImageSource = "Pixabay" | "Openverse";
export interface ImageResults {
  source: ImageSource;
  images: FoundImage[];
}
export class SearchLimitError extends Error {}

const CACHE_KEY = "image-search";
const CACHE_SIZE = 40;
/** Photo links from Pixabay stop working after 24 hours, and the server keeps them up to 12. */
const CACHE_MS = 10 * 60 * 60 * 1000;

type CacheEntry = [query: string, result: ImageResults, savedAt: number];

function readCache(): CacheEntry[] {
  try {
    const entries: CacheEntry[] = JSON.parse(localStorage.getItem(CACHE_KEY) || "[]");
    return entries.filter(([, , savedAt]) => Date.now() - savedAt < CACHE_MS);
  } catch {
    return [];
  }
}

async function searchPixabay(query: string): Promise<FoundImage[] | null> {
  try {
    const params = new URLSearchParams({ q: query, lang: navigator.language.slice(0, 2) });
    const res = await fetch(`/api/images?${params}`);
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** No key needed, but only 10 searches a day per person, so results are remembered. Public domain photos only. */
async function searchOpenverse(query: string): Promise<FoundImage[]> {
  const params = new URLSearchParams({
    q: query,
    page_size: "20",
    license: "cc0,pdm",
    source: "stocksnap,rawpixel",
    category: "photograph",
  });
  const res = await fetch(`https://api.openverse.org/v1/images/?${params}`);
  if (res.status === 429) throw new SearchLimitError();
  if (!res.ok) throw new Error(`Openverse ${res.status}`);
  const { results } = (await res.json()) as {
    results: { id: string; url: string; thumbnail: string; title: string | null; creator: string | null; source: string }[];
  };
  // StockSnap has modern photos; rawpixel mixes in old archive ones, so it goes last.
  return [...results]
    .sort((a, b) => Number(b.source === "stocksnap") - Number(a.source === "stocksnap"))
    .map((r) => ({ id: r.id, url: r.url, thumb: r.thumbnail, alt: r.title || query, author: r.creator || undefined }));
}

export async function searchImages(text: string): Promise<ImageResults> {
  const query = text.trim().toLowerCase();
  const cache = readCache();
  const hit = cache.find(([q]) => q === query);
  if (hit) return hit[1];

  const pixabay = await searchPixabay(query);
  const result: ImageResults = pixabay
    ? { source: "Pixabay", images: pixabay }
    : { source: "Openverse", images: await searchOpenverse(query) };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([[query, result, Date.now()], ...cache].slice(0, CACHE_SIZE)));
  } catch {
    // Full storage: just search again next time.
  }
  return result;
}

/** Pixabay photos must be saved as our own copy; this fetches the file for the upload. */
export async function downloadPhoto(url: string): Promise<Blob> {
  const res = await fetch(`/api/images?file=${encodeURIComponent(url)}`);
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error("The photo couldn't be loaded.");
  return res.blob();
}
