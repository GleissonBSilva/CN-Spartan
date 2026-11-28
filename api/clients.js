// Serverless Cloud Sync for Client Profiles across all devices & Admin Dashboard
// Allows TV Boxes, Web, and Admin Dashboard to share active clients in real-time
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://arckidvhfsffumowjarn.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_L8j30Fn2CUE0OTJgsh3Ipg_IfHZrNFd';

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
    created_at: '2026-11-01T10:00:00.000Z'
  }
];

const TMP_DIR = os.tmpdir();
const PROFILES_FILE = path.join(TMP_DIR, 'spartan_clients.json');
const DELETED_FILE = path.join(TMP_DIR, 'spartan_deleted.json');

const BANNED_MOCKS = ['mock-1', 'mock-2', 'mock-3', 'carlos.spartan@gmail.com', 'mariana.costa@hotmail.com'];

let memoryProfiles = [...SEED_PROFILES];
let deletedAccounts = [...BANNED_MOCKS];

function loadFromDisk() {
  try {
    if (fs.existsSync(PROFILES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryProfiles = parsed;
      }
    }
  } catch {}

  try {
    if (fs.existsSync(DELETED_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DELETED_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        deletedAccounts = parsed;
      }
    }
  } catch {}

  // Garante banimento definitivo dos mockups Carlos e Mariana
  for (const b of BANNED_MOCKS) {
    if (!deletedAccounts.includes(b)) deletedAccounts.push(b);
  }
  memoryProfiles = memoryProfiles.filter(p => !BANNED_MOCKS.includes(p.id) && !BANNED_MOCKS.includes(p.email?.toLowerCase()));

  // Garante coerência entre planos, quantidade de telas e vencimento automático (Trial / Assinatura)
  const nowMs = Date.now();
  memoryProfiles = memoryProfiles.map(p => {
    const plan = String(p.plan_name || '').toUpperCase();
    let screens = Number(p.max_screens || 1);
    if (plan.includes('START') && screens > 1) screens = 1;
    else if (plan.includes('FUNDADOR') && screens < 3) screens = 3;
    else if (plan.includes('PRO') && screens > 2) screens = 2;
    else if (plan.includes('BUSINESS') && screens < 5) screens = 5;

    const isMaster = p.email?.toLowerCase() === 'gleisson1984@gmail.com' || p.role === 'admin';
    const expMs = p.expires_at ? new Date(p.expires_at).getTime() : 0;
    let nextStatus = p.status;
    if (!isMaster && expMs > 0 && expMs <= nowMs && nextStatus === 'ativo') {
      nextStatus = 'vencido';
    }
    return { ...p, max_screens: screens, status: nextStatus };
  });

  // Garante que os perfis seed existam se não tiverem sido deletados
  for (const seed of SEED_PROFILES) {
    const isDeleted = deletedAccounts.includes(seed.id) || deletedAccounts.includes(seed.email.toLowerCase());
    if (!isDeleted && !memoryProfiles.some(p => p.email?.toLowerCase() === seed.email.toLowerCase())) {
      memoryProfiles.push(seed);
    }
  }
  try {
    if (fs.existsSync(DELETED_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DELETED_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        deletedAccounts = parsed;
      }
    }
  } catch {}
}

function saveToDisk() {
  try {
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(memoryProfiles), 'utf8');
  } catch {}
  try {
    fs.writeFileSync(DELETED_FILE, JSON.stringify(deletedAccounts), 'utf8');
  } catch {}
}

