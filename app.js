'use strict';
/* Mis Gastos: todos los datos viven en este celular (localStorage). Montos en pesos chilenos enteros. */
const KEY = 'misgastos.v1';
const MES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const MESL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const SUPER = 'super';           // ítem del sistema: se calcula con las compras del súper
const SUB_ALI = 's-alimentacion'; // subcategoría del sistema (no se ofrece al registrar gastos sueltos)

/* ---------- utilidades ---------- */
const p2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const today = () => iso(new Date());
const CLP = n => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const fdy = d => d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Orden alfabético en español (ignora mayúsculas y tildes) y numérico natural (2 antes de 10).
const cmp = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true, sensitivity: 'base'});
const sorted = (arr, f = x => x) => [...arr].sort((a, b) => cmp(f(a), f(b)));
const $ = s => document.querySelector(s);
const ym = d => d.slice(0, 7);
const curYM = () => today().slice(0, 7);
function addMonths(y_m, n) { let [y, m] = y_m.split('-').map(Number); m += n - 1; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + p2(m + 1); }
const ymLabel = s => MES[+s.slice(5) - 1];
const ymLong = s => MESL[+s.slice(5) - 1] + ' ' + s.slice(0, 4);

/* ---------- datos ---------- */
function seed() {
  const v = {fijo: uid(), cb: uid(), edu: uid(), ent: uid(), ropa: uid(), viv: uid()};
  return {
    v: 1, createdAt: today(), lastBackup: null,
    subs: [
      {id: SUB_ALI, name: 'Alimentación', cat: 'Variable', sys: true},
      {id: v.cb, name: 'Cuentas básicas', cat: 'Fijo'},
      {id: v.viv, name: 'Vivienda', cat: 'Fijo'},
      {id: v.edu, name: 'Educación', cat: 'Fijo'},
      {id: v.ent, name: 'Entretenimiento', cat: 'Variable'},
      {id: v.ropa, name: 'Ropa', cat: 'Variable'}
    ],
    items: [
      {id: SUPER, name: 'Supermercado/Almacén', sub: SUB_ALI, sys: true},
      {id: uid(), name: 'Luz', sub: v.cb}, {id: uid(), name: 'Agua', sub: v.cb},
      {id: uid(), name: 'Gas', sub: v.cb}, {id: uid(), name: 'Celular', sub: v.cb},
      {id: uid(), name: 'Hipoteca', sub: v.viv}, {id: uid(), name: 'Colegio', sub: v.edu},
      {id: uid(), name: 'Entretenimiento', sub: v.ent}, {id: uid(), name: 'Ropa', sub: v.ropa}
    ],
    artCats: [{id: 'ac-nec', name: 'Necesario'}, {id: 'ac-inn', name: 'Innecesario'}],
    arts: [], recs: []
  };
}
function valid(d) { return d && ['subs', 'items', 'artCats', 'arts', 'recs'].every(k => Array.isArray(d[k])); }
function ensureSys(d) {
  if (!d.subs.find(s => s.id === SUB_ALI)) d.subs.push({id: SUB_ALI, name: 'Alimentación', cat: 'Variable', sys: true});
  if (!d.items.find(i => i.id === SUPER)) d.items.push({id: SUPER, name: 'Supermercado/Almacén', sub: SUB_ALI, sys: true});
  return d;
}
let D;
try { const raw = localStorage.getItem(KEY); D = raw ? JSON.parse(raw) : null; } catch (e) { D = null; }
if (!valid(D)) D = seed();
ensureSys(D);
let memOnly = false;
function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { memOnly = true; toast('No se pudo guardar en el celular'); } }
save();
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

