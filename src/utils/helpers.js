export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fmt = d => d ? d.split('-').reverse().join('/') : '—';
export const SS = { planejamento: 'Planejamento', em_andamento: 'Em andamento', pausado: 'Pausado', concluido: 'Concluído', atrasado: 'Atrasado' };
export const AS = { nao_iniciada: 'Não iniciada', em_andamento: 'Em andamento', concluida: 'Concluída', bloqueada: 'Bloqueada', atrasada: 'Atrasada' };
export const PR = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta', critica: 'Crítica' };
export const schedStatus = s => (s.status !== 'concluido' && s.end_date < today()) ? 'atrasado' : s.status;
export const actStatus = a => (a.status !== 'concluida' && a.end_date < today()) ? 'atrasada' : a.status;
export const progress = (acts) => acts.length ? Math.round(acts.filter(a => a.status === 'concluida').length / acts.length * 100) : 0;
export function csv(rows) {
  if (!rows.length) return '';
  const k = Object.keys(rows[0]); const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\ufeff' + [k.join(';'), ...rows.map(r => k.map(c => q(r[c])).join(';'))].join('\n');
}
export function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href); }
