// Cloudflare Pages Function - Admin Create User & Approve Signup Requests
const DEFAULT_SUPABASE_URL = 'https://arckidvhfsffumowjarn.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_L8j30Fn2CUE0OTJgsh3Ipg_IfHZrNFd';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Content-Type': 'application/json',
};

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método não permitido' }), {
      status: 405,
      headers: CORS_HEADERS,
    });
  }

  const supaUrl = env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supaAnonKey = env?.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const supaServiceRole = env?.SUPABASE_SERVICE_ROLE_KEY || '';
  const clientKey = supaServiceRole || supaAnonKey;

  try {
    const body = await request.json().catch(() => ({}));
    const {
      email,
      password,
      full_name,
      whatsapp,
      plan_name = 'SPARTAN PRO',
      max_screens = 2,
      days = 30,
      is_trial = false,
      requestId,
    } = body || {};

    if (!email || !String(email).trim()) {
      return new Response(JSON.stringify({ error: 'E-mail é obrigatório' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + (Number(days) || 30));

    let userId = null;

    if (supaServiceRole) {
      try {
        const authRes = await fetch(`${supaUrl}/auth/v1/admin/users`, {
          method: 'POST',
          headers: {
            apikey: supaServiceRole,
            Authorization: `Bearer ${supaServiceRole}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: cleanEmail,
            password: password || 'Spartan@' + Math.random().toString(36).substring(2, 8),
            email_confirm: true,
            user_metadata: {
              full_name: full_name || '',
              whatsapp: whatsapp || '',
              plan_name,
              max_screens: Number(max_screens),
            },
          }),
        });

        const authData = await authRes.json().catch(() => ({}));
        if (authRes.ok && authData?.id) {
          userId = authData.id;
        } else if (authRes.ok && authData?.user?.id) {
          userId = authData.user.id;
        } else {
          const listRes = await fetch(`${supaUrl}/auth/v1/admin/users`, {
            headers: {
              apikey: supaServiceRole,
              Authorization: `Bearer ${supaServiceRole}`,
            },
          });
          const listData = await listRes.json().catch(() => ({}));
          const existing = listData?.users?.find((u) => u.email?.toLowerCase() === cleanEmail);
          if (existing?.id) userId = existing.id;
        }
      } catch {}
    }

    if (!userId) {
      userId =
        typeof crypto !== 'undefined' && crypto.randomUUID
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
      created_at: new Date().toISOString(),
    };

    let supaError = null;
    try {
      const checkRes = await fetch(
        `${supaUrl}/rest/v1/profiles?select=id&email=ilike.${encodeURIComponent(cleanEmail)}&limit=1`,
        {
          headers: {
            apikey: clientKey,
            Authorization: `Bearer ${clientKey}`,
          },
        }
      );
      const existingRows = await checkRes.json().catch(() => []);
      const existingId = Array.isArray(existingRows) && existingRows[0]?.id;

      if (existingId) {
        const { id: _ignoreId, ...updateFields } = profileData;
        const updRes = await fetch(
          `${supaUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(existingId)}`,
          {
            method: 'PATCH',
            headers: {
              apikey: clientKey,
              Authorization: `Bearer ${clientKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify(updateFields),
          }
        );
        if (!updRes.ok) {
          supaError = await updRes.text();
        } else {
          profileData.id = existingId;
        }
      } else {
        const insRes = await fetch(`${supaUrl}/rest/v1/profiles`, {
          method: 'POST',
          headers: {
            apikey: clientKey,
            Authorization: `Bearer ${clientKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(profileData),
        });
        if (!insRes.ok) {
          supaError = await insRes.text();
        }
      }
    } catch (e) {
      supaError = e?.message || String(e);
    }

    if (requestId) {
      try {
        await fetch(
          `${supaUrl}/rest/v1/signup_requests?id=eq.${encodeURIComponent(String(requestId))}`,
          {
            method: 'PATCH',
            headers: {
              apikey: clientKey,
              Authorization: `Bearer ${clientKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ status: 'approved' }),
          }
        );
      } catch {}
    }

    return new Response(
      JSON.stringify({
        success: true,
        profile: profileData,
        supabaseError: supaError || null,
        message: 'Cliente cadastrado e liberado com sucesso!',
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: 'Erro interno ao processar criação de usuário: ' + (err?.message || String(err)),
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
