'use strict';
/* Mis Gastos: todos los datos viven en este celular (localStorage). Montos en pesos chilenos enteros. */
const KEY = 'misgastos.v1';
const PREV = 'misgastos.antes-de-restaurar'; // copia automática previa a restaurar
const PINK = 'misgastos.pin';                 // PIN opcional (solo el hash)
const MES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const MESL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const SUPER = 'super';           // ítem del sistema: se calcula con las compras del súper
const SUB_ALI = 's-alimentacion'; // subcategoría del sistema (no se ofrece al registrar gastos sueltos)
const MAXAMT = 9999999999;        // tope de un monto: $9.999.999.999
const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
const DATE_OK = /^\d{4}-\d{2}-\d{2}$/;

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
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const $ = s => document.querySelector(s);
const ym = d => d.slice(0, 7);
const curYM = () => today().slice(0, 7);
function addMonths(y_m, n) { let [y, m] = y_m.split('-').map(Number); m += n - 1; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + p2(m + 1); }
const ymLabel = s => MES[+s.slice(5) - 1];
const ymLong = s => MESL[+s.slice(5) - 1] + ' ' + s.slice(0, 4);
const fdt = s => { const d = new Date(s); return isNaN(d) ? '' : fdy(iso(d)) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
function monto(v) { // valida un monto escrito por el usuario
  const m = Math.round(+v);
  if (!(m > 0)) { toast('Ingresa un valor mayor a 0'); return null; }
  if (m > MAXAMT) { toast('El monto es demasiado grande'); return null; }
  return m;
}

/* ---------- datos ---------- */
function seed() {
  const v = {cb: uid(), edu: uid(), ent: uid(), ropa: uid(), viv: uid()};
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
/* Revisa y limpia los datos (al abrir y al restaurar). Devuelve {d, bad} o null si no sirven.
   Así un dato dañado o un respaldo alterado no deja la app en blanco ni puede ejecutar código. */
function sanit(src) {
  if (!src || typeof src !== 'object') return null;
  const L = {};
  for (const k of ['subs', 'items', 'artCats', 'arts', 'recs']) { if (!Array.isArray(src[k])) return null; L[k] = src[k].filter(x => x && typeof x === 'object'); }
  let bad = 0;
  const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const name = s => str(s, 80) || 'Sin nombre';
  const int = (n, min) => { n = Math.round(+n); return Number.isFinite(n) && n >= min && n <= MAXAMT ? n : null; };
  const okDate = s => typeof s === 'string' && DATE_OK.test(s) && !isNaN(Date.parse(s));
  const remap = (list, build) => {
    const m = Object.create(null), seen = new Set(), out = [];
    list.forEach(x => {
      const id = String(x.id == null ? '' : x.id), nid = ID_OK.test(id) && !seen.has(id) ? id : uid();
      if (!(id in m)) m[id] = nid; seen.add(nid);
      const o = build(x, nid); if (o) out.push(o); else bad++;
    });
    return [out, m];
  };
  const [subs, ms] = remap(L.subs, (x, id) => ({id, name: name(x.name), cat: x.cat === 'Fijo' ? 'Fijo' : 'Variable'}));
  const [items, mi] = remap(L.items, (x, id) => ({id, name: name(x.name), sub: ms[x.sub] || ''}));
  const [artCats, mc] = remap(L.artCats, (x, id) => ({id, name: name(x.name)}));
  const [arts, ma] = remap(L.arts, (x, id) => ({id, name: name(x.name), cat: mc[x.cat] || '', lista: int(x.lista, 0) ?? 0, ult: int(x.ult, 0) ?? 0}));
  const [recs] = remap(L.recs, (x, id) => {
    const amt = int(x.amt, 1); if (!okDate(x.d) || amt == null) return null;
    const r = {id, d: x.d, itemId: mi[x.itemId] || (ID_OK.test(String(x.itemId)) ? String(x.itemId) : 'borrado'), amt, note: str(x.note, 120)};
    const q = Math.round(+x.qty * 10) / 10; if (q > 0 && q <= 99999) r.qty = q;
    const u = int(x.unit, 0); if (r.qty && u != null) r.unit = u;
    if (x.artId != null) { const a = ma[x.artId] || (ID_OK.test(String(x.artId)) ? String(x.artId) : null); if (a) r.artId = a; }
    return r;
  });
  return {bad, d: {v: 1, createdAt: okDate(src.createdAt) ? src.createdAt : today(), lastBackup: okDate(src.lastBackup) ? src.lastBackup : null, subs, items, artCats, arts, recs}};
}
function ensureSys(d) {
  let s = d.subs.find(x => x.id === SUB_ALI);
  if (!s) d.subs.push(s = {id: SUB_ALI, name: 'Alimentación'});
  s.cat = 'Variable'; s.sys = true;
  let i = d.items.find(x => x.id === SUPER);
  if (!i) d.items.push(i = {id: SUPER, name: 'Supermercado/Almacén'});
  i.sub = SUB_ALI; i.sys = true;
  return d;
}
let D, bootMsg = '';
(() => {
  let raw = null, parsed = null;
  try { raw = localStorage.getItem(KEY); } catch (e) {}
  try { parsed = raw ? JSON.parse(raw) : null; } catch (e) {}
  const r = parsed && sanit(parsed);
  if (r) { D = r.d; if (r.bad) bootMsg = 'Se omitieron ' + r.bad + ' dato(s) dañado(s) al abrir.'; return; }
  if (raw) { // nunca sobrescribir datos ilegibles sin guardar una copia
    try { localStorage.setItem(KEY + '.danado-' + Date.now(), raw); } catch (e) {}
    bootMsg = 'Los datos guardados estaban dañados. Se guardó una copia y se empezó de cero. Restaura tu último respaldo en Respaldo.';
  }
  D = seed();
})();
ensureSys(D);
let memOnly = false;
function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); memOnly = false; } catch (e) { memOnly = true; toast('No se pudo guardar en el celular'); } }
save();
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

