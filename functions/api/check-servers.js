// Cloudflare Pages Function - Streaming Servers Health-Check
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=300',
  'Content-Type': 'application/json',
};

export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  const reqUrl = new URL(request.url);
  const id = reqUrl.searchParams.get('id') || '299536';
  const type = reqUrl.searchParams.get('type') || 'movie';
  const s = reqUrl.searchParams.get('s') || '1';
  const e = reqUrl.searchParams.get('e') || '1';

  const serverTargets =
    type === 'tv'
      ? [
          { id: 'superflix', dubbed: true, url: `https://superflixapi.lat/serie/${id}/${s}/${e}` },
          { id: 'superflix_lat', dubbed: true, url: `https://superflixapi.boats/serie/${id}/${s}/${e}` },
          { id: 'vidlink', dubbed: false, url: `https://vidlink.pro/tv/${id}/${s}/${e}` },
          { id: 'vidsrc_xyz', dubbed: false, url: `https://vidsrc.xyz/embed/tv?tmdb=${id}&season=${s}&episode=${e}` },
          { id: 'autoembed', dubbed: false, url: `https://player.autoembed.cc/embed/tv/${id}/${s}/${e}` },
          { id: 'multiembed', dubbed: false, url: `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}` },
          { id: 'vidsrc', dubbed: false, url: `https://vidsrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}` },
        ]
      : [
          { id: 'superflix', dubbed: true, url: `https://superflixapi.lat/filme/${id}` },
          { id: 'superflix_lat', dubbed: true, url: `https://superflixapi.boats/filme/${id}` },
          { id: 'vidlink', dubbed: false, url: `https://vidlink.pro/movie/${id}` },
          { id: 'vidsrc_xyz', dubbed: false, url: `https://vidsrc.xyz/embed/movie/${id}` },
          { id: 'autoembed', dubbed: false, url: `https://player.autoembed.cc/embed/movie/${id}` },
          { id: 'multiembed', dubbed: false, url: `https://multiembed.mov/?video_id=${id}&tmdb=1` },
          { id: 'vidsrc', dubbed: false, url: `https://vidsrc.me/embed/movie?tmdb=${id}` },
        ];

  const results = await Promise.all(
    serverTargets.map(async (target) => {
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2200);
        const response = await fetch(target.url, {
          method: 'HEAD',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          },
          signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));
        const ok = response.status >= 200 && response.status < 400;
        return {
          id: target.id,
          dubbed: target.dubbed,
          ok,
          status: response.status,
          latency: Date.now() - start,
        };
      } catch (err) {
        return {
          id: target.id,
          dubbed: target.dubbed,
          ok: false,
          error: err?.name || 'Offline',
          latency: Date.now() - start,
        };
      }
    })
  );

  const statusMap = {};
  let firstOnlineDubbed = null;
  let firstOnlineOriginal = null;

  for (const r of results) {
    statusMap[r.id] = r.ok;
    if (r.ok) {
      if (r.dubbed && !firstOnlineDubbed) firstOnlineDubbed = r.id;
      if (!r.dubbed && !firstOnlineOriginal) firstOnlineOriginal = r.id;
    }
  }

  let recommendedId = 'superflix';
  if (!statusMap.superflix) {
    if (firstOnlineDubbed) recommendedId = firstOnlineDubbed;
    else if (firstOnlineOriginal) recommendedId = firstOnlineOriginal;
  }

  return new Response(
    JSON.stringify({ id, type, recommendedId, servers: results, statusMap }),
    { status: 200, headers: CORS_HEADERS }
  );
}
