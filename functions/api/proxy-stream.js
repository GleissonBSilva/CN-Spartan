// Cloudflare Pages Function - Edge HLS Stream Proxy (Zero Egress Cost)
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get('url');
    if (!target) {
      return new Response('Missing url param', { status: 400, headers: CORS_HEADERS });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    const upstreamHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: '*/*',
    };

    if (target.includes('pluto.tv')) {
      upstreamHeaders.Origin = 'https://pluto.tv';
      upstreamHeaders.Referer = 'https://pluto.tv/';
    }

    let response = await fetch(target, {
      signal: controller.signal,
      headers: upstreamHeaders,
      redirect: 'follow',
    });

    if (response.status === 403 && !target.includes('pluto.tv')) {
      try {
        const iptvRes = await fetch(target, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'VLC/3.0.18 LibVLC/3.0.18',
            Accept: '*/*',
          },
          redirect: 'follow',
        });
        if (iptvRes.ok) {
          response = iptvRes;
        }
      } catch {}
    }

    clearTimeout(timeout);

    if (!response.ok) {
      return new Response(`Upstream returned ${response.status}`, {
        status: response.status,
        headers: CORS_HEADERS,
      });
    }

    const contentType = response.headers.get('content-type') || '';
    const actualUrl = response.url || target;
    const isM3u8 =
      target.includes('.m3u8') ||
      actualUrl.includes('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('application/x-mpegURL');

    const proxyEndpoint = `${reqUrl.origin}/api/proxy-stream`;

    if (isM3u8) {
      const text = await response.text();
      const rewritten = text
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) {
            if (trimmed.includes('/api/proxy-stream')) return trimmed;
            let fullUrl;
            try {
              fullUrl = trimmed.startsWith('http') ? trimmed : new URL(trimmed, actualUrl).href;
            } catch {
              fullUrl = trimmed;
            }
            return `${proxyEndpoint}?url=${encodeURIComponent(fullUrl)}`;
          }
          if (trimmed.startsWith('#EXT') && trimmed.includes('URI="')) {
            return trimmed.replace(/URI="([^"]+)"/g, (match, p1) => {
              if (p1.includes('/api/proxy-stream')) return match;
              let fullUrl;
              try {
                fullUrl = p1.startsWith('http') ? p1 : new URL(p1, actualUrl).href;
              } catch {
                fullUrl = p1;
              }
              return `URI="${proxyEndpoint}?url=${encodeURIComponent(fullUrl)}"`;
            });
          }
          return line;
        })
        .join('\n');

      return new Response(rewritten, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'public, max-age=1, s-maxage=2, stale-while-revalidate=4',
        },
      });
    }

    const outHeaders = new Headers(CORS_HEADERS);
    outHeaders.set('Content-Type', contentType || 'video/MP2T');
    outHeaders.set('Cache-Control', 'public, max-age=120, s-maxage=600, stale-while-revalidate=1200');
    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      outHeaders.set('Content-Length', contentLength);
    }

    return new Response(response.body, {
      status: 200,
      headers: outHeaders,
    });
  } catch (err) {
    return new Response(`Proxy error: ${err?.message || String(err)}`, {
      status: 502,
      headers: CORS_HEADERS,
    });
  }
}
