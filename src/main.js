import './styles/main.css';
import { sb } from './services/supabase.js';
import * as D from './services/data.js';
import { esc, today, fmt, SS, AS, PR, schedStatus, actStatus, progress, csv, download } from './utils/helpers.js';

const $app = document.getElementById('app');
const S = { me: null, sch: [], act: [], users: [], route: 'geral', arg: null, calMonth: new Date(), f: {} };
const can = () => ['admin', 'editor'].includes(S.me?.role);
const ownerName = o => (o.owner_id && S.users.find(u => u.id === o.owner_id)?.full_name) || o.owner_external_name || '—';

function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.getElementById('toasts').append(t); setTimeout(() => t.remove(), 4000); }
function modal(html, onReady) { const o = document.createElement('div'); o.className = 'ov'; o.innerHTML = `<div class="modal">${html}</div>`; o.addEventListener('mousedown', e => { if (e.target === o) o.remove(); }); document.body.append(o); onReady?.(o); return o; }
const confirmBox = (msg) => new Promise(res => { const o = modal(`<p>${esc(msg)}</p><div class="bar"><button class="btn bad" id="y">Confirmar</button><button class="btn sec" id="n">Cancelar</button></div>`, o => { o.querySelector('#y').onclick = () => { o.remove(); res(true); }; o.querySelector('#n').onclick = () => { o.remove(); res(false); }; }); });
async function run(fn, okMsg) { try { await fn(); if (okMsg) toast(okMsg); await load(); } catch (e) { toast('Não foi possível concluir: ' + e.message, true); return false; } return true; }

/* ---------- Auth ---------- */
function loginView(msg = '') {
  $app.innerHTML = `<div class="login"><form class="box" id="lf"><img src="/assets/unidasul-logo.webp" alt="UnidaSul | Inteligência Comercial"><h1>ORBITA — Gestão de Cronogramas</h1><p>${esc(msg)}</p>
  <input type="email" id="em" placeholder="E-mail" required><input type="password" id="pw" placeholder="Senha" required>
  <button class="btn">Entrar</button><button type="button" class="btn sec" id="rec">Recuperar senha</button></form></div>`;
  document.getElementById('lf').onsubmit = async e => { e.preventDefault(); const { error } = await sb.auth.signInWithPassword({ email: em.value, password: pw.value }); if (error) toast('E-mail ou senha incorretos', true); };
  document.getElementById('rec').onclick = async () => { if (!em.value) return toast('Informe o e-mail para recuperar a senha', true); const { error } = await sb.auth.resetPasswordForEmail(em.value, { redirectTo: location.origin }); error ? toast(error.message, true) : toast('Enviamos um link de recuperação para o e-mail'); };
}
function newPasswordView() {
  $app.innerHTML = `<div class="login"><form class="box" id="nf"><img src="/assets/unidasul-logo.webp" alt="UnidaSul"><h1>Defina sua nova senha</h1><input type="password" id="np" minlength="8" placeholder="Nova senha (mín. 8)" required><button class="btn">Salvar senha</button></form></div>`;
  document.getElementById('nf').onsubmit = async e => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: np.value }); if (error) return toast(error.message, true); toast('Senha atualizada'); start(); };
}
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { D.unsubscribe(); return loginView(); }
  try { S.me = await D.getMe(session.user.id); } catch { await sb.auth.signOut(); return loginView('Falha ao carregar seu perfil.'); }
  if (!S.me.active) { await sb.auth.signOut(); return loginView('Usuário desativado. Fale com um administrador.'); }
  await load(true); D.subscribe(() => load());
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') newPasswordView(); else if (ev === 'SIGNED_OUT') { S.me = null; loginView(); } else if (ev === 'SIGNED_IN' && !S.me) start(); });
start();

async function load(first) {
  try { [S.sch, S.act, S.users] = await Promise.all([D.listSchedules(), D.listActivities(), D.listUsers()]); }
  catch (e) { toast('Falha de conexão: ' + e.message, true); if (first) return; }
  render();
}

