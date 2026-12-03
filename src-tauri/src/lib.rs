use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;
use tauri::{
  webview::NewWindowResponse,
  Manager, WebviewUrl, WebviewWindowBuilder,
};

const APP_URL: &str = "https://cn-spartan.pages.dev";
const CHROME_UA: &str =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
#[cfg(target_os = "windows")]
const WEBVIEW2_ARGS: &str = "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,ThirdPartyStoragePartitioning,TrackingPrevention";

static CHALLENGE_COUNTER: AtomicUsize = AtomicUsize::new(1);

const TRUSTED_PLAYER_HOSTS: &[&str] = &[
  "cn-spartan.pages.dev",
  "cinespartan",
  "superflixapi",
  "cloudflare.com",
  "challenges.cloudflare.com",
  "vidlink.pro",
  "vidsrc.",
  "multiembed.mov",
  "streamingnow.mov",
  "2embed.cc",
  "warezcdn.",
];

const BLOCKED_AD_PATTERNS: &[&str] = &[
  "adsterra", "popads", "clickadu", "propellerads", "monetag",
  "exoclick", "adnxs", "histats", "adkeep", "syndication",
  "doubleclick", "trafficjunky", "richaudience", "bet365",
  "1xbet", "blaze", "betano", "onclkds", "clkmc", "go.redirect",
  "directrev", "adtrue", "yllix", "hilltopads", "galaksion",
  "a-ads", "pushwhoosh", "notix", "tsyndicate", "admaven",
  "coinhive", "realsrv", "mcclp", "trafficfactory",
  "googlesyndication", "googleadservices", "vidazoo", "teads",
  "pubmatic", "openx", "rubiconproject", "criteo", "outbrain",
  "taboola", "mgid", "inmobi", "vdo.ai", "adcash", "popcash",
  "bidvertiser", "betfair", "sportingbet", "kto.com", "cassino",
  "tigrinho", "stake.com", "aff_short_key", "clickid", "popmyads",
  "juicyads", "trafficstars", "ero-advertising", "hubvisor",
];

fn is_blocked_ad_url(url_str: &str) -> bool {
  let lower = url_str.to_ascii_lowercase();
  BLOCKED_AD_PATTERNS.iter().any(|p| lower.contains(p))
}

fn is_trusted_player_challenge(url: &tauri::Url) -> bool {
  let raw = url.as_str();
  if raw == "about:blank" {
    return true;
  }
  let scheme = url.scheme();
  if scheme != "https" && scheme != "http" {
    return false;
  }
  if is_blocked_ad_url(raw) {
    return false;
  }
  match url.host_str() {
    Some(host) => {
      let lower_host = host.to_ascii_lowercase();
      TRUSTED_PLAYER_HOSTS.iter().any(|h| lower_host.contains(h))
    }
    None => false,
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      let app_handle = app.handle().clone();
      let main_url: tauri::Url = APP_URL.parse().expect("valid APP_URL");

      let mut main_builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(main_url))
        .title("Cine Spartan TV")
        .inner_size(1280.0, 720.0)
        .resizable(true)
        .user_agent(CHROME_UA);

      #[cfg(target_os = "windows")]
      {
        main_builder = main_builder.additional_browser_args(WEBVIEW2_ARGS);
      }

      main_builder
        .on_navigation(|target_url| {
          // No frame principal, bloqueia redirecionamento para redes de propaganda
          if is_blocked_ad_url(target_url.as_str()) {
            return false;
          }
          match target_url.host_str() {
            Some(host) => {
              let h = host.to_ascii_lowercase();
              h.contains("cn-spartan.pages.dev") || h.contains("cinespartan") || h == "localhost"
            }
            None => target_url.as_str() == "about:blank",
          }
        })
        .on_new_window(move |url, features| {
          // Bloqueia qualquer popup externo de propaganda, mas permite janelas auxiliares
          // silenciosas de verificação/token no mesmo contexto de cookies (WebView2) do player
          if is_trusted_player_challenge(&url) {
            let id = CHALLENGE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let label = format!("player-challenge-{id}");
            let cleanup_handle = app_handle.clone();
            let cleanup_label = label.clone();

            let mut builder = WebviewWindowBuilder::new(
              &app_handle,
              &label,
              WebviewUrl::External(url),
            )
            .window_features(features)
            .visible(false)
            .focused(false)
            .skip_taskbar(true)
            .inner_size(420.0, 520.0)
            .user_agent(CHROME_UA);

            #[cfg(target_os = "windows")]
            {
              builder = builder.additional_browser_args(WEBVIEW2_ARGS);
            }

            let builder = builder
            .on_navigation({
              let nav_handle = app_handle.clone();
              let nav_label = label.clone();
              move |next_url| {
                let allowed = is_trusted_player_challenge(next_url);
                if !allowed {
                  if let Some(w) = nav_handle.get_webview_window(&nav_label) {
                    let _ = w.close();
                  }
                }
                allowed
              }
            })
            .on_new_window(|_, _| NewWindowResponse::Deny);

            if let Ok(window) = builder.build() {
              std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(10));
                if let Some(w) = cleanup_handle.get_webview_window(&cleanup_label) {
                  let _ = w.close();
                }
              });
              return NewWindowResponse::Create { window };
            }
          }

          NewWindowResponse::Deny
        })
        .build()?;

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