/* ---------- consultas ---------- */
const subOf = id => D.subs.find(s => s.id === id);
const itemOf = id => D.items.find(i => i.id === id);
const catOfItem = it => { const s = it && subOf(it.sub); return s ? s.cat : 'Variable'; };
const subLabel = id => { const it = itemOf(id); const s = it && subOf(it.sub); return s ? s.cat + ' › ' + s.name : '—'; };
const artCatOf = id => D.artCats.find(c => c.id === id);
const totalMes = (month, itemId) => D.recs.filter(r => ym(r.d) === month && (!itemId || r.itemId === itemId)).reduce((a, r) => a + r.amt, 0);
const actual = id => totalMes(curYM(), id);
function prom3(id) { // promedio de los últimos 3 meses cerrados que tuvieron gasto en el ítem
  const v = [1, 2, 3].map(n => totalMes(addMonths(curYM(), -n), id)).filter(x => x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}
function ultMes(id) { // total del último mes anterior con gasto (hasta 24 meses atrás)
  for (let n = 1; n <= 24; n++) { const t = totalMes(addMonths(curYM(), -n), id); if (t > 0) return t; }
  return 0;
}
const diasRespaldo = () => Math.round((Date.parse(today()) - Date.parse(D.lastBackup || D.createdAt)) / 864e5);
const artTag = n => /^necesario$/i.test(n) ? 'nec' : /^innecesario$/i.test(n) ? 'inn' : 'otro';
const dupName = (list, name, exceptId) => list.some(x => x.id !== exceptId && cmp(x.name, name.trim()) === 0);
const opts = (list, sel, val, lab) => list.map(x => `<option value="${esc(val(x))}" ${val(x) === sel ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
const itemsSorted = (filter = () => true) => sorted(D.items.filter(filter), i => i.name);
const subsSorted = (filter = () => true) => sorted(D.subs.filter(filter), s => s.name);

/* ---------- estado de pantalla ---------- */
const S = {screen: 'menu', sel: null, editing: null, confirm: null, filtro: 'Todos', per: 'mes', r1: '', r2: '', statItem: null,
  chk: {}, paid: {}, qty: {}, superDate: null, superCat: 'Todas', cfg: null, cfgDel: null, pend: null};
function go(s, sel) { S.screen = s; S.sel = sel || null; S.editing = S.confirm = S.cfg = S.cfgDel = S.pend = null; render(); scrollTo(0, 0); }
let tt;
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 2200); }

/* ---------- componentes ---------- */
const head = (t, back) => `<header>${back ? '<button aria-label="Volver" onclick="go(\'menu\')">←</button>' : ''}<h1>${t}</h1><span>${ymLong(curYM())}</span></header>`;
const tagCat = c => `<span class="tag ${c.toLowerCase()}">${c}</span>`;
function banner() {
  const d = diasRespaldo();
  if (d > 6) return `<div class="banner"><span>⚠️ ${D.lastBackup ? 'Último respaldo hace' : 'Aún sin respaldo. Usas la app hace'} <b>${d} días</b></span><button class="btn sm" onclick="exportar()">Respaldar</button></div>`;
  return `<div class="banner ok">✓ ${D.lastBackup ? 'Respaldo al día (hace ' + d + ' días)' : 'Aún sin respaldo (' + d + ' días de uso)'}</div>`;
}

/* ---------- menú ---------- */
function vMenu() {
  let f = 0, v = 0;
  D.items.forEach(i => { const a = actual(i.id); catOfItem(i) === 'Fijo' ? f += a : v += a; });
  const b = (ic, tx, s) => `<button class="bar" onclick="go('${s}')"><i></i><i></i><i></i><i></i><span><em>${ic}</em>${tx}</span></button>`;
  return head('Mis Gastos') + banner() +
    `<div class="total"><small>Total del mes</small><b>${CLP(f + v)}</b><small>Fijos ${CLP(f)} · Variables ${CLP(v)}</small></div>
    <div class="bars">${b('💸', 'Gastos del mes', 'gastos')}${b('🛒', 'Súper', 'super')}${b('🧾', 'Registros', 'regs')}${b('📊', 'Estadísticas', 'stats')}${b('⚙️', 'Configurar', 'conf')}${b('💾', 'Respaldo', 'resp')}</div>
    <button class="fab" aria-label="Registrar gasto nuevo" onclick="go('nuevo')">+</button>`;
}

/* ---------- registrar gasto nuevo ---------- */
const subsParaGasto = () => subsSorted(s => !s.sys && D.items.some(i => i.sub === s.id));
function vNuevo() {
  const ss = subsParaGasto();
  if (!ss.length) return head('Registrar gasto', 1) + `<div class="empty" style="margin-top:14px">Aún no hay subcategorías con ítems. Créalos en Configurar.<br><br><button class="btn sm" onclick="go('conf')">Ir a Configurar</button></div>`;
  const s0 = S.sel && ss.find(s => s.id === S.sel) ? S.sel : ss[0].id;
  return head('Registrar gasto', 1) + `<label for="nf">Fecha</label><input id="nf" type="date" value="${today()}">
    <label for="ns">Subcategoría</label><select id="ns" onchange="chNuevo()">${opts(ss, s0, s => s.id, s => s.name)}</select>
    <small style="color:var(--mut)">Categoría: <b id="nc">${subOf(s0).cat}</b></small>
    <label for="ni">Ítem</label><select id="ni">${opts(itemsSorted(i => i.sub === s0 && !i.sys), '', i => i.id, i => i.name)}</select>
    <label for="nm">Valor (CLP)</label><input id="nm" type="number" inputmode="numeric" min="1" placeholder="0">
    <div class="sticky"><button class="btn" onclick="grabarNuevo()">Grabar</button></div>
    <p class="note">Las compras del supermercado se registran desde el botón Súper.</p>`;
}
function chNuevo() { const s = $('#ns').value; $('#ni').innerHTML = opts(itemsSorted(i => i.sub === s && !i.sys), '', i => i.id, i => i.name); $('#nc').textContent = subOf(s).cat; }
function grabarNuevo() {
  const m = Math.round(+$('#nm').value); if (!(m > 0)) return toast('Ingresa un valor mayor a 0');
  if (!$('#ni').value) return toast('Elige un ítem');
  D.recs.push({id: uid(), d: $('#nf').value || today(), itemId: $('#ni').value, amt: m, note: ''});
  save(); S.screen = 'menu'; render(); toast('Gasto grabado');
}

/* ---------- gastos del mes ---------- */
function vGastos() {
  const grp = c => { const l = itemsSorted(i => catOfItem(i) === c); return l.length ? l.map(i => `<button class="row" onclick="go('item','${i.id}')"><div class="g"><b>${esc(i.name)}</b><small>Prom. 3m ${CLP(prom3(i.id))} · Mes ant. ${CLP(ultMes(i.id))}</small></div><div class="m">${CLP(actual(i.id))}${i.sys ? '<br><small>🔒 auto</small>' : ''}</div></button>`).join('') : '<div class="empty">Sin ítems</div>'; };
  return head('Gastos del mes', 1) + `<h2>Fijos</h2>${grp('Fijo')}<h2>Variables</h2>${grp('Variable')}<p class="note">Toca un ítem para ver el detalle y registrar un gasto.</p>`;
}
function vItem() {
  const it = itemOf(S.sel); if (!it) return vGastos();
  const mine = D.recs.filter(r => r.itemId === it.id && ym(r.d) === curYM()).sort((a, b) => b.d.localeCompare(a.d));
  return head(esc(it.name), 1) + `<div style="margin-top:14px">${tagCat(catOfItem(it))} <small style="color:var(--mut)">${esc((subOf(it.sub) || {}).name || '')}</small></div>
    <div class="pair"><div><label>Promedio últimos 3 meses</label><input class="lock" value="${CLP(prom3(it.id))}" readonly></div><div><label>Último mes pagado</label><input class="lock" value="${CLP(ultMes(it.id))}" readonly></div></div>
    <label>Monto actual del mes (suma de registros)</label><input class="lock" value="${CLP(actual(it.id))}" readonly>
    ${it.sys ? `<div class="banner" style="margin-top:14px"><span>Este ítem se calcula con las compras del Súper.</span><button class="btn sm" onclick="go('super')">Ir al Súper</button></div>` :
    `<h2>Registrar gasto</h2><div class="pair"><div><label for="f">Fecha</label><input id="f" type="date" value="${today()}"></div><div><label for="m">Monto (CLP)</label><input id="m" type="number" inputmode="numeric" min="1" placeholder="0"></div></div>
    <div style="margin-top:14px"><button class="btn" onclick="addRec('${it.id}')">Grabar</button></div>`}
    <h2>Registros de este mes</h2>${mine.map(recRow).join('') || '<div class="empty">Sin registros aún.</div>'}`;
}
function addRec(id) { const m = Math.round(+$('#m').value); if (!(m > 0)) return toast('Ingresa un monto mayor a 0'); D.recs.push({id: uid(), d: $('#f').value || today(), itemId: id, amt: m, note: ''}); save(); render(); toast('Gasto grabado'); }

/* ---------- registros (con editar y eliminar) ---------- */
function recRow(r) {
  const ed = S.editing === r.id, cf = S.confirm === r.id, it = itemOf(r.itemId);
  return `<div class="rec"><div class="l"><div class="g"><small><b>${fdy(r.d)}</b></small><br><small>${esc(subLabel(r.itemId))}</small><br><b>${esc(it ? it.name : '(ítem eliminado)')}${r.note ? ' · ' + esc(r.note) : ''}</b></div><b>${CLP(r.amt)}</b>
    <button class="ic" aria-label="Editar" onclick="S.editing='${r.id}';S.confirm=null;render()">✏️</button><button class="ic" aria-label="Eliminar" onclick="S.confirm='${r.id}';S.editing=null;render()">🗑</button></div>
    ${ed ? `<div style="margin-top:8px"><label for="ed${r.id}">Fecha</label><input id="ed${r.id}" type="date" value="${r.d}">
      <label for="ei${r.id}">Ítem</label><select id="ei${r.id}" onchange="chSub('${r.id}')">${opts(itemsSorted(), r.itemId, i => i.id, i => i.name)}</select><small id="es${r.id}" style="color:var(--mut)">${esc(subLabel(r.itemId))}</small>
      <label for="e${r.id}">Valor (CLP)</label><input id="e${r.id}" type="number" inputmode="numeric" min="1" value="${r.amt}">
      <div class="edit"><button class="btn sm" onclick="saveEdit('${r.id}')">Guardar</button><button class="btn sm alt" onclick="S.editing=null;render()">Cancelar</button></div></div>` : ''}
    ${cf ? `<div class="edit"><span style="flex:1;align-self:center">¿Eliminar este registro?</span><button class="btn sm bad" onclick="delRec('${r.id}')">Eliminar</button><button class="btn sm alt" onclick="S.confirm=null;render()">No</button></div>` : ''}</div>`;
}
function chSub(id) { $('#es' + id).textContent = subLabel($('#ei' + id).value); }
function saveEdit(id) {
  const v = Math.round(+$('#e' + id).value); if (!(v > 0)) return toast('Ingresa un valor mayor a 0');
  const r = D.recs.find(x => x.id === id); r.amt = v; r.itemId = $('#ei' + id).value; r.d = $('#ed' + id).value || r.d;
  S.editing = null; save(); render(); toast('Registro actualizado');
}
function delRec(id) { D.recs = D.recs.filter(r => r.id !== id); S.confirm = null; save(); render(); toast('Registro eliminado'); }
function vRegs() {
  const list = D.recs.filter(r => S.filtro === 'Todos' || r.itemId === S.filtro).sort((a, b) => b.d.localeCompare(a.d));
  const shown = list.slice(0, 200);
  return head('Registros diarios', 1) + `<label for="fl">Filtrar por ítem</label><select id="fl" onchange="S.filtro=this.value;render()"><option value="Todos">Todos</option>${opts(itemsSorted(), S.filtro, i => i.id, i => i.name)}</select>
    <h2>${list.length} registro(s)</h2>${shown.map(recRow).join('') || '<div class="empty">Aún no hay registros. Usa el botón + del menú.</div>'}${list.length > 200 ? '<p class="note">Se muestran los 200 más recientes. Usa el filtro para ver otros.</p>' : ''}`;
}

/* ---------- supermercado ---------- */
function vSuper() {
  if (!S.superDate) S.superDate = today();
  const cats = sorted(D.artCats, c => c.name);
  const arts = sorted(D.arts.filter(a => S.superCat === 'Todas' || a.cat === S.superCat), a => a.name);
  const sel = D.arts.filter(a => S.chk[a.id]);
  const tot = sel.reduce((s, a) => s + totalArt(a), 0);
  const body = !D.arts.length ? `<div class="empty">Aún no hay artículos. Créalos en Configurar.<br><br><button class="btn sm" onclick="go('conf')">Ir a Configurar</button></div>` :
    arts.map(a => { const c = artCatOf(a.cat), on = !!S.chk[a.id];
      return `<div class="art ${on ? 'on' : ''}"><div class="top"><input type="checkbox" id="c${a.id}" ${on ? 'checked' : ''} aria-label="Comprado: ${esc(a.name)}" onchange="S.chk['${a.id}']=this.checked;render()"><b>${esc(a.name)}</b><span class="tag ${artTag(c ? c.name : '')}">${esc(c ? c.name : 'Sin categoría')}</span></div>
      <div class="pair" style="margin-top:8px"><div><label>Último unitario pagado</label><input class="lock" value="${a.ult ? CLP(a.ult) : '—'}" readonly></div>
      <div><label for="l${a.id}">Valor unitario lista</label><input id="l${a.id}" type="number" inputmode="numeric" min="0" value="${a.lista}" onchange="setLista('${a.id}',this.value)"></div></div>
      ${on ? `<div class="pair"><div><label for="q${a.id}">Cantidad</label><input id="q${a.id}" type="number" inputmode="decimal" min="0" step="0.1" placeholder="1" value="${S.qty[a.id] || ''}" oninput="S.qty['${a.id}']=this.value;updRow('${a.id}')"></div>
      <div><label>Total referencial (lista × cantidad)</label><input class="lock" id="r${a.id}" value="${CLP(a.lista * qtyArt(a))}" readonly></div></div>
      <label for="p${a.id}">Total pagado (vacío = total referencial)</label><input id="p${a.id}" type="number" inputmode="numeric" min="0" placeholder="${Math.round(a.lista * qtyArt(a))}" value="${S.paid[a.id] || ''}" oninput="S.paid['${a.id}']=this.value;updRow('${a.id}')">
      <label>Valor unitario pagado (calculado)</label><input class="lock" id="u${a.id}" value="${CLP(unitArt(a))}" readonly>` : ''}</div>`; }).join('');
  return head('Supermercado/Almacén', 1) + `<label for="sf">Fecha de compra</label><input id="sf" type="date" value="${S.superDate}" onchange="S.superDate=this.value">
    <div class="chips"><button class="chip ${S.superCat === 'Todas' ? 'on' : ''}" onclick="S.superCat='Todas';render()">Todas</button>${cats.map(c => `<button class="chip ${S.superCat === c.id ? 'on' : ''}" onclick="S.superCat='${c.id}';render()">${esc(c.name)}</button>`).join('')}</div>
    ${body}
    <div class="sticky"><div class="total" style="margin:0 0 8px"><small>${sel.length} artículo(s) seleccionado(s)</small><b id="tot">${CLP(tot)}</b></div><button class="btn" onclick="grabarSuper()" ${sel.length ? '' : 'disabled'}>Grabar compra</button></div>
    <p class="note">El precio lista solo cambia cuando tú lo editas. Puedes grabar el mismo artículo varias veces en el día.</p>`;
}
function setLista(id, v) { const a = D.arts.find(x => x.id === id); a.lista = Math.max(0, Math.round(+v || 0)); save(); render(); }
const qtyArt = a => { const q = +String(S.qty[a.id] || '').replace(',', '.'); const r = Math.round(q * 10) / 10; return r > 0 ? r : 1; }; // máximo 1 decimal (ej: 1,4 kg)
const totalArt = a => { const p = Math.round(+S.paid[a.id]); return p > 0 ? p : Math.round(a.lista * qtyArt(a)); };
const unitArt = a => Math.round(totalArt(a) / qtyArt(a));
function updRow(id) {
  const a = D.arts.find(x => x.id === id);
  $('#r' + id).value = CLP(a.lista * qtyArt(a)); $('#p' + id).placeholder = Math.round(a.lista * qtyArt(a)); $('#u' + id).value = CLP(unitArt(a));
  $('#tot').textContent = CLP(D.arts.filter(x => S.chk[x.id]).reduce((s, x) => s + totalArt(x), 0));
}
function grabarSuper() {
  const d = $('#sf').value || today(); let n = 0;
  D.arts.filter(a => S.chk[a.id]).forEach(a => {
    const q = qtyArt(a), t = totalArt(a);
    if (t > 0) { D.recs.push({id: uid(), d, itemId: SUPER, amt: t, qty: q, unit: unitArt(a), note: a.name + (q !== 1 ? ' × ' + String(q).replace('.', ',') : ''), artId: a.id}); a.ult = unitArt(a); n++; }
  });
  S.chk = {}; S.paid = {}; S.qty = {}; save(); render(); toast(n ? 'Compra grabada' : 'Nada que grabar: los valores son 0');
}

/* ---------- estadísticas ---------- */
const COL = ['#3B82C4', '#F29E4C', '#2E9E6B', '#8E6BBF', '#E5604F', '#5B3A29', '#17A2B8', '#C9A227'];
function rango() {
  const t = new Date(), d = n => { const x = new Date(); x.setDate(x.getDate() - n); return iso(x); };
  const y = today().slice(0, 4), m = curYM();
  return {dia: [today(), today()], sem: [d(6), today()], mes: [m + '-01', m + '-31'], ano: [y + '-01-01', y + '-12-31'], rango: [S.r1 || m + '-01', S.r2 || today()]}[S.per];
}
function pie(data) {
  const tot = data.reduce((s, x) => s + x[1], 0); if (!tot) return '<div class="empty">Sin gastos en este período.</div>';
  let a0 = -Math.PI / 2, out = '';
  data.forEach((x, i) => { const a = x[1] / tot * 2 * Math.PI, a1 = a0 + a, lg = a > Math.PI ? 1 : 0, R = 70, p = t => [100 + R * Math.cos(t), 90 + R * Math.sin(t)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    out += data.length === 1 ? `<circle cx="100" cy="90" r="70" fill="${COL[i % 8]}"/>` : `<path d="M100 90L${x0} ${y0}A${R} ${R} 0 ${lg} 1 ${x1} ${y1}Z" fill="${COL[i % 8]}" stroke="#fff" stroke-width="2"/>`; a0 = a1; });
  return `<svg viewBox="0 0 200 180" width="100%" style="max-width:260px;display:block;margin:auto" role="img" aria-label="Gráfico de torta">${out}</svg><div class="leg">${data.map((x, i) => `<span style="--c:${COL[i % 8]}">${esc(x[0])} ${Math.round(x[1] / tot * 100)}% · ${CLP(x[1])}</span>`).join('')}</div>`;
}
function barras(vals, labels, color) {
  const mx = Math.max(...vals, 1), w = 300, h = 140, bw = w / vals.length;
  return `<svg viewBox="0 0 ${w} ${h + 34}" width="100%" role="img" aria-label="Gráfico de barras">${vals.map((v, i) => { const bh = v / mx * h;
    return `<rect x="${i * bw + 8}" y="${h - bh + 16}" width="${bw - 16}" height="${bh}" rx="3" fill="${color}"/><text x="${i * bw + bw / 2}" y="${h - bh + 11}" text-anchor="middle">${v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.round(v / 1000) + 'k'}</text><text x="${i * bw + bw / 2}" y="${h + 30}" text-anchor="middle">${labels[i]}</text>`; }).join('')}<line x1="0" x2="${w}" y1="${h + 16}" y2="${h + 16}" stroke="#DCE4E9"/></svg>`;
}
function vStats() {
  const [a, b] = rango(), rs = D.recs.filter(r => r.d >= a && r.d <= b), m = {}, sc = {};
  rs.forEach(r => { const it = itemOf(r.itemId); if (!it) return; const s = subOf(it.sub), k = (s ? s.cat + ' › ' + s.name : 'Sin subcategoría'); m[k] = (m[k] || 0) + r.amt;
    if (r.itemId === SUPER && r.artId) { const ar = D.arts.find(x => x.id === r.artId), c = ar && artCatOf(ar.cat); const kk = c ? c.name : 'Sin categoría'; sc[kk] = (sc[kk] || 0) + r.amt; } });
  const data = Object.entries(m).sort((x, y) => y[1] - x[1]), sdata = Object.entries(sc).sort((x, y) => y[1] - x[1]);
  const meses = [5, 4, 3, 2, 1, 0].map(n => addMonths(curYM(), -n));
  const tots = meses.map(x => totalMes(x));
  if (!S.statItem || !itemOf(S.statItem)) S.statItem = (itemsSorted()[0] || {}).id;
  const iv = meses.map(x => totalMes(x, S.statItem));
  const bl = (vals, color) => barras(vals, meses.map(ymLabel), color);
  return head('Estadísticas', 1) + `<div class="chips">${[['dia', 'Día'], ['sem', 'Semana'], ['mes', 'Mes'], ['ano', 'Año'], ['rango', 'Rango']].map(([k, l]) => `<button class="chip ${S.per === k ? 'on' : ''}" onclick="S.per='${k}';render()">${l}</button>`).join('')}</div>
    ${S.per === 'rango' ? `<div class="pair"><div><label for="d1">Desde</label><input id="d1" type="date" value="${a}" onchange="S.r1=this.value;render()"></div><div><label for="d2">Hasta</label><input id="d2" type="date" value="${b}" onchange="S.r2=this.value;render()"></div></div>` : `<p class="note">${S.per === 'dia' ? 'Hoy ' + fdy(a) : S.per === 'sem' ? 'Últimos 7 días, hasta hoy' : S.per === 'mes' ? ymLong(curYM()) : 'Año ' + a.slice(0, 4)}</p>`}
    <h2>Gasto por categoría y subcategoría</h2><div class="total">${pie(data)}</div>
    ${sdata.length ? `<h2>Súper: necesarios y otros</h2><div class="total">${pie(sdata)}</div>` : ''}
    <h2>Total por mes</h2><div class="total">${bl(tots, '#1F4E5F')}</div>
    <h2>Un ítem en el tiempo</h2><label for="si">Ítem</label><select id="si" onchange="S.statItem=this.value;render()">${opts(itemsSorted(), S.statItem, i => i.id, i => i.name)}</select>
    <div class="total">${bl(iv, '#2E9E6B')}</div>`;
}

/* ---------- configurar (crear, editar, eliminar) ---------- */
const cfgIs = (t, id) => S.cfg && S.cfg.t === t && S.cfg.id === id;
function actions(t, id, sys) {
  if (sys) return '<small>🔒</small>';
  return `<button class="ic" aria-label="Editar" onclick="S.cfg={t:'${t}',id:'${id}'};S.cfgDel=null;render()">✏️</button><button class="ic" aria-label="Eliminar" onclick="S.cfgDel='${t}:${id}';S.cfg=null;render()">🗑</button>`;
}
const delBar = (t, id, fn) => S.cfgDel === t + ':' + id ? `<div class="edit" style="width:100%"><span style="flex:1;align-self:center">¿Eliminar?</span><button class="btn sm bad" onclick="${fn}('${id}')">Eliminar</button><button class="btn sm alt" onclick="S.cfgDel=null;render()">No</button></div>` : '';
const catSel = (id, cur) => `<select id="${id}"><option ${cur === 'Fijo' ? 'selected' : ''}>Fijo</option><option ${cur === 'Variable' ? 'selected' : ''}>Variable</option></select>`;
function vConf() {
  const subRows = subsSorted().map(s => cfgIs('sub', s.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(s.name)}"><label for="cc">Categoría</label>${catSel('cc', s.cat)}<div class="edit"><button class="btn sm" onclick="saveSub('${s.id}')">Guardar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` :
    `<div class="row st"><div class="g"><b>${esc(s.name)}</b> ${tagCat(s.cat)}</div>${actions('sub', s.id, s.sys)}${delBar('sub', s.id, 'delSub')}</div>`).join('');
  const itRows = itemsSorted().map(i => cfgIs('item', i.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(i.name)}"><label for="cs">Subcategoría</label><select id="cs">${opts(subsSorted(s => !s.sys), i.sub, s => s.id, s => s.name)}</select><div class="edit"><button class="btn sm" onclick="saveItem('${i.id}')">Guardar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` :
    `<div class="row st"><div class="g"><b>${esc(i.name)}</b><small>${esc(subLabel(i.id))}</small></div>${actions('item', i.id, i.sys)}${delBar('item', i.id, 'delItem')}</div>`).join('');
  const acRows = sorted(D.artCats, c => c.name).map(c => cfgIs('ac', c.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(c.name)}"><div class="edit"><button class="btn sm" onclick="saveAc('${c.id}')">Guardar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` :
    `<div class="row st"><div class="g"><span class="tag ${artTag(c.name)}">${esc(c.name)}</span></div>${actions('ac', c.id)}${delBar('ac', c.id, 'delAc')}</div>`).join('');
  const arRows = sorted(D.arts, a => a.name).map(a => { const c = artCatOf(a.cat); return cfgIs('art', a.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(a.name)}"><label for="cc">Categoría</label><select id="cc">${opts(sorted(D.artCats, x => x.name), a.cat, x => x.id, x => x.name)}</select><label for="cl">Valor lista (CLP)</label><input id="cl" type="number" inputmode="numeric" min="0" value="${a.lista}"><div class="edit"><button class="btn sm" onclick="saveArt('${a.id}')">Guardar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` :
    `<div class="row st"><div class="g"><b>${esc(a.name)}</b><small>Lista ${CLP(a.lista)}</small></div><span class="tag ${artTag(c ? c.name : '')}">${esc(c ? c.name : 'Sin categoría')}</span>${actions('art', a.id)}${delBar('art', a.id, 'delArt')}</div>`; }).join('');
  const add = (t, label) => cfgIs(t, 'new') ? '' : `<button class="btn alt" onclick="S.cfg={t:'${t}',id:'new'};S.cfgDel=null;render()">+ ${label}</button>`;
  const form = (t, html, fn) => cfgIs(t, 'new') ? `<div class="form">${html}<div class="edit"><button class="btn sm" onclick="${fn}">Agregar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` : '';
  const subsEd = subsSorted(s => !s.sys), acs = sorted(D.artCats, x => x.name);
  return head('Configurar', 1) +
    `<h2>Subcategorías</h2>${subRows}${form('sub', '<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Mascotas"><label for="cc">Categoría</label>' + catSel('cc', 'Variable'), 'addSub()')}${add('sub', 'Agregar subcategoría')}
    <h2>Ítems de gasto</h2>${itRows}${form('item', `<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Veterinario"><label for="cs">Subcategoría</label><select id="cs">${opts(subsEd, '', s => s.id, s => s.name)}</select>`, 'addItem()')}${subsEd.length ? add('item', 'Agregar ítem') : '<p class="note">Crea primero una subcategoría para poder agregar ítems.</p>'}
    <h2>Categorías de artículos</h2>${acRows}${form('ac', '<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Aseo">', 'addAc()')}${add('ac', 'Agregar categoría')}
    <h2>Artículos del súper</h2>${arRows || '<div class="empty">Aún no hay artículos.</div>'}${form('art', `<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Leche entera 1L"><label for="cc">Categoría</label><select id="cc">${opts(acs, '', x => x.id, x => x.name)}</select><label for="cl">Valor lista (CLP)</label><input id="cl" type="number" inputmode="numeric" min="0" placeholder="0">`, 'addArt()')}${acs.length ? add('art', 'Agregar artículo') : '<p class="note">Crea primero una categoría de artículos.</p>'}`;
}
const nm = () => $('#cn').value.trim();
function ok(msg) { S.cfg = S.cfgDel = null; save(); render(); toast(msg); }
function addSub() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.subs, n)) return toast('Esa subcategoría ya existe'); D.subs.push({id: uid(), name: n, cat: $('#cc').value}); ok('Subcategoría creada'); }
function saveSub(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.subs, n, id)) return toast('Ese nombre ya existe'); const s = subOf(id); s.name = n; s.cat = $('#cc').value; ok('Subcategoría actualizada'); }
function delSub(id) { if (D.items.some(i => i.sub === id)) { S.cfgDel = null; render(); return toast('Tiene ítems asociados. Muévelos o elimínalos primero'); } D.subs = D.subs.filter(s => s.id !== id); ok('Subcategoría eliminada'); }
function addItem() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.items, n)) return toast('Ese ítem ya existe'); D.items.push({id: uid(), name: n, sub: $('#cs').value}); ok('Ítem creado'); }
function saveItem(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.items, n, id)) return toast('Ese nombre ya existe'); const i = itemOf(id); i.name = n; i.sub = $('#cs').value; ok('Ítem actualizado'); }
function delItem(id) { if (D.recs.some(r => r.itemId === id)) { S.cfgDel = null; render(); return toast('Tiene registros. Elimina o reasigna esos registros primero'); } D.items = D.items.filter(i => i.id !== id); ok('Ítem eliminado'); }
function addAc() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.artCats, n)) return toast('Esa categoría ya existe'); D.artCats.push({id: uid(), name: n}); ok('Categoría creada'); }
function saveAc(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.artCats, n, id)) return toast('Ese nombre ya existe'); artCatOf(id).name = n; ok('Categoría actualizada'); }
function delAc(id) { if (D.arts.some(a => a.cat === id)) { S.cfgDel = null; render(); return toast('Hay artículos en esta categoría. Cámbialos primero'); } D.artCats = D.artCats.filter(c => c.id !== id); ok('Categoría eliminada'); }
function addArt() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.arts, n)) return toast('Ese artículo ya existe'); D.arts.push({id: uid(), name: n, cat: $('#cc').value, lista: Math.max(0, Math.round(+$('#cl').value || 0)), ult: 0}); ok('Artículo creado'); }
function saveArt(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.arts, n, id)) return toast('Ese nombre ya existe'); const a = D.arts.find(x => x.id === id); a.name = n; a.cat = $('#cc').value; a.lista = Math.max(0, Math.round(+$('#cl').value || 0)); ok('Artículo actualizado'); }
function delArt(id) { D.arts = D.arts.filter(a => a.id !== id); delete S.chk[id]; ok('Artículo eliminado (sus compras pasadas se conservan)'); }

/* ---------- respaldo ---------- */
function exportar() {
  const blob = new Blob([JSON.stringify({app: 'misgastos', version: 1, exportedAt: new Date().toISOString(), data: D}, null, 1)], {type: 'application/json'});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'misgastos-' + today() + '.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  D.lastBackup = today(); save(); render(); toast('Respaldo descargado. Guárdalo en tu nube o correo');
}
function leerImp(inp) {
  const f = inp.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => { try { const j = JSON.parse(rd.result), d = j.data || j; if (!valid(d)) throw 0; S.pend = {d, at: j.exportedAt || ''}; render(); } catch (e) { toast('El archivo no es un respaldo válido'); } };
  rd.readAsText(f);
}
function confirmarImp() { const d = ensureSys(S.pend.d); d.lastBackup = d.lastBackup || null; D = d; S.pend = null; S.chk = {}; S.paid = {}; S.qty = {}; save(); render(); toast('Datos restaurados'); }
function vResp() {
  return head('Respaldo', 1) + banner() + `<div class="total"><small>Último respaldo</small><b>${D.lastBackup ? fdy(D.lastBackup) : 'Nunca'}</b><small>El aviso naranja aparece pasados 6 días.</small></div>
    <button class="btn" onclick="exportar()">Descargar respaldo</button>
    <p class="note">Descarga un archivo con todos tus datos. Guárdalo en tu nube o envíalo a tu correo. Si cambias de celular o borras los datos de la app, podrás restaurarlo aquí.</p>
    <h2>Restaurar desde un respaldo</h2><label for="imp">Elige el archivo .json</label><input id="imp" type="file" accept=".json,application/json" onchange="leerImp(this)">
    ${S.pend ? `<div class="banner" style="margin-top:14px;display:block"><b>¿Reemplazar tus datos actuales?</b><br>El respaldo tiene ${S.pend.d.recs.length} registros${S.pend.at ? ' (del ' + fdy(S.pend.at.slice(0, 10)) + ')' : ''}. Tus datos actuales (${D.recs.length} registros) se perderán.<div class="edit"><button class="btn sm bad" onclick="confirmarImp()">Reemplazar</button><button class="btn sm alt" onclick="S.pend=null;render()">Cancelar</button></div></div>` : ''}
    ${memOnly ? '<p class="note" style="color:var(--inn)">No se pudo guardar en el celular. Descarga un respaldo ahora.</p>' : ''}`;
}

/* ---------- arranque ---------- */
function render() {
  const v = {menu: vMenu, nuevo: vNuevo, gastos: vGastos, item: vItem, super: vSuper, regs: vRegs, stats: vStats, conf: vConf, resp: vResp}[S.screen];
  const y = scrollY; $('#app').innerHTML = v(); scrollTo(0, y);
}
render();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
