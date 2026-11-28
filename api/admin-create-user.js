// Endpoint serverless para criação de usuário e aprovação de solicitações pelo Admin
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://arckidvhfsffumowjarn.supabase.co';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_L8j30Fn2CUE0OTJgsh3Ipg_IfHZrNFd';
const SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const TMP_DIR = os.tmpdir();
const PROFILES_FILE = path.join(TMP_DIR, 'spartan_clients.json');

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const {
      email,
      password,
      full_name,
      whatsapp,
      plan_name = 'SPARTAN PRO',
      max_screens = 2,
      days = 30,
      is_trial = false,
      requestId
    } = body;

    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'E-mail é obrigatório' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + (Number(days) || 30));

    // 1. Cliente Supabase (Admin com Service Role se disponível, ou Anon com RLS)
    const clientKey = SUPABASE_SERVICE_ROLE || SUPABASE_ANON_KEY;
    const supabase = createClient(SUPABASE_URL, clientKey, {
      auth: { persistSession: false }
    });

    let userId = null;

    // Se temos service_role, tenta criar usuário oficial no Auth do Supabase
    if (SUPABASE_SERVICE_ROLE) {
      try {
        const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
          email: cleanEmail,
          password: password || 'Spartan@' + Math.random().toString(36).substring(2, 8),
          email_confirm: true,
          user_metadata: {
            full_name: full_name || '',
            whatsapp: whatsapp || '',
            plan_name,
            max_screens: Number(max_screens)
          }
        });

        if (authErr) {
          console.warn('[Admin Create User] Aviso ao criar em auth.admin:', authErr.message);
          // Se já existe, tenta buscar o ID existente
          if (authErr.message.includes('already registered') || authErr.code === 'email_exists') {
            const { data: listData } = await supabase.auth.admin.listUsers();
            const existing = listData?.users?.find(u => u.email?.toLowerCase() === cleanEmail);
            if (existing) userId = existing.id;
          }
        } else if (authUser?.user) {
          userId = authUser.user.id;
        }
      } catch (errAuth) {
        console.warn('[Admin Create User] Exceção em auth.admin:', errAuth);
      }
    }

    // Se não obteve userId via auth.admin, gera UUID compatível
    if (!userId) {
      userId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'usr-' + Date.now();
    }

    const profileData = {
      id: userId,
      email: cleanEmail,
      full_name: full_name ? String(full_name).trim() : null,
      whatsapp: whatsapp ? String(whatsapp).trim() : null,
      role: 'client',
      status: 'ativo',
      plan_name: String(plan_name),
      max_screens: Number(max_screens),
      expires_at: expiryDate.toISOString(),
      is_trial: Boolean(is_trial),
      trial_used: Boolean(is_trial),
      admin_updated_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    };

    // 2. Persistência na tabela 'profiles' do Supabase
    let supaError = null;
    try {
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (existingProfile?.id) {
        const { error: updateErr } = await supabase
          .from('profiles')
          .update(profileData)
          .eq('id', existingProfile.id);
        if (updateErr) supaError = updateErr;
      } else {
        const { error: insertErr } = await supabase
          .from('profiles')
          .insert(profileData);
        if (insertErr) supaError = insertErr;
      }
    } catch (e) {
      supaError = e;
    }

    // 3. Se veio de uma solicitação de cadastro ('signup_requests'), marca como aprovada
    if (requestId) {
      try {
        await supabase
          .from('signup_requests')
          .update({ status: 'approved' })
          .eq('id', requestId);
      } catch {}
    }

    // 4. Salva no cache local de clientes compartilhado (/tmp)
    try {
      let list = [];
      if (fs.existsSync(PROFILES_FILE)) {
        list = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8') || '[]');
      }
      list = list.filter(p => p.email?.toLowerCase() !== cleanEmail && p.id !== userId);
      list.unshift(profileData);
      fs.writeFileSync(PROFILES_FILE, JSON.stringify(list), 'utf8');
    } catch {}

    return res.status(200).json({
      success: true,
      profile: profileData,
      supabaseError: supaError ? (supaError.message || String(supaError)) : null,
      message: 'Cliente cadastrado e liberado com sucesso!'
    });
  } catch (err) {
    console.error('[Admin Create User Error]:', err);
    return res.status(500).json({
      error: 'Erro interno ao processar criação de usuário: ' + (err.message || String(err))
    });
  }
}