/* ---------- cifrado (PIN y respaldo protegido) ---------- */
const HAS_CRYPTO = !!(window.crypto && crypto.subtle);
const te = new TextEncoder();
const toB64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function pinHash(pin, salt, iter) {
  const k = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toB64(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, k, 256));
}
async function aesKey(pass, salt, iter) {
  const k = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, k, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
async function cifrar(obj, pass) {
  const salt = rnd(16), iv = rnd(12), iter = 250000, key = await aesKey(pass, salt, iter);
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, te.encode(JSON.stringify(obj)));
  return {app: 'misgastos', version: 2, exportedAt: obj.exportedAt, enc: {alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter, salt: toB64(salt), iv: toB64(iv)}, data: toB64(ct)};
}
async function descifrar(j, pass) {
  const e = j.enc, iter = Math.round(+e.iter);
  if (!(iter >= 1000 && iter <= 5e6)) throw 0;
  const key = await aesKey(pass, fromB64(e.salt), iter);
  const pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromB64(e.iv)}, key, fromB64(j.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
let PIN = null;
try { const p = JSON.parse(localStorage.getItem(PINK) || 'null'); if (p && p.hash && p.salt && p.iter) PIN = p; } catch (e) {}
const pinOk = p => /^\d{4,8}$/.test(p);
async function checkPin(p) { return !!PIN && HAS_CRYPTO && await pinHash(p, fromB64(PIN.salt), PIN.iter) === PIN.hash; }
async function setPin(p) { const salt = rnd(16), iter = 150000; PIN = {salt: toB64(salt), iter, hash: await pinHash(p, salt, iter)}; localStorage.setItem(PINK, JSON.stringify(PIN)); }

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
const diasRespaldo = () => Math.max(0, Math.round((Date.parse(today()) - Date.parse(D.lastBackup || D.createdAt)) / 864e5));
const artTag = n => /^necesario$/i.test(n) ? 'nec' : /^innecesario$/i.test(n) ? 'inn' : 'otro';
const dupName = (list, name, exceptId) => list.some(x => x.id !== exceptId && cmp(x.name, name.trim()) === 0);
const opts = (list, sel, val, lab) => list.map(x => `<option value="${esc(val(x))}" ${val(x) === sel ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
const itemsSorted = (filter = () => true) => sorted(D.items.filter(filter), i => i.name);
const subsSorted = (filter = () => true) => sorted(D.subs.filter(filter), s => s.name);
function recalcUlt(artId) { // "último unitario pagado" = el de la compra más reciente de ese artículo
  const a = D.arts.find(x => x.id === artId); if (!a) return;
  const l = D.recs.filter(r => r.artId === artId && r.itemId === SUPER && r.unit > 0).sort((x, y) => x.d.localeCompare(y.d));
  a.ult = l.length ? l[l.length - 1].unit : 0;
}

/* ---------- estado de pantalla ---------- */
const S = {screen: 'menu', sel: null, editing: null, confirm: null, filtro: 'Todos', rm: curYM(), q: '', per: 'mes', r1: '', r2: '', statItem: null,
  chk: {}, paid: {}, qty: {}, superDate: null, superCat: 'Todas', cfg: null, cfgDel: null, pend: null, info: 0,
  locked: !!PIN, pinIn: '', pinFails: 0, pinWait: 0, pinBusy: false, askBk: false, encOn: false, upd: false};
function go(s, sel) { S.screen = s; S.sel = sel || null; S.editing = S.confirm = S.cfg = S.cfgDel = S.pend = null; S.askBk = false; S.info = 0; render(); scrollTo(0, 0); }
let tt, undoSnap = null;
function toast(t, undo) {
  const e = $('#toast');
  e.innerHTML = esc(t) + (undo ? ' <button class="tbtn" onclick="deshacer()">Deshacer</button>' : '');
  e.hidden = false; clearTimeout(tt);
  tt = setTimeout(() => { e.hidden = true; if (undo) undoSnap = null; }, undo ? 7000 : 2400);
}
function snap() { undoSnap = JSON.stringify(D); }
function deshacer() { if (!undoSnap) return; D = JSON.parse(undoSnap); undoSnap = null; save(); render(); toast('Listo, se deshizo'); }

/* ---------- ayuda (botón i) ---------- */
const HELP = {
  menu: ['Menú', '<ul><li><b>+</b> registra un gasto rápido.</li><li>El total suma todos los registros del mes actual.</li><li>Aviso naranja: pasaron más de 6 días sin respaldo.</li><li>Tus datos quedan solo en este celular.</li></ul>'],
  nuevo: ['Registrar gasto', '<ul><li>Elige subcategoría, ítem, fecha y valor en pesos.</li><li>Las compras del súper se registran en el botón Súper.</li><li>Puedes corregirlo después en Registros.</li></ul>'],
  gastos: ['Gastos del mes', '<ul><li>Ítems separados en Fijos y Variables.</li><li>Prom. 3m: promedio de los 3 meses anteriores con gasto.</li><li>Mes ant.: último mes con gasto.</li><li>Toca un ítem para registrar o ver su detalle.</li></ul>'],
  item: ['Detalle del ítem', '<ul><li>Muestra promedio, último mes y total del mes.</li><li>Graba aquí un gasto de este ítem.</li><li>✏️ edita y 🗑 elimina un registro (con opción Deshacer).</li></ul>'],
  super: ['Supermercado/Almacén', '<ul><li>Marca los artículos comprados.</li><li>Cantidad acepta 1 decimal (ej. 1,4 kg).</li><li>Si dejas vacío el total pagado, se usa precio lista × cantidad.</li><li>El precio lista solo cambia si tú lo editas.</li></ul>'],
  regs: ['Registros', '<ul><li>Filtra por mes, por ítem o escribe para buscar (ej. leche).</li><li>✏️ edita fecha, ítem o valor.</li><li>🗑 elimina; tienes unos segundos para Deshacer.</li></ul>'],
  stats: ['Estadísticas', '<ul><li>Elige Día, Semana, Mes, Año o un Rango.</li><li>Tortas: reparto por subcategoría y del súper por tipo.</li><li>Barras: últimos 6 meses.</li></ul>'],
  conf: ['Configurar', '<ul><li>Crea, renombra o elimina subcategorías, ítems, categorías y artículos.</li><li>Alimentación y Supermercado solo se pueden renombrar.</li><li>No se borra algo que tenga registros: muévelos primero.</li><li>PIN opcional: oculta la app a quien tome tu celular.</li></ul>'],
  resp: ['Respaldo', '<ul><li>Descarga un archivo con todos tus datos y guárdalo en tu nube o correo.</li><li>Confirma que quedó guardado: solo así se marca el respaldo.</li><li>Contraseña opcional: si la olvidas, el archivo no se abre.</li><li>Antes de restaurar se guarda una copia de tus datos actuales.</li></ul>'],
  lock: ['Olvidé mi PIN', '<ul><li>El PIN no se puede recuperar.</li><li>Puedes borrar SOLO los datos de Mis Gastos con el botón de abajo. No afecta a tus otras apps.</li><li>Luego restaura tu último respaldo en Respaldo.</li><li>Evita “Borrar datos del sitio” en Chrome: borra todas tus apps.</li></ul><div id="clm-host"></div>']
};
function vInfo() {
  const [t, h] = HELP[S.locked ? 'lock' : S.screen] || HELP.menu;
  return `<div class="modal" onclick="if(event.target===this){S.info=0;render()}"><div class="card" role="dialog" aria-label="Ayuda"><h2>ℹ️ ${t}</h2>${h}<button class="btn" onclick="S.info=0;render()">Entendido</button></div></div>`;
}

/* ---------- componentes ---------- */
const head = (t, back) => `<header>${back ? '<button aria-label="Volver" onclick="go(\'menu\')">←</button>' : ''}<h1>${t}</h1><span>${ymLong(curYM())}</span><button class="info" aria-label="Ayuda" onclick="S.info=1;render()">i</button></header>`;
const tagCat = c => { c = c === 'Fijo' ? 'Fijo' : 'Variable'; return `<span class="tag ${c.toLowerCase()}">${c}</span>`; };
function banner() {
  const d = diasRespaldo();
  if (d > 6) return `<div class="banner"><span>⚠️ ${D.lastBackup ? 'Último respaldo hace' : 'Aún sin respaldo. Usas la app hace'} <b>${d} días</b></span><button class="btn sm" onclick="go('resp')">Respaldar</button></div>`;
  return `<div class="banner ok">✓ ${D.lastBackup ? 'Respaldo al día (hace ' + d + ' días)' : 'Aún sin respaldo (' + d + ' días de uso)'}</div>`;
}
const sticky = html => `<div class="sticky">${html}</div>`;

/* ---------- menú ---------- */
function vMenu() {
  let f = 0, v = 0;
  D.items.forEach(i => { const a = actual(i.id); catOfItem(i) === 'Fijo' ? f += a : v += a; });
  const b = (ic, tx, s) => `<button class="bar" onclick="go('${s}')"><i></i><i></i><i></i><i></i><span><em>${ic}</em>${tx}</span></button>`;
  return head('Mis Gastos') +
    (S.upd ? `<div class="banner"><span>✨ Hay una nueva versión lista.</span><button class="btn sm" onclick="location.reload()">Actualizar</button></div>` : '') +
    (bootMsg ? `<div class="banner" style="display:block">${esc(bootMsg)}<div class="edit"><button class="btn sm alt" onclick="bootMsg='';render()">Entendido</button></div></div>` : '') +
    banner() +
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
    ${sticky('<button class="btn" onclick="grabarNuevo()">Grabar</button>')}
    <p class="note">Las compras del supermercado se registran desde el botón Súper.</p>`;
}
function chNuevo() { const s = $('#ns').value; $('#ni').innerHTML = opts(itemsSorted(i => i.sub === s && !i.sys), '', i => i.id, i => i.name); $('#nc').textContent = subOf(s).cat; }
function grabarNuevo() {
  const m = monto($('#nm').value); if (m == null) return;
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
    ${sticky(`<button class="btn" onclick="addRec('${it.id}')">Grabar</button>`)}`}
    <h2>Registros de este mes</h2>${mine.map(recRow).join('') || '<div class="empty">Sin registros aún.</div>'}`;
}
function addRec(id) { const m = monto($('#m').value); if (m == null) return; D.recs.push({id: uid(), d: $('#f').value || today(), itemId: id, amt: m, note: ''}); save(); render(); toast('Gasto grabado'); }

/* ---------- registros (con editar y eliminar) ---------- */
function recRow(r) {
  const ed = S.editing === r.id, cf = S.confirm === r.id, it = itemOf(r.itemId);
  return `<div class="rec"><div class="l"><div class="g"><small><b>${esc(fdy(r.d))}</b></small><br><small>${esc(subLabel(r.itemId))}</small><br><b>${esc(it ? it.name : '(ítem eliminado)')}${r.note ? ' · ' + esc(r.note) : ''}</b></div><b>${CLP(r.amt)}</b>
    <button class="ic" aria-label="Editar" onclick="S.editing='${r.id}';S.confirm=null;render()">✏️</button><button class="ic" aria-label="Eliminar" onclick="S.confirm='${r.id}';S.editing=null;render()">🗑</button></div>
    ${ed ? `<div style="margin-top:8px"><label for="ed${r.id}">Fecha</label><input id="ed${r.id}" type="date" value="${esc(r.d)}">
      <label for="ei${r.id}">Ítem</label><select id="ei${r.id}" onchange="chSub('${r.id}')">${opts(itemsSorted(), r.itemId, i => i.id, i => i.name)}</select><small id="es${r.id}" style="color:var(--mut)">${esc(subLabel(r.itemId))}</small>
      <label for="e${r.id}">Valor (CLP)</label><input id="e${r.id}" type="number" inputmode="numeric" min="1" value="${r.amt}">
      <div class="edit"><button class="btn sm" onclick="saveEdit('${r.id}')">Guardar</button><button class="btn sm alt" onclick="S.editing=null;render()">Cancelar</button></div></div>` : ''}
    ${cf ? `<div class="edit"><span style="flex:1;align-self:center">¿Eliminar este registro?</span><button class="btn sm bad" onclick="delRec('${r.id}')">Eliminar</button><button class="btn sm alt" onclick="S.confirm=null;render()">No</button></div>` : ''}</div>`;
}
function chSub(id) { $('#es' + id).textContent = subLabel($('#ei' + id).value); }
function saveEdit(id) {
  const v = monto($('#e' + id).value); if (v == null) return;
  const r = D.recs.find(x => x.id === id); if (!r) return;
  r.amt = v; r.itemId = $('#ei' + id).value; r.d = $('#ed' + id).value || r.d;
  if (r.qty) r.unit = Math.round(r.amt / r.qty); // compras del súper: el unitario sigue al total
  if (r.artId) recalcUlt(r.artId);
  S.editing = null; save(); render(); toast('Registro actualizado');
}
function delRec(id) {
  const r = D.recs.find(x => x.id === id); snap();
  D.recs = D.recs.filter(x => x.id !== id); if (r && r.artId) recalcUlt(r.artId);
  S.confirm = null; save(); render(); toast('Registro eliminado', true);
}
const recText = r => { const it = itemOf(r.itemId); return [it ? it.name : '', r.note, subLabel(r.itemId), fdy(r.d), r.amt].join(' '); };
function regsList() {
  const q = norm(S.q.trim());
  const list = D.recs.filter(r => (S.filtro === 'Todos' || r.itemId === S.filtro) && (S.rm === 'Todos' || ym(r.d) === S.rm) && (!q || norm(recText(r)).includes(q))).sort((a, b) => b.d.localeCompare(a.d));
  const shown = list.slice(0, 200);
  return `<h2>${list.length} registro(s) · ${CLP(list.reduce((a, r) => a + r.amt, 0))}</h2>${shown.map(recRow).join('') || '<div class="empty">No hay registros con estos filtros.</div>'}${list.length > 200 ? '<p class="note">Se muestran los 200 más recientes. Usa los filtros para ver otros.</p>' : ''}`;
}
function updRegs() { $('#rl').innerHTML = regsList(); }
function vRegs() {
  const meses = [...new Set(D.recs.map(r => ym(r.d)).concat(curYM()))].sort().reverse();
  return head('Registros', 1) + `<div class="pair"><div><label for="rm">Mes</label><select id="rm" onchange="S.rm=this.value;updRegs()"><option value="Todos">Todos los meses</option>${meses.map(m => `<option value="${m}" ${S.rm === m ? 'selected' : ''}>${ymLong(m)}</option>`).join('')}</select></div>
    <div><label for="fl">Ítem</label><select id="fl" onchange="S.filtro=this.value;updRegs()"><option value="Todos">Todos</option>${opts(itemsSorted(), S.filtro, i => i.id, i => i.name)}</select></div></div>
    <label for="q">Buscar</label><input id="q" type="search" placeholder="Ej: leche, luz, 15000" value="${esc(S.q)}" oninput="S.q=this.value;updRegs()">
    <div id="rl">${regsList()}</div>`;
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
      ${on ? `<div class="pair"><div><label for="q${a.id}">Cantidad</label><input id="q${a.id}" type="number" inputmode="decimal" min="0" step="0.1" placeholder="1" value="${esc(S.qty[a.id] || '')}" oninput="S.qty['${a.id}']=this.value;updRow('${a.id}')"></div>
      <div><label>Total referencial (lista × cantidad)</label><input class="lock" id="r${a.id}" value="${CLP(a.lista * qtyArt(a))}" readonly></div></div>
      <label for="p${a.id}">Total pagado (vacío = total referencial)</label><input id="p${a.id}" type="number" inputmode="numeric" min="0" placeholder="${Math.round(a.lista * qtyArt(a))}" value="${esc(S.paid[a.id] || '')}" oninput="S.paid['${a.id}']=this.value;updRow('${a.id}')">
      <label>Valor unitario pagado (calculado)</label><input class="lock" id="u${a.id}" value="${CLP(unitArt(a))}" readonly>` : ''}</div>`; }).join('');
  return head('Supermercado/Almacén', 1) + `<label for="sf">Fecha de compra</label><input id="sf" type="date" value="${esc(S.superDate)}" onchange="S.superDate=this.value">
    <div class="chips"><button class="chip ${S.superCat === 'Todas' ? 'on' : ''}" onclick="S.superCat='Todas';render()">Todas</button>${cats.map(c => `<button class="chip ${S.superCat === c.id ? 'on' : ''}" onclick="S.superCat='${c.id}';render()">${esc(c.name)}</button>`).join('')}</div>
    ${body}
    ${sticky(`<div class="total" style="margin:0 0 8px"><small>${sel.length} artículo(s) seleccionado(s)</small><b id="tot">${CLP(tot)}</b></div><button class="btn" onclick="grabarSuper()" ${sel.length ? '' : 'disabled'}>Grabar compra</button>`)}
    <p class="note">El precio lista solo cambia cuando tú lo editas. Puedes grabar el mismo artículo varias veces en el día.</p>`;
}
function setLista(id, v) { const a = D.arts.find(x => x.id === id); a.lista = Math.min(MAXAMT, Math.max(0, Math.round(+v || 0))); save(); render(); }
const qtyArt = a => { const q = +String(S.qty[a.id] || '').replace(',', '.'); const r = Math.round(q * 10) / 10; return r > 0 && r <= 99999 ? r : 1; }; // máximo 1 decimal (ej: 1,4 kg)
const totalArt = a => { const p = Math.round(+S.paid[a.id]); return p > 0 ? Math.min(p, MAXAMT) : Math.round(a.lista * qtyArt(a)); };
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
    if (t > 0) { D.recs.push({id: uid(), d, itemId: SUPER, amt: t, qty: q, unit: unitArt(a), note: a.name + (q !== 1 ? ' × ' + String(q).replace('.', ',') : ''), artId: a.id}); recalcUlt(a.id); n++; }
  });
  S.chk = {}; S.paid = {}; S.qty = {}; save(); render(); toast(n ? 'Compra grabada' : 'Nada que grabar: los valores son 0');
}

/* ---------- estadísticas ---------- */
const COL = ['#3B82C4', '#F29E4C', '#2E9E6B', '#8E6BBF', '#E5604F', '#5B3A29', '#17A2B8', '#C9A227'];
function rango() {
  const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return iso(x); };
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
    ${S.per === 'rango' ? `<div class="pair"><div><label for="d1">Desde</label><input id="d1" type="date" value="${esc(a)}" onchange="S.r1=this.value;render()"></div><div><label for="d2">Hasta</label><input id="d2" type="date" value="${esc(b)}" onchange="S.r2=this.value;render()"></div></div>` : `<p class="note">${S.per === 'dia' ? 'Hoy ' + fdy(a) : S.per === 'sem' ? 'Últimos 7 días, hasta hoy' : S.per === 'mes' ? ymLong(curYM()) : 'Año ' + a.slice(0, 4)}</p>`}
    <div class="grid2"><div><h2>Gasto por categoría y subcategoría</h2><div class="total">${pie(data)}</div></div>
    ${sdata.length ? `<div><h2>Súper: necesarios y otros</h2><div class="total">${pie(sdata)}</div></div>` : ''}</div>
    <div class="grid2"><div><h2>Total por mes</h2><div class="total">${bl(tots, '#1F4E5F')}</div></div>
    <div><h2>Un ítem en el tiempo</h2><label for="si">Ítem</label><select id="si" onchange="S.statItem=this.value;render()">${opts(itemsSorted(), S.statItem, i => i.id, i => i.name)}</select>
    <div class="total">${bl(iv, '#2E9E6B')}</div></div></div>`;
}

/* ---------- configurar (crear, editar, eliminar) ---------- */
const cfgIs = (t, id) => S.cfg && S.cfg.t === t && S.cfg.id === id;
function actions(t, id, sys) {
  const ed = `<button class="ic" aria-label="Editar" onclick="S.cfg={t:'${t}',id:'${id}'};S.cfgDel=null;render()">✏️</button>`;
  if (sys) return ed + '<small title="No se puede eliminar">🔒</small>';
  return ed + `<button class="ic" aria-label="Eliminar" onclick="S.cfgDel='${t}:${id}';S.cfg=null;render()">🗑</button>`;
}
const delBar = (t, id, fn) => S.cfgDel === t + ':' + id ? `<div class="edit" style="width:100%"><span style="flex:1;align-self:center">¿Eliminar?</span><button class="btn sm bad" onclick="${fn}('${id}')">Eliminar</button><button class="btn sm alt" onclick="S.cfgDel=null;render()">No</button></div>` : '';
const catSel = (id, cur) => `<select id="${id}"><option ${cur === 'Fijo' ? 'selected' : ''}>Fijo</option><option ${cur === 'Variable' ? 'selected' : ''}>Variable</option></select>`;
const editBtns = fn => `<div class="edit"><button class="btn sm" onclick="${fn}">Guardar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div>`;
function vPinCfg() {
  if (!HAS_CRYPTO) return '<p class="note">El PIN no está disponible en este navegador.</p>';
  const inp = (id, l) => `<label for="${id}">${l}</label><input id="${id}" type="password" inputmode="numeric" maxlength="8" autocomplete="off">`;
  const nota = '<p class="note">Opcional. El PIN se pide al abrir la app y tras 1 minuto fuera de ella. Oculta tus datos a quien tome el celular, pero no los cifra. Si lo olvidas, revisa la ayuda (i) de la pantalla del PIN.</p>';
  if (cfgIs('pin', 'set')) return `<div class="form">${PIN ? inp('p0', 'PIN actual') : ''}${inp('p1', 'PIN nuevo (4 a 8 números)')}${inp('p2', 'Repetir PIN nuevo')}${editBtns('guardarPin()')}</div>` + nota;
  if (cfgIs('pin', 'del')) return `<div class="form">${inp('p0', 'PIN actual')}<div class="edit"><button class="btn sm bad" onclick="quitarPin()">Quitar PIN</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>`;
  return PIN ? `<div class="row st"><div class="g"><b>🔐 PIN activado</b></div></div><div class="edit"><button class="btn sm alt" onclick="S.cfg={t:'pin',id:'set'};render()">Cambiar PIN</button><button class="btn sm bad" onclick="S.cfg={t:'pin',id:'del'};render()">Quitar PIN</button></div>` + nota
    : `<button class="btn alt" onclick="S.cfg={t:'pin',id:'set'};S.cfgDel=null;render()">+ Activar PIN (opcional)</button>` + nota;
}
function vConf() {
  const subRows = subsSorted().map(s => cfgIs('sub', s.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(s.name)}">${s.sys ? '<p class="note">Categoría: Variable (fija, porque se calcula con el súper).</p>' : '<label for="cc">Categoría</label>' + catSel('cc', s.cat)}${editBtns(`saveSub('${s.id}')`)}</div>` :
    `<div class="row st"><div class="g"><b>${esc(s.name)}</b> ${tagCat(s.cat)}</div>${actions('sub', s.id, s.sys)}${delBar('sub', s.id, 'delSub')}</div>`).join('');
  const itRows = itemsSorted().map(i => cfgIs('item', i.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(i.name)}">${i.sys ? '<p class="note">Subcategoría: Alimentación (fija).</p>' : `<label for="cs">Subcategoría</label><select id="cs">${opts(subsSorted(s => !s.sys), i.sub, s => s.id, s => s.name)}</select>`}${editBtns(`saveItem('${i.id}')`)}</div>` :
    `<div class="row st"><div class="g"><b>${esc(i.name)}</b><small>${esc(subLabel(i.id))}</small></div>${actions('item', i.id, i.sys)}${delBar('item', i.id, 'delItem')}</div>`).join('');
  const acRows = sorted(D.artCats, c => c.name).map(c => cfgIs('ac', c.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(c.name)}">${editBtns(`saveAc('${c.id}')`)}</div>` :
    `<div class="row st"><div class="g"><span class="tag ${artTag(c.name)}">${esc(c.name)}</span></div>${actions('ac', c.id)}${delBar('ac', c.id, 'delAc')}</div>`).join('');
  const arRows = sorted(D.arts, a => a.name).map(a => { const c = artCatOf(a.cat); return cfgIs('art', a.id) ?
    `<div class="form"><label for="cn">Nombre</label><input id="cn" value="${esc(a.name)}"><label for="cc">Categoría</label><select id="cc">${opts(sorted(D.artCats, x => x.name), a.cat, x => x.id, x => x.name)}</select><label for="cl">Valor lista (CLP)</label><input id="cl" type="number" inputmode="numeric" min="0" value="${a.lista}">${editBtns(`saveArt('${a.id}')`)}</div>` :
    `<div class="row st"><div class="g"><b>${esc(a.name)}</b><small>Lista ${CLP(a.lista)}</small></div><span class="tag ${artTag(c ? c.name : '')}">${esc(c ? c.name : 'Sin categoría')}</span>${actions('art', a.id)}${delBar('art', a.id, 'delArt')}</div>`; }).join('');
  const add = (t, label) => cfgIs(t, 'new') ? '' : `<button class="btn alt" onclick="S.cfg={t:'${t}',id:'new'};S.cfgDel=null;render()">+ ${label}</button>`;
  const form = (t, html, fn) => cfgIs(t, 'new') ? `<div class="form">${html}<div class="edit"><button class="btn sm" onclick="${fn}">Agregar</button><button class="btn sm alt" onclick="S.cfg=null;render()">Cancelar</button></div></div>` : '';
  const subsEd = subsSorted(s => !s.sys), acs = sorted(D.artCats, x => x.name);
  return head('Configurar', 1) +
    `<h2>Subcategorías</h2>${subRows}${form('sub', '<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Mascotas"><label for="cc">Categoría</label>' + catSel('cc', 'Variable'), 'addSub()')}${add('sub', 'Agregar subcategoría')}
    <h2>Ítems de gasto</h2>${itRows}${form('item', `<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Veterinario"><label for="cs">Subcategoría</label><select id="cs">${opts(subsEd, '', s => s.id, s => s.name)}</select>`, 'addItem()')}${subsEd.length ? add('item', 'Agregar ítem') : '<p class="note">Crea primero una subcategoría para poder agregar ítems.</p>'}
    <h2>Categorías de artículos</h2>${acRows}${form('ac', '<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Aseo">', 'addAc()')}${add('ac', 'Agregar categoría')}
    <h2>Artículos del súper</h2>${arRows || '<div class="empty">Aún no hay artículos.</div>'}${form('art', `<label for="cn">Nombre</label><input id="cn" placeholder="Ej: Leche entera 1L"><label for="cc">Categoría</label><select id="cc">${opts(acs, '', x => x.id, x => x.name)}</select><label for="cl">Valor lista (CLP)</label><input id="cl" type="number" inputmode="numeric" min="0" placeholder="0">`, 'addArt()')}${acs.length ? add('art', 'Agregar artículo') : '<p class="note">Crea primero una categoría de artículos.</p>'}
    <h2>Seguridad</h2>${vPinCfg()}`;
}
const nm = () => $('#cn').value.trim().slice(0, 80);
const lista = () => Math.min(MAXAMT, Math.max(0, Math.round(+$('#cl').value || 0)));
function ok(msg, undo) { S.cfg = S.cfgDel = null; save(); render(); toast(msg, undo); }
function addSub() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.subs, n)) return toast('Esa subcategoría ya existe'); D.subs.push({id: uid(), name: n, cat: $('#cc').value === 'Fijo' ? 'Fijo' : 'Variable'}); ok('Subcategoría creada'); }
function saveSub(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.subs, n, id)) return toast('Ese nombre ya existe'); const s = subOf(id); s.name = n; if (!s.sys) s.cat = $('#cc').value === 'Fijo' ? 'Fijo' : 'Variable'; ok('Subcategoría actualizada'); }
function delSub(id) { if (D.items.some(i => i.sub === id)) { S.cfgDel = null; render(); return toast('Tiene ítems asociados. Muévelos o elimínalos primero'); } snap(); D.subs = D.subs.filter(s => s.id !== id); ok('Subcategoría eliminada', true); }
function addItem() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.items, n)) return toast('Ese ítem ya existe'); D.items.push({id: uid(), name: n, sub: $('#cs').value}); ok('Ítem creado'); }
function saveItem(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.items, n, id)) return toast('Ese nombre ya existe'); const i = itemOf(id); i.name = n; if (!i.sys) i.sub = $('#cs').value; ok('Ítem actualizado'); }
function delItem(id) { if (D.recs.some(r => r.itemId === id)) { S.cfgDel = null; render(); return toast('Tiene registros. Elimina o reasigna esos registros primero'); } snap(); D.items = D.items.filter(i => i.id !== id); ok('Ítem eliminado', true); }
function addAc() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.artCats, n)) return toast('Esa categoría ya existe'); D.artCats.push({id: uid(), name: n}); ok('Categoría creada'); }
function saveAc(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.artCats, n, id)) return toast('Ese nombre ya existe'); artCatOf(id).name = n; ok('Categoría actualizada'); }
function delAc(id) { if (D.arts.some(a => a.cat === id)) { S.cfgDel = null; render(); return toast('Hay artículos en esta categoría. Cámbialos primero'); } snap(); D.artCats = D.artCats.filter(c => c.id !== id); ok('Categoría eliminada', true); }
function addArt() { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.arts, n)) return toast('Ese artículo ya existe'); D.arts.push({id: uid(), name: n, cat: $('#cc').value, lista: lista(), ult: 0}); ok('Artículo creado'); }
function saveArt(id) { const n = nm(); if (!n) return toast('Escribe un nombre'); if (dupName(D.arts, n, id)) return toast('Ese nombre ya existe'); const a = D.arts.find(x => x.id === id); a.name = n; a.cat = $('#cc').value; a.lista = lista(); ok('Artículo actualizado'); }
function delArt(id) { snap(); D.arts = D.arts.filter(a => a.id !== id); delete S.chk[id]; ok('Artículo eliminado (sus compras pasadas se conservan)', true); }
async function guardarPin() {
  const v = id => ($('#' + id) || {}).value || '';
  if (PIN && !(await checkPin(v('p0')))) return toast('El PIN actual no es correcto');
  if (!pinOk(v('p1'))) return toast('El PIN debe tener de 4 a 8 números');
  if (v('p1') !== v('p2')) return toast('Los PIN nuevos no coinciden');
  try { await setPin(v('p1')); } catch (e) { return toast('No se pudo guardar el PIN'); }
  S.cfg = null; render(); toast('PIN guardado');
}
async function quitarPin() {
  if (!(await checkPin(($('#p0') || {}).value || ''))) return toast('El PIN actual no es correcto');
  localStorage.removeItem(PINK); PIN = null; S.cfg = null; render(); toast('PIN quitado');
}

/* ---------- bloqueo con PIN ---------- */
function vLock() {
  const wait = Math.ceil((S.pinWait - Date.now()) / 1000);
  if (wait > 0) setTimeout(() => { if (S.locked) render(); }, 1000);
  const k = v => `<button class="key" onclick="tecla('${v}')">${v}</button>`;
  return `<div class="pinpage"><button class="info corner" aria-label="Ayuda" onclick="S.info=1;render()">i</button><h1>🔐 Mis Gastos</h1><p>Ingresa tu PIN</p>
    <div class="dots" aria-live="polite">${S.pinIn ? '●'.repeat(S.pinIn.length) : '&nbsp;'}</div>
    ${wait > 0 ? `<p class="warn">Demasiados intentos. Espera ${wait} s.</p>` : S.pinBusy ? '<p class="note">Revisando…</p>' : ''}
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k).join('')}<button class="key" aria-label="Borrar" onclick="tecla('b')">⌫</button>${k(0)}<button class="key ok" aria-label="Entrar" onclick="tecla('ok')">✓</button></div>
    <button class="link" onclick="S.info=1;render()">Olvidé mi PIN</button></div>`;
}
async function tecla(v) {
  if (S.pinBusy || Date.now() < S.pinWait) return;
  if (v === 'b') S.pinIn = S.pinIn.slice(0, -1);
  else if (v === 'ok') {
    if (S.pinIn.length < 4) return toast('El PIN tiene de 4 a 8 números');
    S.pinBusy = true; render();
    let good = false; try { good = await checkPin(S.pinIn); } catch (e) {}
    S.pinBusy = false; S.pinIn = '';
    if (good) { S.locked = false; S.pinFails = 0; }
    else { S.pinFails++; toast('PIN incorrecto'); if (S.pinFails >= 5) S.pinWait = Date.now() + 30000 * (S.pinFails - 4); }
  } else if (S.pinIn.length < 8) S.pinIn += v;
  render();
}
document.addEventListener('keydown', e => {
  if (!S.locked || S.info) return;
  if (/^\d$/.test(e.key)) tecla(e.key); else if (e.key === 'Backspace') tecla('b'); else if (e.key === 'Enter') tecla('ok');
});
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (PIN && hiddenAt && Date.now() - hiddenAt > 60000) { S.locked = true; S.pinIn = ''; S.info = 0; render(); }
  if (swReg) swReg.update().catch(() => {});
});

/* ---------- respaldo ---------- */
const backupObj = () => ({app: 'misgastos', version: 1, exportedAt: new Date().toISOString(), data: D});
function bajar(text, name) {
  const url = URL.createObjectURL(new Blob([text], {type: 'application/json'})), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function armarRespaldo() {
  const o = backupObj();
  if (!S.encOn) return o;
  const p1 = ($('#bp1') || {}).value || '', p2 = ($('#bp2') || {}).value || '';
  if (p1.length < 6) throw 'La contraseña debe tener al menos 6 caracteres';
  if (p1 !== p2) throw 'Las contraseñas no coinciden';
  return cifrar(o, p1);
}
const nombreResp = ext => 'misgastos-' + today() + (S.encOn ? '-protegido' : '') + ext;
if (window.CL_MANT) { window.CL_MANT.backup = () => descargar(); window.CL_MANT.puedeBackup = () => !S.locked; }
async function descargar() {
  let o; try { o = await armarRespaldo(); } catch (e) { return toast(typeof e === 'string' ? e : 'No se pudo crear el respaldo'); }
  const r = await CLGuardar.guardar(new Blob([JSON.stringify(o, null, 1)], {type: 'application/json'}), nombreResp('.json'), {titulo: 'Respaldo Mis Gastos'});
  if (r === 'cancelado') return toast(CLGuardar.mensaje(r));
  if (r === 'descarga') { S.askBk = true; render(); return; } // una descarga puede fallar sin aviso: se confirma a mano
  marcarRespaldo(CLGuardar.mensaje(r)); // carpeta o menú Compartir: el sistema confirmó la entrega
}
const puedeCompartir = () => { try { return !!(navigator.canShare && navigator.canShare({files: [new File(['x'], 'a.txt', {type: 'text/plain'})]})); } catch (e) { return false; } };
async function compartir() {
  let o; try { o = await armarRespaldo(); } catch (e) { return toast(typeof e === 'string' ? e : 'No se pudo crear el respaldo'); }
  // Android solo permite compartir ciertos tipos de archivo: se envía como .txt (se restaura igual).
  const f = new File([JSON.stringify(o, null, 1)], nombreResp('.txt'), {type: 'text/plain'});
  try { await navigator.share({files: [f], title: 'Respaldo Mis Gastos'}); marcarRespaldo(); }
  catch (e) { if (!e || e.name !== 'AbortError') toast('No se pudo compartir. Usa Descargar'); }
}
function marcarRespaldo(m) { D.lastBackup = today(); S.askBk = false; save(); render(); toast(typeof m === 'string' ? m : 'Respaldo registrado'); }
function usarRespaldo(j) {
  const raw = j && typeof j === 'object' && j.data && typeof j.data === 'object' ? j.data : j;
  const r = sanit(raw); if (!r) return toast('El archivo no es un respaldo válido');
  S.pend = {d: r.d, bad: r.bad, at: j && typeof j.exportedAt === 'string' ? j.exportedAt : ''}; render();
}
function leerImp(inp) {
  const f = inp.files[0]; if (!f) return;
  if (f.size > 20e6) return toast('El archivo es demasiado grande');
  const rd = new FileReader();
  rd.onload = () => {
    let j; try { j = JSON.parse(rd.result); } catch (e) { return toast('El archivo no es un respaldo válido'); }
    if (j && j.enc) { if (!HAS_CRYPTO) return toast('Este navegador no puede abrir respaldos protegidos'); S.pend = {enc: j}; render(); return; }
    usarRespaldo(j);
  };
  rd.readAsText(f);
}
async function abrirProtegido() {
  const p = ($('#ip') || {}).value || '';
  try { usarRespaldo(await descifrar(S.pend.enc, p)); } catch (e) { toast('Contraseña incorrecta o archivo dañado'); }
}
function getPrev() { try { const p = JSON.parse(localStorage.getItem(PREV) || 'null'); return p && p.data ? p : null; } catch (e) { return null; } }
function guardarPrev() { // copia de los datos actuales antes de reemplazarlos
  const txt = JSON.stringify({at: new Date().toISOString(), data: D});
  try { localStorage.setItem(PREV, txt); return true; }
  catch (e) { bajar(JSON.stringify(backupObj(), null, 1), 'misgastos-antes-de-restaurar-' + today() + '.json'); return false; }
}
function confirmarImp() {
  const enMem = guardarPrev();
  D = ensureSys(S.pend.d); D.lastBackup = today(); // los datos son iguales al archivo: el respaldo está al día
  S.pend = null; S.chk = {}; S.paid = {}; S.qty = {}; save(); render();
  toast(enMem ? 'Datos restaurados. Puedes deshacerlo abajo' : 'Datos restaurados. Se descargó una copia de los anteriores');
}
function deshacerImp() {
  const p = getPrev(), r = p && sanit(p.data); if (!r) return toast('No hay copia anterior');
  const actualTxt = JSON.stringify({at: new Date().toISOString(), data: D});
  D = ensureSys(r.d); save();
  try { localStorage.setItem(PREV, actualTxt); } catch (e) {}
  render(); toast('Volviste a los datos anteriores');
}
function vResp() {
  const prev = getPrev(), pend = S.pend;
  return head('Respaldo', 1) + banner() + `<div class="total"><small>Último respaldo</small><b>${D.lastBackup ? fdy(D.lastBackup) : 'Nunca'}</b><small>El aviso naranja aparece pasados 6 días.</small></div>
    ${S.askBk ? `<div class="banner" style="display:block"><b>¿Quedó guardado el archivo?</b><br>Revisa la notificación de descarga o tu carpeta Descargas. Confirma solo si lo ves.<div class="edit"><button class="btn sm" onclick="marcarRespaldo()">Sí, quedó guardado</button><button class="btn sm alt" onclick="S.askBk=false;render()">No, reintentar</button></div></div>` : ''}
    ${HAS_CRYPTO ? `<label class="chk"><input type="checkbox" ${S.encOn ? 'checked' : ''} onchange="S.encOn=this.checked;render()"> Proteger el respaldo con contraseña (opcional)</label>` : ''}
    ${S.encOn ? `<label for="bp1">Contraseña (mínimo 6 caracteres)</label><input id="bp1" type="password" autocomplete="new-password"><label for="bp2">Repetir contraseña</label><input id="bp2" type="password" autocomplete="new-password"><p class="note" style="color:var(--inn)">Si olvidas esta contraseña, el respaldo no se podrá abrir. Nadie puede recuperarla.</p>` : ''}
    <div class="stack"><button class="btn" onclick="descargar()">Respaldar (elegir carpeta o Drive)</button></div>
    <p class="note">Guarda el archivo en tu nube o correo. Si cambias de celular o borras los datos de la app, podrás restaurarlo aquí.</p>
    <h2>Restaurar desde un respaldo</h2><label for="imp">Elige el archivo (.json o .txt)</label><input id="imp" type="file" accept=".json,.txt,application/json,text/plain" onchange="leerImp(this)">
    ${pend && pend.enc ? `<div class="banner" style="margin-top:14px;display:block"><b>Respaldo protegido</b><label for="ip">Contraseña del respaldo</label><input id="ip" type="password" autocomplete="off"><div class="edit"><button class="btn sm" onclick="abrirProtegido()">Abrir</button><button class="btn sm alt" onclick="S.pend=null;render()">Cancelar</button></div></div>` :
    pend ? `<div class="banner" style="margin-top:14px;display:block"><b>¿Reemplazar tus datos actuales?</b><br>El respaldo tiene ${pend.d.recs.length} registros${pend.at ? ' (del ' + esc(fdt(pend.at)) + ')' : ''}${pend.bad ? ', y se omitieron ' + pend.bad + ' dato(s) dañado(s)' : ''}. Tus datos actuales (${D.recs.length} registros) quedarán guardados como copia para deshacer.<div class="edit"><button class="btn sm bad" onclick="confirmarImp()">Reemplazar</button><button class="btn sm alt" onclick="S.pend=null;render()">Cancelar</button></div></div>` : ''}
    ${prev ? `<h2>Deshacer restauración</h2><p class="note">Hay una copia de los datos que tenías antes de restaurar (${(prev.data.recs || []).length} registros, guardada el ${esc(fdt(prev.at))}).</p><button class="btn alt" onclick="deshacerImp()">Volver a esos datos</button>` : ''}
    ${memOnly ? '<p class="note" style="color:var(--inn)">No se pudo guardar en el celular. Descarga un respaldo ahora.</p>' : ''}<div id="clm-host"></div>`;
}

/* ---------- arranque ---------- */
function vError() {
  return head('Mis Gastos') + `<div class="banner" style="display:block"><b>Algo falló al mostrar esta pantalla.</b><br>Tus datos siguen guardados. Vuelve al menú o descarga un respaldo por seguridad.
    <div class="edit"><button class="btn sm" onclick="go('menu')">Ir al menú</button><button class="btn sm alt" onclick="bajar(JSON.stringify(backupObj(),null,1),'misgastos-'+today()+'.json')">Descargar respaldo</button></div></div>`;
}
const VIEWS = {menu: vMenu, nuevo: vNuevo, gastos: vGastos, item: vItem, super: vSuper, regs: vRegs, stats: vStats, conf: vConf, resp: vResp};
function render() {
  let h;
  try { h = S.locked ? vLock() : (VIEWS[S.screen] || vMenu)(); } catch (e) { console.error(e); h = vError(); }
  const y = scrollY; $('#app').innerHTML = h + (S.info ? vInfo() : ''); scrollTo(0, y);
}
render();
let swReg = null;
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller; // si ya había una versión, la nueva se avisa
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !S.upd) { S.upd = true; if (S.screen === 'menu') render(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {}));
}
