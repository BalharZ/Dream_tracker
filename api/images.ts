/**
 * S91: photo search through Pixabay. The key stays on the server (Vercel env PIXABAY_API_KEY).
 *   ?q=beach&lang=cs   search; without a key it answers 501 and the app uses Openverse instead
 *   ?file=<photo url>  the photo itself, so the app can save its own copy (Pixabay forbids
 *                      permanent links to its files, and browsers can't read them directly)
 */
const LANGUAGES = ["cs", "da", "de", "en", "es", "fr", "id", "it", "hu", "nl", "no", "pl", "pt", "ro", "sk", "fi", "sv", "tr", "vi", "th", "bg", "ru", "el", "ja", "ko", "zh"];

interface Hit {
  id: number;
  tags: string;
  user: string;
  webformatURL: string;
  largeImageURL: string;
}

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function GET(request: Request) {
  const params = new URL(request.url, "https://localhost").searchParams;
  const file = params.get("file");
  return file ? download(file) : search(params);
}

async function search(params: URLSearchParams) {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return fail("not configured", 501);
  const query = (params.get("q") || "").trim().slice(0, 80);
  if (!query) return fail("missing q", 400);

  const find = async (lang: string): Promise<Hit[]> => {
    const options = new URLSearchParams({ key, q: query, lang, image_type: "photo", safesearch: "true", per_page: "24" });
    const res = await fetch(`https://pixabay.com/api/?${options}`);
    if (!res.ok) throw new Error(`Pixabay ${res.status}`);
    return ((await res.json()) as { hits: Hit[] }).hits;
  };

  try {
    let hits = await find("en");
    // Not an English word? Try the language of the phone.
    const lang = params.get("lang") || "en";
    if (hits.length < 6 && lang !== "en" && LANGUAGES.includes(lang)) {
      const local = await find(lang);
      if (local.length > hits.length) hits = local;
    }
    return Response.json(
      hits.map((h) => ({
        id: `x${h.id}`,
        thumb: h.webformatURL.replace("_640", "_340"),
        url: h.largeImageURL,
        alt: h.tags,
        author: h.user,
      })),
      // Pixabay asks for caching; its links live 24 hours, so stay well below that.
      { headers: { "Cache-Control": "public, s-maxage=43200" } },
    );
  } catch {
    return fail("search failed", 502);
  }
}

async function download(file: string) {
  let url: URL;
  try {
    url = new URL(file);
  } catch {
    return fail("bad file", 400);
  }
  if (url.protocol !== "https:" || !["pixabay.com", "cdn.pixabay.com"].includes(url.hostname)) return fail("bad file", 400);

  const res = await fetch(url);
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.startsWith("image/")) return fail("photo not available", 502);
  return new Response(res.body, { headers: { "Content-Type": type } });
}
