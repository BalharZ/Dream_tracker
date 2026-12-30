/** S90: free photos for dreams, goals and rewards. Pexels when the server has a key, otherwise Openverse. */
export interface FoundImage {
  id: string;
  url: string;
  thumb: string;
  alt: string;
  author?: string;
}
export type ImageSource = "Pexels" | "Openverse";
export interface ImageResults {
  source: ImageSource;
  images: FoundImage[];
}
export class SearchLimitError extends Error {}

const CACHE_KEY = "image-search";
const CACHE_SIZE = 40;

function readCache(): [string, ImageResults][] {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "[]");
  } catch {
    return [];
  }
}

async function searchPexels(query: string): Promise<FoundImage[] | null> {
  try {
    const res = await fetch(`/api/images?q=${encodeURIComponent(query)}`);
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

  const pexels = await searchPexels(query);
  const result: ImageResults = pexels
    ? { source: "Pexels", images: pexels }
    : { source: "Openverse", images: await searchOpenverse(query) };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([[query, result], ...cache].slice(0, CACHE_SIZE)));
  } catch {
    // Full storage: just search again next time.
  }
  return result;
}
