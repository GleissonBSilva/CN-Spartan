// Cloudflare Pages Function - Remote App Configuration & Client IP
const OFFICIAL_GITHUB_APK_URL =
  'https://github.com/GleissonBSilva/CN-Spartan/releases/latest/download/CineSpartan.apk';

const DEFAULT_SUPABASE_URL = 'https://arckidvhfsffumowjarn.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_L8j30Fn2CUE0OTJgsh3Ipg_IfHZrNFd';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'Content-Type': 'application/json',
};

const OFFICIAL_DEFAULT_PLANS = [
  {
    id: 'start',
    name: 'SPARTAN START',
    monthlyPrice: 29.9,
    annualPrice: 25.0,
    screens: 1,
    quality: 'Full HD & 4K Ultra HD',
    description: '1 tela individual para smartphone, tablet, PC ou TV Box.',
  },
  {
    id: 'fundador',
    name: 'SPARTAN FUNDADOR',
    badge: '🛡️ VIP Fundador',
    monthlyPrice: 34.9,
    annualPrice: 29.9,
    screens: 3,
    quality: 'Full HD & 4K Ultra HD VIP',
    description:
      'Condição exclusiva vitalícia reservada apenas para clientes fundadores e pioneiros, liberada diretamente pela administração Spartan (3 telas simultâneas).',
    adminOnly: true,
  },
  {
    id: 'pro',
    name: 'SPARTAN PRO',
    badge: 'Mais Escolhido',
    monthlyPrice: 59.9,
    annualPrice: 50.0,
    screens: 2,
    quality: 'Full HD & 4K Ultra HD',
    description: '2 telas simultâneas para Smart TV, TV Box e família.',
  },
  {
    id: 'business',
    name: 'SPARTAN BUSINESS',
    badge: 'Família VIP',
    monthlyPrice: 119.9,
    annualPrice: 99.9,
    screens: 5,
    quality: 'Full HD & 4K Ultra HD',
    description: '5 telas simultâneas em qualquer dispositivo com suporte prioritário.',
  },
];

let memoryConfig = null;

function normalizeApkUrl(u) {
  if (!u || typeof u !== 'string') return OFFICIAL_GITHUB_APK_URL;
  const t = u.trim();
  if (
    !t ||
    t.includes('.vercel.app/cinespartan.apk') ||
    t.includes('.vercel.app/CineSpartan') ||
    t.includes('.vercel.app/downloads/') ||
    t === '/cinespartan.apk' ||
    t === '/downloads/CineSpartan.apk'
  ) {
    return OFFICIAL_GITHUB_APK_URL;
  }
  return t;
}

function ensureFounderInPlans(list) {
  if (!Array.isArray(list) || list.length === 0) return OFFICIAL_DEFAULT_PLANS;
  const hasFounder = list.some(
    (p) => p.id === 'fundador' || String(p.name || '').toUpperCase().includes('FUNDADOR')
  );
  if (!hasFounder) {
    const copy = [...list];
    copy.splice(1, 0, OFFICIAL_DEFAULT_PLANS[1]);
    return copy;
  }
  return list.map((p) => {
    if (p.id === 'fundador' || String(p.name || '').toUpperCase().includes('FUNDADOR')) {
      return {
        ...p,
        screens: Math.max(3, Number(p.screens || 3)),
        adminOnly: true,
      };
    }
    return p;
  });
}

