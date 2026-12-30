/**
 * S90: photo search through Pexels. The key stays on the server (Vercel env PEXELS_API_KEY).
 * Without a key it answers 501 and the app searches Openverse instead (src/lib/image-search.ts).
 */
export async function GET(request: Request) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return Response.json({ error: "not configured" }, { status: 501 });

  const query = (new URL(request.url, "https://localhost").searchParams.get("q") || "").trim().slice(0, 80);
  if (!query) return Response.json({ error: "missing q" }, { status: 400 });

  const res = await fetch(`https://api.pexels.com/v1/search?per_page=24&query=${encodeURIComponent(query)}`, {
    headers: { Authorization: key },
  });
  if (!res.ok) return Response.json({ error: "search failed" }, { status: 502 });

  const data = (await res.json()) as {
    photos: { id: number; alt: string; photographer: string; src: { large: string; medium: string } }[];
  };
  return Response.json(
    data.photos.map((p) => ({ id: `p${p.id}`, url: p.src.large, thumb: p.src.medium, alt: p.alt, author: p.photographer })),
    // Same words, same photos: a day in the CDN saves the Pexels limit.
    { headers: { "Cache-Control": "public, s-maxage=86400" } },
  );
}