/* ---------- Layout ---------- */
const NAV = [['geral', 'Visão Geral'], ['cronogramas', 'Cronogramas'], ['atividades', 'Atividades'], ['calendario', 'Calendário'], ['responsaveis', 'Responsáveis'], ['relatorios', 'Relatórios'], ['admin', 'Administração']];
function go(r, a) { S.route = r; S.arg = a ?? null; render(); }
function render() {
  if (!S.me) return;
  const nav = NAV.filter(n => n[0] !== 'admin' || S.me.role === 'admin').map(([k, l]) => `<a data-r="${k}" class="${S.route === k || (S.route === 'detalhe' && k === 'cronogramas') ? 'on' : ''}">${l}</a>`).join('');
  $app.innerHTML = `<div class="shell"><aside><img src="/assets/unidasul-logo.webp" alt="UnidaSul"><div class="brand">ORBITA<br><small>Gestão de Cronogramas</small></div>${nav}
  <div class="me">${esc(S.me.full_name || S.me.email)}<br>${esc(S.me.role)}<br><a id="out">Sair</a></div></aside><main id="m"></main></div>`;
  document.querySelectorAll('aside a[data-r]').forEach(a => a.onclick = () => go(a.dataset.r));
  document.getElementById('out').onclick = () => sb.auth.signOut();
  const V = { geral, cronogramas, detalhe, atividades, calendario, responsaveis, relatorios, admin }[S.route] || geral;
  V(document.getElementById('m'));
}
const tag = (k, map) => `<span class="tag ${k}">${esc(map[k] ?? k)}</span>`;
const prog = p => `<div class="prog"><i style="width:${p}%"></i></div>`;
const actsOf = id => S.act.filter(a => a.schedule_id === id);
const live = () => S.sch.filter(s => !s.archived_at);