async function fetchFromSupabase(supaUrl, supaKey) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${supaUrl}/rest/v1/system_settings?select=key,value,updated_at`, {
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const settings = {};
    for (const r of rows) {
      if (r.key && r.value) {
        settings[r.key] = { value: r.value, updated_at: r.updated_at };
      }
    }
    return settings;
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  const supaUrl = env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supaKey = env?.SUPABASE_SERVICE_ROLE_KEY || env?.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY;

  const cfIp = request.headers.get('cf-connecting-ip');
  const forwarded = request.headers.get('x-forwarded-for');
  const clientIp = cfIp || (forwarded ? forwarded.split(',')[0].trim() : '127.0.0.1');

  let config = {
    minVersion: '1.0.0',
    latestVersion: '1.0.0',
    forceUpdate: false,
    apkDownloadUrl: OFFICIAL_GITHUB_APK_URL,
    maintenanceMode: false,
    maintenanceMessage:
      'Estamos realizando melhorias programadas nos servidores do Cine Spartan. O aplicativo retornará em instantes!',
    updateMessage:
      'Uma nova versão com melhorias e correções obrigatórias está disponível. Atualize seu aplicativo para continuar assistindo.',
    webAccessEnabled: true,
    apkAccessEnabled: true,
    globalBroadcastMessage: '',
    blockedIps: [],
    blockedDevices: [],
    pixConfig: {
      keyType: 'email',
      key: 'gsroboticmania@gmail.com',
      recipientName: 'Spartan',
      city: 'Manaus',
      customMessage: 'Olá! Segue sua cobrança Pix Cine Spartan para ativação ou renovação imediata:',
    },
    plansConfig: OFFICIAL_DEFAULT_PLANS,
    trialConfig: {
      enabled: true,
      days: 3,
      trial_days: 3,
    },
    financialCharges: [],
    last_saved_at: null,
  };

  if (memoryConfig) {
    config = { ...config, ...memoryConfig };
  }

  if (request.method === 'POST' || request.method === 'PUT') {
    let body = {};
    try {
      body = await request.json();
    } catch {}

    if (body && typeof body === 'object') {
      const savedPlans =
        Array.isArray(body.plansConfig) && body.plansConfig.length > 0
          ? ensureFounderInPlans(body.plansConfig)
          : config.plansConfig;

      const nextConfig = {
        ...config,
        minVersion: body.minVersion || config.minVersion,
        latestVersion: body.latestVersion || config.latestVersion,
        forceUpdate: body.forceUpdate !== undefined ? Boolean(body.forceUpdate) : config.forceUpdate,
        apkDownloadUrl: normalizeApkUrl(body.apkDownloadUrl || config.apkDownloadUrl),
        maintenanceMode:
          body.maintenanceMode !== undefined ? Boolean(body.maintenanceMode) : config.maintenanceMode,
        maintenanceMessage: body.maintenanceMessage || config.maintenanceMessage,
        updateMessage: body.updateMessage || config.updateMessage,
        webAccessEnabled:
          body.webAccessEnabled !== undefined ? Boolean(body.webAccessEnabled) : config.webAccessEnabled,
        apkAccessEnabled:
          body.apkAccessEnabled !== undefined ? Boolean(body.apkAccessEnabled) : config.apkAccessEnabled,
        globalBroadcastMessage:
          body.globalBroadcastMessage !== undefined
            ? String(body.globalBroadcastMessage)
            : config.globalBroadcastMessage,
        blockedIps: Array.isArray(body.blockedIps) ? body.blockedIps : config.blockedIps || [],
        blockedDevices: Array.isArray(body.blockedDevices)
          ? body.blockedDevices
          : config.blockedDevices || [],
        pixConfig:
          body.pixConfig && typeof body.pixConfig === 'object'
            ? {
                keyType: body.pixConfig.keyType || config.pixConfig?.keyType || 'email',
                key: String(body.pixConfig.key || config.pixConfig?.key || '').trim(),
                recipientName: String(
                  body.pixConfig.recipientName || config.pixConfig?.recipientName || 'Spartan'
                ).trim(),
                city: String(body.pixConfig.city || config.pixConfig?.city || 'Manaus').trim(),
                customMessage: String(
                  body.pixConfig.customMessage || config.pixConfig?.customMessage || ''
                ),
              }
            : config.pixConfig,
        plansConfig: savedPlans,
        trialConfig:
          body.trialConfig && typeof body.trialConfig === 'object' ? body.trialConfig : config.trialConfig,
        financialCharges: Array.isArray(body.financialCharges)
          ? body.financialCharges
          : config.financialCharges,
        last_saved_at: new Date().toISOString(),
      };

      memoryConfig = nextConfig;
      config = nextConfig;
    }

    return new Response(JSON.stringify({ success: true, ...config }), {
      status: 200,
      headers: CORS_HEADERS,
    });
  }

  const supabaseSettings = await fetchFromSupabase(supaUrl, supaKey);
  if (supabaseSettings) {
    if (supabaseSettings.pix_config?.value?.key) {
      config.pixConfig = { ...config.pixConfig, ...supabaseSettings.pix_config.value };
    }
    if (supabaseSettings.app_security_config?.value) {
      config = { ...config, ...supabaseSettings.app_security_config.value };
    }
    if (
      Array.isArray(supabaseSettings.plans_config?.value) &&
      supabaseSettings.plans_config.value.length > 0
    ) {
      config.plansConfig = ensureFounderInPlans(supabaseSettings.plans_config.value);
    }
    if (supabaseSettings.trial_config?.value) {
      config.trialConfig = supabaseSettings.trial_config.value;
    }
    if (Array.isArray(supabaseSettings.financial_charges?.value)) {
      config.financialCharges = supabaseSettings.financial_charges.value;
    }
  }

  config.apkDownloadUrl = normalizeApkUrl(config.apkDownloadUrl);
  config.plansConfig = ensureFounderInPlans(config.plansConfig);

  return new Response(JSON.stringify({ ...config, clientIp }), {
    status: 200,
    headers: CORS_HEADERS,
  });
}