// Initial load
loadFromDisk();

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  loadFromDisk();

  // 1. GET: Retorna perfis e contas deletadas/revogadas
  if (req.method === 'GET') {
    // Tenta enriquecer com dados reais do Supabase profiles
    try {
      const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
      const { data: supaProfiles } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (Array.isArray(supaProfiles) && supaProfiles.length > 0) {
        for (const sp of supaProfiles) {
          const idx = memoryProfiles.findIndex(m => m.id === sp.id || (sp.email && m.email?.toLowerCase() === sp.email.toLowerCase()));
          if (idx >= 0) {
            memoryProfiles[idx] = { ...memoryProfiles[idx], ...sp };
          } else {
            memoryProfiles.push(sp);
          }
        }
      }
    } catch (errDb) {
      console.warn('[api/clients] Aviso ao consultar Supabase:', errDb?.message);
    }

    // Purga deletados da lista ativa
    memoryProfiles = memoryProfiles.filter(p => {
      const idMatch = p.id && deletedAccounts.includes(p.id);
      const emailMatch = p.email && deletedAccounts.includes(p.email.toLowerCase().trim());
      return !idMatch && !emailMatch;
    });

    return res.status(200).json({
      profiles: memoryProfiles,
      deleted: deletedAccounts
    });
  }

  // 2. POST / PUT: Registra ou atualiza status do cliente (ativo, suspenso, vencido) e telemetria Web/APK
  if (req.method === 'POST' || req.method === 'PUT') {
    const profile = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!profile || (!profile.id && !profile.email)) {
      return res.status(400).json({ error: 'Dados de perfil inválidos' });
    }

    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = forwarded ? forwarded.split(',')[0].trim() : (req.socket?.remoteAddress || '127.0.0.1');

    const cleanEmail = profile.email ? String(profile.email).toLowerCase().trim() : '';
    const cleanId = profile.id ? String(profile.id) : `usr-${Date.now()}`;
    const isMaster = cleanEmail === 'gleisson1984@gmail.com';

    // Se o Administrador realizou uma atualização/reativação explícita, remove da lista negra
    const isExplicitAdminUpdate = Boolean(profile.admin_updated_at);
    if (isExplicitAdminUpdate || isMaster) {
      if (cleanId) deletedAccounts = deletedAccounts.filter(x => x !== cleanId);
      if (cleanEmail) deletedAccounts = deletedAccounts.filter(x => x !== cleanEmail);
    }

    // Se o cliente foi excluído pelo administrador e não é edição explícita, não pode se auto-promover
    const isDeleted = !isMaster && !isExplicitAdminUpdate && (deletedAccounts.includes(cleanId) || (cleanEmail && deletedAccounts.includes(cleanEmail)));
    if (isDeleted) {
      profile.status = 'vencido';
      profile.is_trial = false;
    }

    // Se active_devices foi enviado, injeta o IP do aparelho no último dispositivo atualizado
    let nextDevices = profile.active_devices;
    if (Array.isArray(nextDevices)) {
      nextDevices = nextDevices.map((d) => ({
        ...d,
        ip: d.ip || clientIp
      }));
    }

    const existingIdx = memoryProfiles.findIndex(
      p => (cleanId && p.id === cleanId) || (cleanEmail && p.email?.toLowerCase() === cleanEmail)
    );

    if (existingIdx >= 0) {
      // Se o cliente já está SUSPENSO, PENDENTE ou VENCIDO, preserva o bloqueio contra telemetria de aparelhos
      const prevStatus = memoryProfiles[existingIdx].status;
      const isCurrentlyLocked = prevStatus === 'suspenso' || prevStatus === 'pendente' || prevStatus === 'vencido';
      const isExplicitAdminStatusUpdate = Boolean(profile.admin_updated_at);

      let targetStatus = profile.status || prevStatus;
      if (isCurrentlyLocked && !isExplicitAdminStatusUpdate) {
        targetStatus = prevStatus;
      }

      // Preserva expires_at e is_trial se for uma simples telemetria sem expiração informada
      const targetExpiresAt = profile.expires_at || memoryProfiles[existingIdx].expires_at;
      const targetExpMs = targetExpiresAt ? new Date(targetExpiresAt).getTime() : 0;
      if (!isMaster && targetExpMs > 0 && targetExpMs <= Date.now() && targetStatus === 'ativo') {
        targetStatus = 'vencido';
      }
      const targetIsTrial = profile.is_trial !== undefined ? Boolean(profile.is_trial) : memoryProfiles[existingIdx].is_trial;
      const targetPlan = profile.plan_name || memoryProfiles[existingIdx].plan_name;
      let targetScreens = profile.max_screens !== undefined ? Number(profile.max_screens) : memoryProfiles[existingIdx].max_screens;

      // Sincroniza telas estritamente com o plano correspondente oficial (a menos que seja edição explícita do Admin)
      if (!isExplicitAdminUpdate) {
        const cleanPlanUpper = String(targetPlan || '').toUpperCase();
        if (cleanPlanUpper.includes('START')) {
          targetScreens = 1;
        } else if (cleanPlanUpper.includes('PRO')) {
          targetScreens = 2;
        } else if (cleanPlanUpper.includes('FUNDADOR')) {
          targetScreens = 3;
        } else if (cleanPlanUpper.includes('BUSINESS')) {
          targetScreens = 5;
        }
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
        updated_at: new Date().toISOString()
      };
    } else {
      // Regra de Negócio Spartan: Novo cadastro NUNCA ganha 30 dias de mês pago automaticamente.
      // O domínio do acesso é exclusivo do Admin. O cliente apenas escolhe o plano.
      // Se for período de teste permitido, ganha estritamente 3 dias com is_trial = true.
      // Se não for teste, entra como 'vencido' aguardando liberação do Admin.
      const isTrial = profile.is_trial !== undefined ? Boolean(profile.is_trial) : true;
      const trialDays = isTrial ? 3 : 0;
      const initialStatus = profile.status ? profile.status : (isTrial ? 'ativo' : 'vencido');
      const initialExpires = profile.expires_at || new Date(Date.now() + trialDays * 86400000).toISOString();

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
        updated_at: new Date().toISOString()
      });
    }

    saveToDisk();
    return res.status(200).json({
      success: true,
      profile: memoryProfiles[existingIdx >= 0 ? existingIdx : 0]
    });
  }

  // 3. DELETE: Revoga acesso imediatamente e coloca na lista negra
  if (req.method === 'DELETE') {
    const query = req.query || {};
    const body = req.body || {};
    const id = query.id || body.id;
    const email = query.email || body.email;

    if (id) deletedAccounts.push(String(id));
    if (email) deletedAccounts.push(String(email).toLowerCase().trim());
    deletedAccounts = Array.from(new Set(deletedAccounts));

    memoryProfiles = memoryProfiles.filter(p => {
      if (id && p.id === id) return false;
      if (email && p.email?.toLowerCase() === String(email).toLowerCase().trim()) return false;
      return true;
    });

    saveToDisk();
    return res.status(200).json({ success: true, deleted: [id, email].filter(Boolean) });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