/* ---------- Visão Geral ---------- */
function geral(m) {
  const sc = live(), ac = S.act.filter(a => sc.some(s => s.id === a.schedule_id));
  if (!sc.length) return m.innerHTML = `<div class="empty"><h2>Nenhum cronograma ainda</h2><p>Crie o primeiro cronograma para começar a acompanhar atividades e prazos.</p>${can() ? '<button class="btn" id="n">Criar cronograma</button>' : ''}</div>`, m.querySelector('#n')?.addEventListener('click', () => schedForm());
  const cs = k => sc.filter(s => schedStatus(s) === k).length, as = k => ac.filter(a => actStatus(a) === k).length;
  const k = (l, v, c = '') => `<div class="card kpi ${c}"><b>${v}</b>${l}</div>`;
  const bars = (items) => { const mx = Math.max(1, ...items.map(i => i[1])); return items.map(([l, v]) => `<div class="hb"><span>${l}</span><div><i style="width:${v / mx * 100}%"></i></div><b>${v}</b></div>`).join(''); };
  const soon = ac.filter(a => a.status !== 'concluida' && a.end_date >= today() && a.end_date <= addDays(7));
  const late = ac.filter(a => actStatus(a) === 'atrasada'), blk = ac.filter(a => a.status === 'bloqueada');
  const low = sc.filter(s => s.status === 'em_andamento' && actsOf(s.id).length && progress(actsOf(s.id)) < 30);
  const li = (a) => `<div class="att" data-a="${a.id}"><span>${esc(a.name)}</span><span>${fmt(a.end_date)}</span></div>`;
  m.innerHTML = `<h2>Visão Geral</h2><div class="kpis">${k('Cronogramas', sc.length)}${k('Em andamento', cs('em_andamento'))}${k('Concluídos', cs('concluido'))}${k('Atrasados', cs('atrasado'), 'red')}
  ${k('Atividades', ac.length)}${k('Concluídas', as('concluida'))}${k('Em andamento', as('em_andamento'))}${k('Atrasadas', as('atrasada'), 'red')}${k('Conclusão geral', progress(ac) + '%', 'gold')}</div>
  <div class="grid2"><div class="card"><b>Cronogramas por status</b>${bars(Object.keys(SS).map(x => [SS[x], cs(x)]))}</div>
  <div class="card"><b>Atividades por status</b>${bars(Object.keys(AS).map(x => [AS[x], as(x)]))}</div>
  <div class="card"><b>Atividades por prioridade</b>${bars(Object.keys(PR).map(x => [PR[x], ac.filter(a => a.priority === x).length]))}</div>
  <div class="card"><b>Pontos de Atenção</b><p><small>Atrasadas (${late.length})</small></p>${late.slice(0, 5).map(li).join('') || '<small>Nenhuma</small>'}
  <p><small>Vencem em 7 dias (${soon.length})</small></p>${soon.slice(0, 5).map(li).join('') || '<small>Nenhuma</small>'}
  <p><small>Bloqueadas (${blk.length})</small></p>${blk.slice(0, 5).map(li).join('') || '<small>Nenhuma</small>'}
  <p><small>Cronogramas com baixa conclusão (${low.length})</small></p>${low.map(s => `<div class="att" data-s="${s.id}"><span>${esc(s.name)}</span><span>${progress(actsOf(s.id))}%</span></div>`).join('') || '<small>Nenhum</small>'}</div></div>`;
  m.querySelectorAll('[data-a]').forEach(e => e.onclick = () => actForm(S.act.find(a => a.id === e.dataset.a)));
  m.querySelectorAll('[data-s]').forEach(e => e.onclick = () => go('detalhe', e.dataset.s));
}
function addDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/* ---------- Cronogramas ---------- */
function cronogramas(m) {
  const f = S.f.s || (S.f.s = { q: '', st: '', own: '', arch: false });
  const rows = S.sch.filter(s => !!s.archived_at === f.arch && (!f.q || (s.name + ' ' + (s.area || '')).toLowerCase().includes(f.q.toLowerCase())) && (!f.st || schedStatus(s) === f.st) && (!f.own || s.owner_id === f.own));
  m.innerHTML = `<h2>Cronogramas</h2><div class="bar"><input id="q" placeholder="Buscar por nome ou área" value="${esc(f.q)}">
  <select id="st"><option value="">Todos os status</option>${Object.entries(SS).map(([k, v]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <select id="ow"><option value="">Todos os responsáveis</option>${S.users.map(u => `<option value="${u.id}" ${f.own === u.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select>
  <label><input type="checkbox" id="ar" ${f.arch ? 'checked' : ''} style="width:auto"> Arquivados</label>${can() ? '<button class="btn" id="n">Novo cronograma</button>' : ''}</div>
  ${rows.length ? `<div class="wrap"><table><tr><th>Código</th><th>Nome</th><th>Área</th><th>Responsável</th><th>Período</th><th>Status</th><th>Progresso</th></tr>${rows.map(s => `<tr class="click" data-s="${s.id}"><td>${esc(s.code)}</td><td>${esc(s.name)}</td><td>${esc(s.area)}</td><td>${esc(ownerName(s))}</td><td>${fmt(s.start_date)} – ${fmt(s.end_date)}</td><td>${tag(schedStatus(s), SS)}</td><td>${progress(actsOf(s.id))}%${prog(progress(actsOf(s.id)))}</td></tr>`).join('')}</table></div>` : '<div class="empty">Nenhum cronograma encontrado.</div>'}`;
  const keep = () => { f.q = q.value; f.st = st.value; f.own = ow.value; f.arch = ar.checked; };
  q.oninput = () => { keep(); cronogramas(m); document.getElementById('q').focus(); document.getElementById('q').setSelectionRange(99, 99); };
  [st, ow, ar].forEach(e => e.onchange = () => { keep(); cronogramas(m); });
  m.querySelector('#n')?.addEventListener('click', () => schedForm());
  m.querySelectorAll('tr[data-s]').forEach(r => r.onclick = () => go('detalhe', r.dataset.s));
}
const userOpts = sel => `<option value="">— Responsável externo / nenhum —</option>${S.users.filter(u => u.active).map(u => `<option value="${u.id}" ${sel === u.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}`;
const opts = (map, sel, skip = []) => Object.entries(map).filter(([k]) => !skip.includes(k)).map(([k, v]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${v}</option>`).join('');
function formData(o) { const v = {}; o.querySelectorAll('[name]').forEach(e => v[e.name] = e.value === '' ? null : e.value); return v; }
function schedForm(s = {}) {
  if (!can()) return;
  modal(`<h2>${s.id ? 'Editar' : 'Novo'} cronograma</h2><label>Nome<input name="name" value="${esc(s.name)}"></label>
  <div class="row2"><label>Área<input name="area" value="${esc(s.area)}"></label><label>Cor<input type="color" name="color" value="${s.color || '#008CFF'}"></label></div>
  <div class="row2"><label>Responsável<select name="owner_id">${userOpts(s.owner_id)}</select></label><label>Responsável externo<input name="owner_external_name" value="${esc(s.owner_external_name)}"></label></div>
  <div class="row2"><label>Início<input type="date" name="start_date" value="${s.start_date || ''}"></label><label>Término<input type="date" name="end_date" value="${s.end_date || ''}"></label></div>
  <label>Status<select name="status">${opts(SS, s.status || 'planejamento', ['atrasado'])}</select></label>
  <label>Descrição<textarea name="description">${esc(s.description)}</textarea></label><label>Observações<textarea name="notes">${esc(s.notes)}</textarea></label>
  <div class="bar"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="x">Cancelar</button></div>`, o => {
    o.querySelector('#x').onclick = () => o.remove();
    o.querySelector('#ok').onclick = async () => {
      const v = formData(o); if (!v.name) return toast('Informe o nome', true); if (!v.start_date || !v.end_date) return toast('Informe início e término', true); if (v.end_date < v.start_date) return toast('O término não pode ser anterior ao início', true);
      if (await run(() => D.saveRow('schedules', { ...v, id: s.id }), 'Cronograma salvo')) o.remove();
    };
  });
}
function detalhe(m) {
  const s = S.sch.find(x => x.id === S.arg); if (!s) return go('cronogramas');
  const ac = actsOf(s.id), p = progress(ac);
  m.innerHTML = `<div class="bar"><button class="btn sec" id="b">Voltar</button><h2 style="margin:0">${esc(s.name)} <small>${esc(s.code)}</small></h2></div>
  <div class="card"><div class="row2"><div>${tag(schedStatus(s), SS)} ${s.archived_at ? '<span class="tag">Arquivado</span>' : ''}<p>Área: ${esc(s.area) || '—'}<br>Responsável: ${esc(ownerName(s))}<br>Período: ${fmt(s.start_date)} – ${fmt(s.end_date)}</p></div>
  <div><b>Progresso: ${p}%</b>${prog(p)}<p>${ac.filter(a => a.status === 'concluida').length} de ${ac.length} atividades concluídas</p></div></div><p>${esc(s.description)}</p><p><small>${esc(s.notes)}</small></p>
  ${can() ? `<div class="bar"><button class="btn" id="na">Nova atividade</button><button class="btn sec" id="e">Editar</button><button class="btn sec" id="ar">${s.archived_at ? 'Desarquivar' : 'Arquivar'}</button><button class="btn bad" id="d">Excluir</button></div>` : ''}</div><br>
  ${ac.length ? `<div class="wrap"><table><tr><th>Atividade</th><th>Fase</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th>Status</th></tr>${ac.map(a => `<tr class="click" data-a="${a.id}"><td>${esc(a.name)}</td><td>${esc(a.phase)}</td><td>${esc(ownerName(a))}</td><td>${fmt(a.start_date)} – ${fmt(a.end_date)}</td><td>${tag(a.priority, PR)}</td><td>${tag(actStatus(a), AS)}</td></tr>`).join('')}</table></div>` : '<div class="empty">Este cronograma ainda não tem atividades.</div>'}`;
  b.onclick = () => go('cronogramas');
  m.querySelector('#na')?.addEventListener('click', () => actForm({ schedule_id: s.id }));
  m.querySelector('#e')?.addEventListener('click', () => schedForm(s));
  m.querySelector('#ar')?.addEventListener('click', () => run(() => D.saveRow('schedules', { id: s.id, archived_at: s.archived_at ? null : new Date().toISOString() }), s.archived_at ? 'Cronograma desarquivado' : 'Cronograma arquivado'));
  m.querySelector('#d')?.addEventListener('click', async () => { if (await confirmBox(`Excluir "${s.name}" e suas ${ac.length} atividades? Esta ação não pode ser desfeita.`)) { if (await run(() => D.delRow('schedules', s.id), 'Cronograma excluído')) go('cronogramas'); } });
  m.querySelectorAll('tr[data-a]').forEach(r => r.onclick = () => actForm(S.act.find(a => a.id === r.dataset.a)));
}

/* ---------- Atividades ---------- */
async function actForm(a = {}) {
  const ro = !can(), dis = ro ? 'disabled' : '';
  const hist = a.id ? await D.history(a.id).catch(() => []) : [];
  modal(`<h2>${a.id ? 'Atividade' : 'Nova atividade'}</h2>
  <label>Cronograma<select name="schedule_id" ${dis}>${live().map(s => `<option value="${s.id}" ${a.schedule_id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
  <label>Nome<input name="name" value="${esc(a.name)}" ${dis}></label><label>Fase / etapa<input name="phase" value="${esc(a.phase)}" ${dis}></label>
  <div class="row2"><label>Responsável<select name="owner_id" ${dis}>${userOpts(a.owner_id)}</select></label><label>Responsável externo<input name="owner_external_name" value="${esc(a.owner_external_name)}" ${dis}></label></div>
  <div class="row2"><label>Início<input type="date" name="start_date" value="${a.start_date || ''}" ${dis}></label><label>Término<input type="date" name="end_date" value="${a.end_date || ''}" ${dis}></label></div>
  <div class="row2"><label>Prioridade<select name="priority" ${dis}>${opts(PR, a.priority || 'normal')}</select></label><label>Status<select name="status" ${dis}>${opts(AS, a.status || 'nao_iniciada', ['atrasada'])}</select></label></div>
  <label>Descrição<textarea name="description" ${dis}>${esc(a.description)}</textarea></label><label>Observações<textarea name="notes" ${dis}>${esc(a.notes)}</textarea></label>
  ${hist.length ? `<details><summary>Histórico (${hist.length})</summary>${hist.map(h => `<p><small>${new Date(h.created_at).toLocaleString('pt-BR')} — ${esc(h.action)}</small></p>`).join('')}</details>` : ''}
  <div class="bar">${ro ? '' : '<button class="btn" id="ok">Salvar</button>'}${!ro && a.id ? '<button class="btn bad" id="d">Excluir</button>' : ''}<button class="btn sec" id="x">Fechar</button></div>`, o => {
    o.querySelector('#x').onclick = () => o.remove();
    o.querySelector('#ok')?.addEventListener('click', async () => {
      const v = formData(o); if (!v.name) return toast('Informe o nome', true); if (!v.start_date || !v.end_date) return toast('Informe início e término', true); if (v.end_date < v.start_date) return toast('O término não pode ser anterior ao início', true);
      if (await run(() => D.saveRow('activities', { ...v, id: a.id }), 'Atividade salva')) o.remove();
    });
    o.querySelector('#d')?.addEventListener('click', async () => { if (await confirmBox(`Excluir a atividade "${a.name}"?`) && await run(() => D.delRow('activities', a.id), 'Atividade excluída')) o.remove(); });
  });
}
function filtered(f) { return S.act.filter(a => { const s = S.sch.find(x => x.id === a.schedule_id); return s && !s.archived_at && (!f.sc || a.schedule_id === f.sc) && (!f.own || a.owner_id === f.own) && (!f.st || actStatus(a) === f.st) && (!f.from || a.end_date >= f.from) && (!f.to || a.end_date <= f.to) && (!f.area || (s.area || '') === f.area); }); }
function filterBar(f, extra = '') {
  return `<select id="fs"><option value="">Todos os cronogramas</option>${live().map(s => `<option value="${s.id}" ${f.sc === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
  <select id="fo"><option value="">Todos os responsáveis</option>${S.users.map(u => `<option value="${u.id}" ${f.own === u.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select>
  <select id="ft"><option value="">Todos os status</option>${opts(AS, f.st)}</select>${extra}`;
}
function bindFilter(m, f, again) { const g = (id, k) => { const e = m.querySelector(id); if (e) e.onchange = () => { f[k] = e.value; again(m); }; }; g('#fs', 'sc'); g('#fo', 'own'); g('#ft', 'st'); g('#ff', 'from'); g('#fx', 'to'); g('#fa', 'area'); }
function atividades(m) {
  const f = S.f.a || (S.f.a = {}), rows = filtered(f);
  m.innerHTML = `<h2>Atividades</h2><div class="bar">${filterBar(f)}${can() ? '<button class="btn" id="n">Nova atividade</button>' : ''}</div>
  ${rows.length ? `<div class="wrap"><table><tr><th>Atividade</th><th>Cronograma</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th>Status</th></tr>${rows.map(a => `<tr class="click" data-a="${a.id}"><td>${esc(a.name)}</td><td>${esc(S.sch.find(s => s.id === a.schedule_id)?.name)}</td><td>${esc(ownerName(a))}</td><td>${fmt(a.start_date)} – ${fmt(a.end_date)}</td><td>${tag(a.priority, PR)}</td><td>${tag(actStatus(a), AS)}</td></tr>`).join('')}</table></div>` : '<div class="empty">Nenhuma atividade encontrada.</div>'}`;
  bindFilter(m, f, atividades);
  m.querySelector('#n')?.addEventListener('click', () => live().length ? actForm({}) : toast('Crie um cronograma antes de cadastrar atividades', true));
  m.querySelectorAll('tr[data-a]').forEach(r => r.onclick = () => actForm(S.act.find(a => a.id === r.dataset.a)));
}

/* ---------- Calendário ---------- */
function calendario(m) {
  const f = S.f.c || (S.f.c = {}), d = S.calMonth, y = d.getFullYear(), mo = d.getMonth(), first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate(), rows = filtered(f);
  const iso = dd => `${y}-${String(mo + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  let cells = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(x => `<div class="h">${x}</div>`).join('') + '<div></div>'.repeat(first);
  for (let i = 1; i <= n; i++) { const dt = iso(i); cells += `<div class="day ${dt === today() ? 'today' : ''}"><b>${i}</b>${rows.filter(a => a.start_date <= dt && a.end_date >= dt).map(a => `<span class="chip ${actStatus(a)}" data-a="${a.id}" title="${esc(a.name)}">${esc(a.name)}</span>`).join('')}</div>`; }
  m.innerHTML = `<h2>Calendário</h2><div class="bar"><button class="btn sec" id="pv">‹</button><b>${d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</b><button class="btn sec" id="nx">›</button>${filterBar(f)}</div><div class="cal">${cells}</div>`;
  pv.onclick = () => { S.calMonth = new Date(y, mo - 1, 1); calendario(m); }; nx.onclick = () => { S.calMonth = new Date(y, mo + 1, 1); calendario(m); };
  bindFilter(m, f, calendario); m.querySelectorAll('.chip').forEach(c => c.onclick = () => actForm(S.act.find(a => a.id === c.dataset.a)));
}

/* ---------- Responsáveis ---------- */
function responsaveis(m) {
  const rows = S.users.map(u => { const a = S.act.filter(x => x.owner_id === u.id); return { u, a, sc: new Set([...a.map(x => x.schedule_id), ...S.sch.filter(s => s.owner_id === u.id).map(s => s.id)]).size }; });
  const ext = [...new Set(S.act.map(a => a.owner_external_name).filter(Boolean))];
  m.innerHTML = `<h2>Responsáveis</h2><div class="wrap"><table><tr><th>Nome</th><th>E-mail</th><th>Cronogramas</th><th>Atividades</th><th>Concluídas</th><th>Pendentes</th><th>Atrasadas</th></tr>
  ${rows.map(({ u, a, sc }) => `<tr class="click" data-u="${u.id}"><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td>${sc}</td><td>${a.length}</td><td>${a.filter(x => x.status === 'concluida').length}</td><td>${a.filter(x => x.status !== 'concluida').length}</td><td>${a.filter(x => actStatus(x) === 'atrasada').length}</td></tr>`).join('')}</table></div>
  ${ext.length ? `<p><small>Responsáveis externos: ${ext.map(esc).join(', ')}</small></p>` : ''}`;
  m.querySelectorAll('tr[data-u]').forEach(r => r.onclick = () => { (S.f.a = S.f.a || {}).own = r.dataset.u; go('atividades'); });
}

/* ---------- Relatórios ---------- */
const RPT = { status_cron: 'Cronogramas por status', status_ativ: 'Atividades por status', atrasadas: 'Atividades atrasadas', por_resp: 'Atividades por responsável', entregas: 'Entregas por período', prog: 'Progresso por cronograma', concluidos: 'Cronogramas concluídos' };
function reportRows(k, f) {
  const sc = live().filter(s => (!f.area || s.area === f.area)), ac = filtered(f);
  const cnt = (list, fn) => Object.entries(list.reduce((o, x) => (o[fn(x)] = (o[fn(x)] || 0) + 1, o), {})).map(([Grupo, Quantidade]) => ({ Grupo, Quantidade }));
  const A = a => ({ Atividade: a.name, Cronograma: S.sch.find(s => s.id === a.schedule_id)?.name, Responsavel: ownerName(a), Inicio: a.start_date, Fim: a.end_date, Prioridade: PR[a.priority], Status: AS[actStatus(a)] });
  return { status_cron: () => cnt(sc.filter(s => !f.st || schedStatus(s) === f.st), s => SS[schedStatus(s)]), status_ativ: () => cnt(ac, a => AS[actStatus(a)]), atrasadas: () => ac.filter(a => actStatus(a) === 'atrasada').map(A), por_resp: () => cnt(ac, a => ownerName(a)), entregas: () => ac.filter(a => a.status === 'concluida').map(A), prog: () => sc.map(s => ({ Cronograma: s.name, Atividades: actsOf(s.id).length, 'Progresso %': progress(actsOf(s.id)) })), concluidos: () => sc.filter(s => s.status === 'concluido').map(s => ({ Codigo: s.code, Cronograma: s.name, Area: s.area, Termino: s.end_date })) }[k]();
}
function relatorios(m) {
  const f = S.f.r || (S.f.r = { k: 'status_cron' }), rows = reportRows(f.k, f), areas = [...new Set(S.sch.map(s => s.area).filter(Boolean))];
  const extra = `<select id="fa"><option value="">Todas as áreas</option>${areas.map(a => `<option ${f.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select><input type="date" id="ff" value="${f.from || ''}" title="Prazo a partir de"><input type="date" id="fx" value="${f.to || ''}" title="Prazo até">`;
  m.innerHTML = `<h2>Relatórios</h2><div class="bar"><select id="rk">${opts(RPT, f.k)}</select>${filterBar(f, extra)}<button class="btn" id="c">Exportar CSV</button><button class="btn sec" id="j">Backup JSON</button></div>
  ${rows.length ? `<div class="wrap"><table><tr>${Object.keys(rows[0]).map(k => `<th>${k}</th>`).join('')}</tr>${rows.map(r => `<tr>${Object.values(r).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></div>` : '<div class="empty">Sem dados para os filtros selecionados.</div>'}`;
  rk.onchange = () => { f.k = rk.value; relatorios(m); }; bindFilter(m, f, relatorios);
  c.onclick = () => rows.length ? download(`orbita-${f.k}.csv`, csv(rows), 'text/csv') : toast('Nada para exportar', true);
  j.onclick = () => download('orbita-backup.json', JSON.stringify({ exportado_em: new Date().toISOString(), cronogramas: S.sch, atividades: S.act }, null, 2), 'application/json');
}

/* ---------- Administração ---------- */
function admin(m) {
  if (S.me.role !== 'admin') return go('geral');
  m.innerHTML = `<h2>Administração</h2><div class="card"><b>Convidar usuário</b><div class="bar" style="margin-top:8px"><input id="ie" type="email" placeholder="E-mail"><input id="inm" placeholder="Nome completo"><button class="btn" id="iv">Enviar convite</button></div><small>Novos usuários entram como visualizador.</small></div><br>
  <div class="wrap"><table><tr><th>Nome</th><th>E-mail</th><th>Função</th><th>Ativo</th></tr>${S.users.map(u => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td><select data-r="${u.id}" ${u.id === S.me.id ? 'disabled' : ''}>${opts({ admin: 'Administrador', editor: 'Editor', viewer: 'Visualizador' }, u.role)}</select></td><td><input type="checkbox" style="width:auto" data-a="${u.id}" ${u.active ? 'checked' : ''} ${u.id === S.me.id ? 'disabled' : ''}></td></tr>`).join('')}</table></div>`;
  iv.onclick = () => { if (!ie.value) return toast('Informe o e-mail', true); run(() => D.admin({ action: 'invite', email: ie.value, full_name: inm.value }), 'Convite enviado'); };
  m.querySelectorAll('[data-r]').forEach(s => s.onchange = () => run(() => D.admin({ action: 'role', user_id: s.dataset.r, role: s.value }), 'Função atualizada'));
  m.querySelectorAll('[data-a]').forEach(s => s.onchange = () => run(() => D.admin({ action: 'active', user_id: s.dataset.a, active: s.checked }), 'Usuário atualizado'));
}
