import { createClient } from '@supabase/supabase-js';
const json = (s, b) => ({ statusCode: s, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
export async function handler(ev) {
  if (ev.httpMethod !== 'POST') return json(405, { error: 'Método não permitido' });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL } = process.env;
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const token = (ev.headers.authorization || '').replace('Bearer ', '');
  const { data: u } = await db.auth.getUser(token);
  if (!u?.user) return json(401, { error: 'Sessão inválida' });
  const { data: me } = await db.from('user_roles').select('role').eq('user_id', u.user.id).single();
  const { data: mp } = await db.from('profiles').select('active').eq('id', u.user.id).single();
  if (me?.role !== 'admin' || !mp?.active) return json(403, { error: 'Apenas administradores' });
  let b; try { b = JSON.parse(ev.body); } catch { return json(400, { error: 'Requisição inválida' }); }
  try {
    if (b.action === 'invite') {
      if (!b.email) return json(400, { error: 'E-mail obrigatório' });
      const { error } = await db.auth.admin.inviteUserByEmail(b.email, { data: { full_name: b.full_name || '' }, redirectTo: SITE_URL });
      if (error) throw error;
    } else if (b.action === 'role') {
      if (b.user_id === u.user.id) return json(400, { error: 'Você não pode alterar a própria função' });
      if (!['admin', 'editor', 'viewer'].includes(b.role)) return json(400, { error: 'Função inválida' });
      const { error } = await db.from('user_roles').update({ role: b.role, created_by: u.user.id }).eq('user_id', b.user_id);
      if (error) throw error;
    } else if (b.action === 'active') {
      const { error } = await db.from('profiles').update({ active: !!b.active }).eq('id', b.user_id);
      if (error) throw error;
    } else return json(400, { error: 'Ação desconhecida' });
    return json(200, { ok: true });
  } catch (e) { return json(400, { error: e.message }); }
}
