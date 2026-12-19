{
const C = window.CM_CONFIG;
const $ = id => document.getElementById(id);
const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const human = n => n > 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' Go' : n > 1e6 ? Math.round(n / 1e6) + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko';
const say = (el, t, ok) => { el.textContent = t; el.className = 'msg ' + (ok ? 'ok' : 'err'); };
const guestUrl = new URL('../', location.href).href;

let contribs = [], files = [], filter = 'all', q = '';
const urls = {};

/* ---------- connexion ---------- */
$('login').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('l-email').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) { say($('l-msg'), 'Cette adresse e-mail ne semble pas valide.'); return; }
  $('l-send').disabled = true;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href.split('#')[0].split('?')[0] } });
  $('l-send').disabled = false;
  if (error) say($('l-msg'), "Impossible d'envoyer le lien pour l'instant. Réessayez dans une minute.");
  else say($('l-msg'), 'Lien envoyé. Ouvrez votre boîte mail et touchez le lien, sur cet appareil.', true);
});
$('logout').addEventListener('click', async e => { e.preventDefault(); await sb.auth.signOut(); location.reload(); });

async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return;
  const { data: ok } = await sb.rpc('is_temoin');
  if (!ok) {
    say($('l-msg'), "Vous êtes connecté, mais cette adresse n'est pas dans la liste des témoins. Demandez à Laurent de vous ajouter.");
    $('logout').classList.remove('hide');
    return;
  }
  $('v-login').classList.add('hide'); $('v-app').classList.remove('hide'); $('logout').classList.remove('hide');
  $('guest-link').textContent = guestUrl;
  loadSettings(); load();
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN') start(); });
start();

/* ---------- données ---------- */
async function load() {
  const [a, b] = await Promise.all([
    sb.from('contributions').select('*').order('created_at', { ascending: false }),
    sb.from('files').select('*').order('created_at', { ascending: true })
  ]);
  if (a.error || b.error) { say($('a-msg'), 'Impossible de charger les envois. Rechargez la page.'); return; }
  contribs = a.data; files = b.data;
  await signAll();
  render();
}
async function signAll() {
  const paths = files.map(f => f.path).filter(p => !urls[p]);
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await sb.storage.from(C.bucket).createSignedUrls(paths.slice(i, i + 100), 3600 * 6);
    (data || []).forEach(d => { if (d.signedUrl) urls[d.path] = d.signedUrl; });
  }
}

