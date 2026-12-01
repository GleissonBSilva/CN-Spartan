// Cloudflare Pages Function - Cloud Sync for Client Profiles across Web, TV Box & Admin
const DEFAULT_SUPABASE_URL = 'https://arckidvhfsffumowjarn.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_L8j30Fn2CUE0OTJgsh3Ipg_IfHZrNFd';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'Content-Type': 'application/json',
};

const SEED_PROFILES = [
  {
    id: 'master-admin-gleisson',
    email: 'gleisson1984@gmail.com',
    full_name: 'Gleisson Silva (Master Admin)',
    whatsapp: '(92) 99374-6740',
    role: 'admin',
    status: 'ativo',
    plan_name: 'SPARTAN BUSINESS',
    max_screens: 5,
    is_trial: false,
    trial_used: true,
    expires_at: '2028-12-31T23:59:59.000Z',
    created_at: '2026-11-01T10:00:00.000Z',
  },
];

const BANNED_MOCKS = [
  'mock-1',
  'mock-2',
  'mock-3',
  'carlos.spartan@gmail.com',
  'mariana.costa@hotmail.com',
];

let memoryProfiles = [...SEED_PROFILES];
let deletedAccounts = [...BANNED_MOCKS];

function normalizeMemoryState() {
  for (const b of BANNED_MOCKS) {
    if (!deletedAccounts.includes(b)) deletedAccounts.push(b);
  }
  memoryProfiles = memoryProfiles.filter(
    (p) => !BANNED_MOCKS.includes(p.id) && !BANNED_MOCKS.includes(p.email?.toLowerCase())
  );

  const nowMs = Date.now();
  memoryProfiles = memoryProfiles.map((p) => {
    const rawScreens = Number(p.max_screens);
    let screens;
    if (!isNaN(rawScreens) && rawScreens >= 1) {
      screens = rawScreens;
    } else {
      const plan = String(p.plan_name || '').toUpperCase();
      if (plan.includes('BUSINESS')) screens = 5;
      else if (plan.includes('FUNDADOR')) screens = 3;
      else if (plan.includes('PRO')) screens = 2;
      else screens = 1;
    }

    const isMaster = p.email?.toLowerCase() === 'gleisson1984@gmail.com' || p.role === 'admin';
    const expMs = p.expires_at ? new Date(p.expires_at).getTime() : 0;
    let nextStatus = p.status;
    if (!isMaster && expMs > 0 && expMs <= nowMs && nextStatus === 'ativo') {
      nextStatus = 'vencido';
    }
    return { ...p, max_screens: screens, status: nextStatus };
  });

  for (const seed of SEED_PROFILES) {
    const isDeleted =
      deletedAccounts.includes(seed.id) || deletedAccounts.includes(seed.email.toLowerCase());
    if (!isDeleted && !memoryProfiles.some((p) => p.email?.toLowerCase() === seed.email.toLowerCase())) {
      memoryProfiles.push(seed);
    }
  }
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  const supaUrl = env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supaKey =
    env?.SUPABASE_SERVICE_ROLE_KEY || env?.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY;

  normalizeMemoryState();

  if (request.method === 'GET') {
    try {
      const res = await fetch(`${supaUrl}/rest/v1/profiles?select=*&order=created_at.desc`, {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
      });
      if (res.ok) {
        const supaProfiles = await res.json();
        if (Array.isArray(supaProfiles) && supaProfiles.length > 0) {
          for (const sp of supaProfiles) {
            const idx = memoryProfiles.findIndex(
              (m) =>
                m.id === sp.id ||
                (sp.email && m.email?.toLowerCase() === sp.email.toLowerCase())
            );
            if (idx >= 0) {
              memoryProfiles[idx] = { ...memoryProfiles[idx], ...sp };
            } else {
              memoryProfiles.push(sp);
            }
          }
        }
      }
    } catch {}

    memoryProfiles = memoryProfiles.filter((p) => {
      const idMatch = p.id && deletedAccounts.includes(p.id);
      const emailMatch = p.email && deletedAccounts.includes(p.email.toLowerCase().trim());
      return !idMatch && !emailMatch;
    });

    return new Response(
      JSON.stringify({ profiles: memoryProfiles, deleted: deletedAccounts }),
      { status: 200, headers: CORS_HEADERS }
    );
  }

  if (request.method === 'POST' || request.method === 'PUT') {
    let profile = null;
    try {
      profile = await request.json();
    } catch {}

    if (!profile || (!profile.id && !profile.email)) {
      return new Response(JSON.stringify({ error: 'Dados de perfil inválidos' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    const cfIp = request.headers.get('cf-connecting-ip');
    const forwarded = request.headers.get('x-forwarded-for');
    const clientIp = cfIp || (forwarded ? forwarded.split(',')[0].trim() : '127.0.0.1');

    const cleanEmail = profile.email ? String(profile.email).toLowerCase().trim() : '';
    const cleanId = profile.id ? String(profile.id) : `usr-${Date.now()}`;
    const isMaster = cleanEmail === 'gleisson1984@gmail.com';
    const isExplicitAdminUpdate = Boolean(profile.admin_updated_at);

    if (isExplicitAdminUpdate || isMaster) {
      if (cleanId) deletedAccounts = deletedAccounts.filter((x) => x !== cleanId);
      if (cleanEmail) deletedAccounts = deletedAccounts.filter((x) => x !== cleanEmail);
    }

    const isDeleted =
      !isMaster &&
      !isExplicitAdminUpdate &&
      (deletedAccounts.includes(cleanId) || (cleanEmail && deletedAccounts.includes(cleanEmail)));
    if (isDeleted) {
      profile.status = 'vencido';
      profile.is_trial = false;
    }

    let nextDevices = profile.active_devices;
    if (Array.isArray(nextDevices)) {
      nextDevices = nextDevices.map((d) => ({ ...d, ip: d.ip || clientIp }));
    }

    const existingIdx = memoryProfiles.findIndex(
      (p) => (cleanId && p.id === cleanId) || (cleanEmail && p.email?.toLowerCase() === cleanEmail)
    );

    if (existingIdx >= 0) {
      const prevStatus = memoryProfiles[existingIdx].status;
      const isCurrentlyLocked =
        prevStatus === 'suspenso' || prevStatus === 'pendente' || prevStatus === 'vencido';

      let targetStatus = profile.status || prevStatus;
      if (isCurrentlyLocked && !isExplicitAdminUpdate) {
        targetStatus = prevStatus;
      }

      const targetExpiresAt = profile.expires_at || memoryProfiles[existingIdx].expires_at;
      const targetExpMs = targetExpiresAt ? new Date(targetExpiresAt).getTime() : 0;
      if (!isMaster && targetExpMs > 0 && targetExpMs <= Date.now() && targetStatus === 'ativo') {
        targetStatus = 'vencido';
      }
      const targetIsTrial =
        profile.is_trial !== undefined ? Boolean(profile.is_trial) : memoryProfiles[existingIdx].is_trial;
      const targetPlan = profile.plan_name || memoryProfiles[existingIdx].plan_name;
      const rawScreens = Number(
        profile.max_screens !== undefined ? profile.max_screens : memoryProfiles[existingIdx].max_screens
      );
      let targetScreens;
      if (!isNaN(rawScreens) && rawScreens >= 1) {
        targetScreens = rawScreens;
      } else {
        const cleanPlanUpper = String(targetPlan || '').toUpperCase();
        if (cleanPlanUpper.includes('BUSINESS')) targetScreens = 5;
        else if (cleanPlanUpper.includes('FUNDADOR')) targetScreens = 3;
        else if (cleanPlanUpper.includes('PRO')) targetScreens = 2;
        else targetScreens = 1;
      }

      memoryProfiles[existingIdx] = {
        ...memoryProfiles[existingIdx],
        ...profile,
        status: targetStatus,
        expires_at: targetExpiresAt,
        is_trial: targetIsTrial,
        plan_name: targetPlan,
        max_screens: targetScreens,
        admin_updated_at: profile.admin_updated_at || memoryProfiles[existingIdx].admin_updated_at,
        ...(nextDevices !== undefined ? { active_devices: nextDevices } : {}),
        last_ip: profile.last_ip || clientIp || memoryProfiles[existingIdx].last_ip,
        id: cleanId || memoryProfiles[existingIdx].id,
        email: cleanEmail || memoryProfiles[existingIdx].email,
        updated_at: new Date().toISOString(),
      };
    } else {
      const isTrial = profile.is_trial !== undefined ? Boolean(profile.is_trial) : true;
      const trialDays = isTrial ? 3 : 0;
      const initialStatus = profile.status ? profile.status : isTrial ? 'ativo' : 'vencido';
      const initialExpires =
        profile.expires_at || new Date(Date.now() + trialDays * 86400000).toISOString();

      const initialPlan = profile.plan_name || 'SPARTAN START';
      const initialPlanUpper = initialPlan.toUpperCase();
      let initialScreens = Number(profile.max_screens || 1);
      if (initialPlanUpper.includes('START')) initialScreens = 1;
      else if (initialPlanUpper.includes('PRO')) initialScreens = 2;
      else if (initialPlanUpper.includes('BUSINESS')) initialScreens = 5;

      memoryProfiles.unshift({
        id: cleanId,
        email: cleanEmail,
        full_name: profile.full_name || profile.name || cleanEmail.split('@')[0],
        whatsapp: profile.whatsapp || profile.phone || '',
        role: profile.role || 'client',
        status: initialStatus,
        plan_name: initialPlan,
        max_screens: initialScreens,
        is_trial: isTrial,
        trial_used: Boolean(profile.trial_used),
        active_devices: Array.isArray(nextDevices) ? nextDevices : [],
        last_platform: profile.last_platform || 'web',
        last_ip: clientIp,
        last_seen_at: profile.last_seen_at || new Date().toISOString(),
        expires_at: initialExpires,
        created_at: profile.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        profile: memoryProfiles[existingIdx >= 0 ? existingIdx : 0],
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  }

  if (request.method === 'DELETE') {
    const reqUrl = new URL(request.url);
    let body = {};
    try {
      body = await request.json();
    } catch {}
    const id = reqUrl.searchParams.get('id') || body.id;
    const email = reqUrl.searchParams.get('email') || body.email;

    if (id) deletedAccounts.push(String(id));
    if (email) deletedAccounts.push(String(email).toLowerCase().trim());
    deletedAccounts = Array.from(new Set(deletedAccounts));

    memoryProfiles = memoryProfiles.filter((p) => {
      if (id && p.id === id) return false;
      if (email && p.email?.toLowerCase() === String(email).toLowerCase().trim()) return false;
      return true;
    });

    return new Response(
      JSON.stringify({ success: true, deleted: [id, email].filter(Boolean) }),
      { status: 200, headers: CORS_HEADERS }
    );
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), {
    status: 405,
    headers: CORS_HEADERS,
  });
}
