import { sb } from './supabase.js';
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
export const getMe = async (uid) => {
  const [p, r] = await Promise.all([sb.from('profiles').select('*').eq('id', uid).single(), sb.from('user_roles').select('role').eq('user_id', uid).single()]);
  return { ...ok(p), role: ok(r).role };
};
export const listSchedules = async () => ok(await sb.from('schedules').select('*').order('created_at', { ascending: false }));
export const listActivities = async () => ok(await sb.from('activities').select('*').order('end_date'));
export const listUsers = async () => {
  const p = ok(await sb.from('profiles').select('*').order('full_name'));
  const r = ok(await sb.from('user_roles').select('user_id,role'));
  return p.map(x => ({ ...x, role: r.find(y => y.user_id === x.id)?.role }));
};
export const saveRow = async (table, row) => {
  const { id, ...v } = row;
  return ok(id ? await sb.from(table).update(v).eq('id', id).select().single() : await sb.from(table).insert(v).select().single());
};
export const delRow = async (table, id) => ok(await sb.from(table).delete().eq('id', id));
export const history = async (id) => ok(await sb.from('activity_history').select('*').eq('activity_id', id).order('created_at', { ascending: false }));
export async function admin(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch('/.netlify/functions/admin-users', { method: 'POST', headers: { authorization: 'Bearer ' + session.access_token }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Falha'); return j;
}
let ch; // canal único: evita duplicidade
export function subscribe(fn) {
  if (ch) sb.removeChannel(ch);
  let t; const f = () => { clearTimeout(t); t = setTimeout(fn, 250); };
  ch = sb.channel('orbita').on('postgres_changes', { event: '*', schema: 'public', table: 'schedules' }, f)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'activities' }, f).subscribe();
}
export const unsubscribe = () => { if (ch) { sb.removeChannel(ch); ch = null; } };

export async function insertMany(table, rows) { return ok(await sb.from(table).insert(rows).select()); }
export async function aiImport(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch('/.netlify/functions/ai-import', { method: 'POST', headers: { authorization: 'Bearer ' + session.access_token }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch { throw new Error('Tempo esgotado ou resposta inválida do servidor'); }
  if (!r.ok) throw new Error(j.error || 'Falha'); return j;
}