function stats() {
  const people = new Set(contribs.map(c => c.name.trim().toLowerCase())).size;
  const ph = files.filter(f => f.kind === 'photo').length, vi = files.filter(f => f.kind === 'video').length;
  const words = contribs.filter(c => c.souvenir || c.message).length;
  const size = files.reduce((a, f) => a + Number(f.size || 0), 0);
  const fresh = contribs.filter(c => c.status === 'nouveau').length;
  const it = [['Invités ayant participé', people], ['Photos', ph], ['Vidéos', vi], ['Mots et souvenirs', words], ['Pas encore vus', fresh], ['Volume reçu', human(size)]];
  $('stats').innerHTML = it.map(([l, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
}

function render() {
  stats();
  const byC = {};
  files.forEach(f => (byC[f.contribution_id] = byC[f.contribution_id] || []).push(f));
  const shown = contribs.filter(c => {
    const fs = byC[c.id] || [];
    if (q && !c.name.toLowerCase().includes(q)) return false;
    if (filter === 'photo') return fs.some(f => f.kind === 'photo');
    if (filter === 'video') return fs.some(f => f.kind === 'video');
    if (filter === 'mots') return c.souvenir || c.message;
    if (filter === 'nouveau') return c.status === 'nouveau';
    return true;
  });
  if (!shown.length) { $('list').innerHTML = '<p class="hint" style="margin-top:16px">' + (contribs.length ? 'Aucun envoi pour ce filtre.' : "Aucun envoi pour l'instant. Partagez le lien de la page invités !") + '</p>'; return; }
  $('list').innerHTML = shown.map(c => {
    const fs = (byC[c.id] || []).filter(f => filter === 'photo' ? f.kind === 'photo' : filter === 'video' ? f.kind === 'video' : true);
    const date = new Date(c.created_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const missing = (c.file_count || 0) - (byC[c.id] || []).length;
    return `<article class="contrib" data-id="${esc(c.id)}">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div><h3>${esc(c.name)}</h3><p class="meta2">${esc([c.side && 'côté ' + c.side, c.relation, date].filter(Boolean).join(' · '))}</p></div>
        <select class="status" aria-label="Statut de l'envoi de ${esc(c.name)}">${['nouveau', 'vu', 'retenu', 'écarté'].map(s => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      </div>
      ${c.souvenir ? `<div class="quote">${esc(c.souvenir)}<small>Souvenir</small></div>` : ''}
      ${c.message ? `<div class="quote">${esc(c.message)}<small>Message</small></div>` : ''}
      ${missing > 0 ? `<p class="hint" style="margin-top:8px">${missing} fichier(s) annoncé(s) mais pas arrivé(s) (envoi interrompu).</p>` : ''}
      ${fs.length ? `<div class="gal">${fs.map(f => {
        const u = urls[f.path] || '';
        const media = f.kind === 'video' ? `<video src="${esc(u)}#t=0.1" preload="metadata" controls playsinline></video><span class="badge">Vidéo</span>` : `<img src="${esc(u)}" alt="Photo de ${esc(c.name)}" loading="lazy">`;
        return `<figure>${media}<figcaption><a href="${esc(u)}" target="_blank" rel="noopener">Ouvrir</a><a href="#" class="dl" data-path="${esc(f.path)}" data-name="${esc(f.name)}">Télécharger · ${esc(human(f.size))}</a></figcaption></figure>`;
      }).join('')}</div>` : ''}
    </article>`;
  }).join('');
}

/* ---------- actions ---------- */
document.querySelector('.filters').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('.filters button').forEach(x => x.setAttribute('aria-pressed', x === b));
  render();
});
$('q').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); render(); });
$('list').addEventListener('change', async e => {
  if (!e.target.classList.contains('status')) return;
  const id = e.target.closest('.contrib').dataset.id;
  const { error } = await sb.from('contributions').update({ status: e.target.value }).eq('id', id);
  if (error) { say($('a-msg'), "Le statut n'a pas été enregistré."); return; }
  const c = contribs.find(x => x.id === id); if (c) c.status = e.target.value;
  stats();
});
$('list').addEventListener('click', async e => {
  const a = e.target.closest('.dl'); if (!a) return;
  e.preventDefault();
  const { data } = await sb.storage.from(C.bucket).createSignedUrl(a.dataset.path, 600, { download: a.dataset.name });
  if (data?.signedUrl) location.href = data.signedUrl;
});
function download(name, blob) {
  const u = URL.createObjectURL(blob), l = document.createElement('a');
  l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
$('b-csv').addEventListener('click', () => {
  const cols = ['created_at', 'name', 'side', 'relation', 'souvenir', 'message', 'status', 'file_count'];
  const qv = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = '\ufeff' + [cols.join(';'), ...contribs.map(c => cols.map(k => qv(c[k])).join(';'))].join('\n');
  download('mots-claire-max.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
});
$('b-zip').addEventListener('click', async () => {
  const ph = files.filter(f => f.kind === 'photo');
  if (!ph.length) { say($('a-msg'), 'Aucune photo pour le moment.'); return; }
  const zip = new JSZip(), names = {};
  const owner = Object.fromEntries(contribs.map(c => [c.id, c.name]));
  for (let i = 0; i < ph.length; i++) {
    say($('a-msg'), 'Préparation du ZIP : ' + (i + 1) + ' / ' + ph.length + '…', true);
    const f = ph[i];
    try {
      const blob = await (await fetch(urls[f.path])).blob();
      let n = (owner[f.contribution_id] || 'invite').replace(/[\\/:*?"<>|]/g, '') + ' - ' + f.name;
      if (names[n]) n = n.replace(/(\.[^.]+)?$/, ' (' + (++names[n]) + ')$1'); else names[n] = 1;
      zip.file(n, blob);
    } catch {}
  }
  say($('a-msg'), 'Compression…', true);
  download('photos-claire-max.zip', await zip.generateAsync({ type: 'blob' }));
  say($('a-msg'), 'ZIP prêt. Les vidéos se téléchargent une par une, avec leur lien « Télécharger ».', true);
});

async function loadSettings() {
  const { data } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
  if (data) { $('s-wed').value = data.wedding_date || ''; $('s-dead').value = data.deadline || ''; }
}
$('s-save').addEventListener('click', async () => {
  const { error } = await sb.from('settings').upsert({ id: 1, wedding_date: $('s-wed').value || null, deadline: $('s-dead').value || null });
  say($('s-msg'), error ? "Impossible d'enregistrer." : 'Enregistré.', !error);
});
}
