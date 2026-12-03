package com.cinespartan.app;

import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    private View mCustomView;
    private WebChromeClient.CustomViewCallback mCustomViewCallback;
    private ViewGroup mDecorView;
    private boolean mWebViewConfigured = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(savedInstanceState);
        // Keep screen on while app is active (ideal for TV Box streaming)
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        configureSpartanWebView();
    }

    @Override
    public void onStart() {
        super.onStart();
        configureSpartanWebView();
    }

    private void configureSpartanWebView() {
        if (mWebViewConfigured) return;
        Bridge bridge = this.getBridge();
        if (bridge != null && bridge.getWebView() != null) {
            mWebViewConfigured = true;
            WebView webView = bridge.getWebView();
            webView.setBackgroundColor(android.graphics.Color.parseColor("#0a0c12"));
            WebSettings settings = webView.getSettings();
            
            // Streaming & Media Playback Settings
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            
            // Habilita cookies de terceiros para embeds de streaming e resolução rápida de sessões sem travar o app
            try {
                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setAcceptCookie(true);
                cookieManager.setAcceptThirdPartyCookies(webView, true);
            } catch (Exception ignored) {}

            // ANTI-AD & ANTI-REDIRECT SHIELD NATIVO COM SUPORTE A CHALLENGE LEGITIMO DO PLAYER:
            // Mantém suporte a múltiplas janelas para interceptar window.open() e target="_blank"
            // em WebChromeClient.onCreateWindow, permitindo apenas validações/tokens legítimos do player
            // (ex: superflixapi / cloudflare) em segundo plano e descartando redirecionamentos de propaganda!
            settings.setSupportMultipleWindows(true);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);

            // Fullscreen & Security WebChromeClient
            webView.addJavascriptInterface(new AndroidBridge(), "AndroidNative");

            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                    if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                        return false;
                    }
                    final WebView challengeWebView = new WebView(MainActivity.this);
                    WebSettings cs = challengeWebView.getSettings();
                    cs.setJavaScriptEnabled(true);
                    cs.setDomStorageEnabled(true);
                    cs.setSupportMultipleWindows(true);
                    cs.setJavaScriptCanOpenWindowsAutomatically(false);
                    try {
                        CookieManager cm = CookieManager.getInstance();
                        cm.setAcceptCookie(true);
                        cm.setAcceptThirdPartyCookies(challengeWebView, true);
                    } catch (Exception ignored) {}

                    final Runnable cleanupChallenge = new Runnable() {
                        @Override
                        public void run() {
                            try {
                                challengeWebView.stopLoading();
                                challengeWebView.loadUrl("about:blank");
                                challengeWebView.destroy();
                            } catch (Exception ignored) {}
                        }
                    };

                    // Encerra automaticamente a WebView auxiliar após validar o token (10s max)
                    view.postDelayed(cleanupChallenge, 10000);

                    challengeWebView.setWebChromeClient(new WebChromeClient() {
                        @Override
                        public void onCloseWindow(WebView window) {
                            cleanupChallenge.run();
                        }

                        @Override
                        public boolean onCreateWindow(WebView v, boolean d, boolean g, android.os.Message m) {
                            return false;
                        }
                    });

                    challengeWebView.setWebViewClient(new android.webkit.WebViewClient() {
                        private boolean isAllowedChallengeUri(Uri uri) {
                            if (uri == null) return false;
                            String scheme = uri.getScheme();
                            if ("about".equalsIgnoreCase(scheme)) return true;
                            if (scheme == null || (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme))) {
                                return false;
                            }
                            String full = uri.toString().toLowerCase();
                            if (StreamProxyWebViewClient.isBlockedAdUrl(full)) {
                                return false;
                            }
                            String host = uri.getHost();
                            if (host == null) return false;
                            String h = host.toLowerCase();
                            return h.contains("superflixapi")
                                    || h.contains("cloudflare.com")
                                    || h.contains("vidlink.pro")
                                    || h.contains("vidsrc.")
                                    || h.contains("multiembed.mov")
                                    || h.contains("streamingnow.mov")
                                    || h.contains("2embed.cc")
                                    || h.contains("warezcdn.");
                        }

                        @Override
                        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                            Uri target = req != null ? req.getUrl() : null;
                            if (!isAllowedChallengeUri(target)) {
                                cleanupChallenge.run();
                                return true;
                            }
                            return false;
                        }

                        @Override
                        public boolean shouldOverrideUrlLoading(WebView v, String url) {
                            Uri target = url != null ? Uri.parse(url) : null;
                            if (!isAllowedChallengeUri(target)) {
                                cleanupChallenge.run();
                                return true;
                            }
                            return false;
                        }

                        @Override
                        public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                            Uri target = url != null ? Uri.parse(url) : null;
                            if (!isAllowedChallengeUri(target)) {
                                cleanupChallenge.run();
                            }
                        }
                    });

                    WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                    transport.setWebView(challengeWebView);
                    resultMsg.sendToTarget();
                    return true;
                }

                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (mCustomView != null) {
                        onHideCustomView();
                        return;
                    }
                    mCustomView = view;
                    mCustomViewCallback = callback;
                    mCustomView.setBackgroundColor(android.graphics.Color.BLACK);
                    mDecorView = (ViewGroup) getWindow().getDecorView();
                    mDecorView.addView(mCustomView, new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                    webView.setVisibility(View.GONE);
                    try {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    } catch (Exception ignored) {}
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                    getWindow().getDecorView().setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    );
                }

                @Override
                public void onHideCustomView() {
                    if (mCustomView == null) return;
                    if (mDecorView != null) {
                        mDecorView.removeView(mCustomView);
                    }
                    mCustomView = null;
                    if (mCustomViewCallback != null) {
                        mCustomViewCallback.onCustomViewHidden();
                        mCustomViewCallback = null;
                    }
                    webView.setVisibility(View.VISIBLE);
                    try {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    } catch (Exception ignored) {}
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                }
            });

            // WebViewClient with Stream Proxy and Ad Navigation Shield
            webView.setWebViewClient(new StreamProxyWebViewClient(bridge));
        }
    }

    public class AndroidBridge {
        @android.webkit.JavascriptInterface
        public void setFullscreen(final boolean enable) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (enable) {
                        try {
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                        } catch (Exception ignored) {}
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                        getWindow().getDecorView().setSystemUiVisibility(
                                View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        );
                    } else {
                        try {
                            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                        } catch (Exception ignored) {}
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                    }
                }
            });
        }

        @android.webkit.JavascriptInterface
        public boolean isNative() {
            return true;
        }
    }

    @Override
    public void onBackPressed() {
        if (mCustomView != null) {
            // Exit fullscreen when user presses Back on TV remote or phone
            if (mCustomViewCallback != null) {
                mCustomViewCallback.onCustomViewHidden();
                mCustomViewCallback = null;
            }
            if (mDecorView != null && mCustomView != null) {
                mDecorView.removeView(mCustomView);
            }
            mCustomView = null;
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setVisibility(View.VISIBLE);
            }
            try {
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            } catch (Exception ignored) {}
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            return;
        }

        super.onBackPressed();
    }

    private static class StreamProxyWebViewClient extends BridgeWebViewClient {
        // Known intrusive ad & commercial video ad networks to block at network layer
        private static final String[] BLOCKED_AD_PATTERNS = {
            "adsterra", "popads", "clickadu", "propellerads", "monetag",
            "exoclick", "adnxs", "histats", "adkeep", "syndication",
            "doubleclick", "trafficjunky", "richaudience", "bet365",
            "1xbet", "blaze", "betano", "onclkds", "clkmc", "go.redirect",
            "directrev", "adtrue", "yllix", "hilltopads", "galaksion",
            "a-ads", "pushwhoosh", "notix", "tsyndicate", "admaven",
            "coinhive", "realsrv", "mcclp", "trafficfactory",
            "googlesyndication", "googleadservices",
            "aniview", "springserve", "spotxchange", "smartadserver",
            "vidazoo", "teads", "pubmatic", "openx", "rubiconproject",
            "criteo", "outbrain", "taboola", "mgid", "inmobi", "vdo.ai",
            "playwire", "connatix", "wurl", "invidi", "adkernel", "tremorvideo",
            "zergnet", "adition", "ad-delivery", "adserver", "adskeeper",
            "adcash", "popcash", "bidvertiser",
            "betfair", "sportingbet", "kto.com", "cassino", "tigrinho",
            "stake.com", "aliexpress.com", "tesla-landing", "aff_short_key", "clickid",
            "imasdk.googleapis.com", "creativecdn", "serving-sys", "adform",
            "adcolony", "applovin", "ironsrc", "fyber", "adpushup", "popmyads",
            "juicyads", "trafficstars", "ero-advertising", "hubvisor"
        };

        public static boolean isBlockedAdUrl(String urlStr) {
            if (urlStr == null) return false;
            String lower = urlStr.toLowerCase();
            for (String adPattern : BLOCKED_AD_PATTERNS) {
                if (lower.contains(adPattern)) {
                    return true;
                }
            }
            return false;
        }

        public StreamProxyWebViewClient(Bridge bridge) {
            super(bridge);
        }

        private boolean handleUrlLoading(WebView view, Uri url, boolean isForMainFrame) {
            if (url == null) return true;
            String scheme = url.getScheme();
            String host = url.getHost();

            // 1. Bloqueia esquemas externos que tentam abrir outros apps (intent://, market://, vnd://, whatsapp://)
            if (scheme != null && !scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https") && !scheme.equalsIgnoreCase("capacitor")) {
                return true;
            }

            // 2. Permite navegação interna legítima do app CineSpartan
            if (host == null || host.equals("localhost") || host.equals("127.0.0.1") || host.contains("cinespartan") || host.contains("cn-spartan") || "capacitor".equalsIgnoreCase(scheme)) {
                return false;
            }

            // 3. Bloqueia qualquer rede de anúncio invasiva conhecida
            String urlStr = url.toString().toLowerCase();
            for (String adPattern : BLOCKED_AD_PATTERNS) {
                if (urlStr.contains(adPattern)) {
                    return true;
                }
            }

            // 4. Se for navegação dentro de um sub-frame (o iframe do player carregando servidores, CDNs e players de streaming):
            // Permite carregar livremente dentro do iframe para que o filme/série e todos os servidores funcionem perfeitamente!
            if (!isForMainFrame) {
                return false;
            }

            // 5. Se for tentativa de navegação no frame principal (o app inteiro) para um site externo:
            // Bloqueia com 'true' para impedir que anúncios sequestrem o app e NUNCA abre o navegador do celular!
            return true;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null || request.getUrl() == null) return true;
            return handleUrlLoading(view, request.getUrl(), request.isForMainFrame());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            if (url == null) return true;
            return handleUrlLoading(view, Uri.parse(url), false);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri != null) {
                String host = uri.getHost();

                // 1. Handle native HLS/IPTV Stream Proxy ANTES do early return de localhost
                if (uri.getPath() != null && uri.getPath().contains("/api/proxy-stream")) {
                    String targetUrl = uri.getQueryParameter("url");
                    if (targetUrl != null && !targetUrl.isEmpty()) {
                        try {
                            URL url = new URL(targetUrl);
                            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                            conn.setRequestMethod("GET");
                            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
                            conn.setRequestProperty("Accept", "*/*");
                            conn.setConnectTimeout(8000);
                            conn.setReadTimeout(12000);
                            conn.setInstanceFollowRedirects(true);
                            conn.connect();

                            int responseCode = conn.getResponseCode();
                            if (responseCode >= 400) {
                                return new WebResourceResponse("text/plain", "UTF-8", responseCode, "Error", null, new ByteArrayInputStream(new byte[0]));
                            }

                            String contentType = conn.getContentType();
                            if (contentType == null) contentType = "video/MP2T";
                            InputStream in = conn.getInputStream();

                            Map<String, String> headers = new HashMap<>();
                            headers.put("Access-Control-Allow-Origin", "*");
                            headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
                            headers.put("Access-Control-Allow-Headers", "*");

                            boolean isM3u8 = targetUrl.contains(".m3u8") || contentType.contains("mpegurl");
                            if (isM3u8) {
                                byte[] rawBytes = readStreamBytes(in);
                                String text = new String(rawBytes, StandardCharsets.UTF_8);

                                StringBuilder sb = new StringBuilder();
                                for (String line : text.split("\n")) {
                                    String trimmed = line.trim();
                                    if (!trimmed.isEmpty() && !trimmed.startsWith("#")) {
                                        String full;
                                        try {
                                            full = trimmed.startsWith("http") ? trimmed : new URL(url, trimmed).toString();
                                        } catch (Exception ex) {
                                            full = trimmed;
                                        }
                                        sb.append("/api/proxy-stream?url=").append(Uri.encode(full)).append("\n");
                                    } else if (trimmed.startsWith("#EXT") && trimmed.contains("URI=\"")) {
                                        sb.append(trimmed.replaceAll("URI=\"([^\"]+)\"", "URI=\"/api/proxy-stream?url=$1\"")).append("\n");
                                    } else {
                                        sb.append(line).append("\n");
                                    }
                                }
                                byte[] rewritten = sb.toString().getBytes(StandardCharsets.UTF_8);
                                return new WebResourceResponse("application/vnd.apple.mpegurl", "UTF-8", 200, "OK", headers, new ByteArrayInputStream(rewritten));
                            }

                            return new WebResourceResponse(contentType, "UTF-8", 200, "OK", headers, in);
                        } catch (Exception e) {
                            e.printStackTrace();
                        }
                    }
                }

                // 2. NUNCA intercepta arquivos internos, APIs essenciais ou provedores de vídeo/catálogo legítimos
                if (host == null || host.equals("localhost") || host.equals("127.0.0.1")
                        || host.contains("cinespartan") || host.contains("cn-spartan")
                        || host.contains("themoviedb.org") || host.contains("tmdb.org")
                        || host.contains("supabase.co") || host.contains("cloudflare.com")
                        || host.contains("superflixapi") || host.contains("vidlink.pro")
                        || host.contains("multiembed.mov") || host.contains("streamingnow.mov")
                        || host.contains("2embed.cc") || host.contains("warezcdn.")
                        || host.contains("vidsrc")) {
                    return super.shouldInterceptRequest(view, request);
                }

                String uriStr = uri.toString().toLowerCase();

                // Fast-path de Mídia: Nunca intercepta fragmentos de vídeo (.ts, .m3u8, .mp4, m4s) para máxima fluidez a 60 FPS e zero buffering
                if (uriStr.endsWith(".ts") || uriStr.endsWith(".m3u8") || uriStr.endsWith(".mp4") 
                        || uriStr.endsWith(".m4s") || uriStr.contains(".m3u8?") || uriStr.contains(".ts?") 
                        || uriStr.contains("/hls/") || uriStr.contains("/segments/")) {
                    return super.shouldInterceptRequest(view, request);
                }

                // Interceptador VAST / VPAID / IMA: Devolve XML VAST vazio para anular vídeos de anúncios instantaneamente
                if (uriStr.contains("/vast") || uriStr.contains("format=vast") || uriStr.contains("output=vast") 
                        || uriStr.contains("/vpaid") || uriStr.contains("imasdk.googleapis.com")) {
                    byte[] emptyVast = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><VAST version=\"3.0\"></VAST>".getBytes(StandardCharsets.UTF_8);
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Access-Control-Allow-Origin", "*");
                    headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
                    return new WebResourceResponse("application/xml", "UTF-8", 200, "OK", headers, new ByteArrayInputStream(emptyVast));
                }

                // Bloqueia scripts de anúncios invasivos conhecidos de forma limpa sem quebrar a execução de players
                for (String pattern : BLOCKED_AD_PATTERNS) {
                    if (uriStr.contains(pattern)) {
                        return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
                    }
                }
            }
            return super.shouldInterceptRequest(view, request);
        }

        private static byte[] readStreamBytes(InputStream in) throws Exception {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            int nRead;
            byte[] data = new byte[8192];
            while ((nRead = in.read(data, 0, data.length)) != -1) {
                buffer.write(data, 0, nRead);
            }
            buffer.flush();
            return buffer.toByteArray();
        }
    }
}
