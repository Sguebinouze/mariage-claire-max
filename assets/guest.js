{
const C = window.CM_CONFIG;
const $ = id => document.getElementById(id);
const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: false } });

/* ---------- réglages et comptes à rebours ---------- */
let wedding = new Date(2027, 4, 7, 14, 30);
let deadline = new Date(2027, 3, 2, 23, 59, 59);
const fmtDay = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const parseDay = (s, h = 23, m = 59, sec = 59) => { const [y, mo, d] = String(s).split('-').map(Number); return new Date(y, mo - 1, d, h, m, sec); };

function paintDeadlineTexts() {
  $('cd-part-foot').textContent = "Envois ouverts jusqu'au " + fmtDay(deadline);
  $('deadline').textContent = "Ça prend dix minutes. Merci d'envoyer vos contenus avant le " + fmtDay(deadline) + '.';
}
function tick() {
  const now = new Date();
  let ms = deadline - now;
  const box = $('cd-part').closest('.count');
  if (ms <= 0) {
    box.classList.add('closed');
    $('cd-part').innerHTML = '<span><b>0</b><i>jour</i></span>';
    box.querySelector('.lab').textContent = 'Les envois sont clos';
    $('remind').textContent = '';
  } else {
    const d = Math.floor(ms / 864e5); ms -= d * 864e5;
    const h = Math.floor(ms / 36e5); ms -= h * 36e5;
    const m = Math.floor(ms / 6e4); ms -= m * 6e4;
    const s = Math.floor(ms / 1e3);
    const set = (u, v) => { const el = box.querySelector('[data-u="' + u + '"]'); if (el) el.textContent = String(v).padStart(u === 'd' ? 1 : 2, '0'); };
    set('d', d); set('h', h); set('m', m); set('s', s);
    $('remind').textContent = d > 1 ? 'Plus que ' + d + ' jours pour participer' : 'Dernier jour pour participer !';
  }
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const wd = new Date(wedding.getFullYear(), wedding.getMonth(), wedding.getDate());
  $('cd-wed').textContent = Math.max(0, Math.round((wd - day0) / 864e5));
}
paintDeadlineTexts(); tick(); setInterval(tick, 1000);

sb.from('settings').select('wedding_date,deadline').eq('id', 1).maybeSingle().then(({ data }) => {
  if (!data) return;
  if (data.wedding_date) wedding = parseDay(data.wedding_date, 14, 30, 0);
  if (data.deadline) deadline = parseDay(data.deadline);
  paintDeadlineTexts(); tick();
}).catch(() => {});

/* ---------- fichiers ---------- */
const MAX = (C.maxFileMb || 2048) * 1024 * 1024;
$('limit-note').textContent = 'Photos et vidéos, plusieurs à la fois. Jusqu\'à ' + (C.maxFileMb >= 1024 ? (C.maxFileMb / 1024) + ' Go' : C.maxFileMb + ' Mo') + ' par fichier.';
const EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp|mp4|mov|m4v|webm|3gp|avi|mkv)$/i;
const isVideo = f => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|3gp|avi|mkv)$/i.test(f.name);
const human = n => n > 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' Go' : n > 1e6 ? Math.round(n / 1e6) + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko';
let items = [];
let sending = false;
let pendingCid = null;

function addFiles(list) {
  if (sending) return;
  let refused = 0;
  for (const f of list) {
    if (!(/^(image|video)\//.test(f.type) || EXT.test(f.name))) { refused++; continue; }
    if (f.size > MAX) { refused++; continue; }
    if (items.some(it => it.file.name === f.name && it.file.size === f.size)) continue;
    const it = { id: Math.random().toString(36).slice(2), file: f, state: 'ready', pct: 0 };
    items.push(it);
    renderItem(it);
  }
  $('msg').className = 'msg ' + (refused ? 'err' : '');
  $('msg').textContent = refused ? refused + " fichier(s) ignoré(s) : ce ne sont pas des photos ou vidéos, ou ils sont trop lourds." : '';
  renderTotal();
}
function renderItem(it) {
  const li = document.createElement('li');
  li.className = 'file'; li.id = 'it-' + it.id;
  const th = document.createElement('div'); th.className = 'th';
  const url = URL.createObjectURL(it.file);
  if (isVideo(it.file)) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = url + '#t=0.1';
    v.onerror = () => { th.textContent = 'Vidéo'; };
    th.appendChild(v);
  } else {
    const img = document.createElement('img'); img.alt = ''; img.src = url;
    img.onerror = () => { th.textContent = 'Photo'; };
    th.appendChild(img);
  }
  const mid = document.createElement('div');
  const nm = document.createElement('p'); nm.className = 'nm'; nm.textContent = it.file.name;
  const sz = document.createElement('p'); sz.className = 'sz'; sz.textContent = (isVideo(it.file) ? 'Vidéo · ' : 'Photo · ') + human(it.file.size);
  const pg = document.createElement('div'); pg.className = 'pg'; pg.innerHTML = '<i></i>';
  mid.append(nm, sz, pg);
  const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.textContent = '×';
  x.setAttribute('aria-label', 'Retirer ' + it.file.name);
  x.addEventListener('click', () => { if (sending) return; items = items.filter(i => i !== it); li.remove(); renderTotal(); });
  li.append(th, mid, x);
  $('files').appendChild(li);
  it.el = li;
}
function setProgress(it, pct, note) {
  it.pct = pct;
  it.el.querySelector('.pg i').style.width = pct + '%';
  if (note) it.el.querySelector('.sz').textContent = note;
}
function renderTotal() {
  const n = items.length, size = items.reduce((a, it) => a + it.file.size, 0);
  $('total').textContent = n ? n + ' fichier' + (n > 1 ? 's' : '') + ' prêt' + (n > 1 ? 's' : '') + ' · ' + human(size) : '';
}

for (const id of ['in-lib', 'in-cam', 'in-photo']) $(id).addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
// éviter qu'un fichier lâché à côté n'ouvre le fichier dans l'onglet
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { if (!drop.contains(e.target)) e.preventDefault(); });

/* ---------- mémoire de l'invité ---------- */
try {
  const saved = JSON.parse(localStorage.getItem('cm_guest') || '{}');
  if (saved.name) $('f-name').value = saved.name;
  if (saved.side) $('f-side').value = saved.side;
  if (saved.rel) $('f-rel').value = saved.rel;
} catch {}

/* ---------- envoi ---------- */
const safe = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80) || 'fichier';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

function upload(it, path) {
  return new Promise((resolve, reject) => {
    const headers = { apikey: C.supabaseKey, 'x-upsert': 'false' };
    if (!/^sb_/.test(C.supabaseKey)) headers.authorization = 'Bearer ' + C.supabaseKey;
    const up = new tus.Upload(it.file, {
      endpoint: C.supabaseUrl + '/storage/v1/upload/resumable',
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000],
      headers,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: C.bucket, objectName: path, contentType: it.file.type || (isVideo(it.file) ? 'video/mp4' : 'image/jpeg'), cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024,
      onError: reject,
      onProgress: (sent, total) => setProgress(it, Math.round(sent / total * 100), 'Envoi… ' + Math.round(sent / total * 100) + ' %'),
      onSuccess: () => resolve()
    });
    up.findPreviousUploads().then(prev => { if (prev.length) up.resumeFromPreviousUpload(prev[0]); up.start(); });
  });
}

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  if (sending) return;
  const msg = $('msg');
  const say = (t, ok) => { msg.textContent = t; msg.className = 'msg ' + (ok ? 'ok' : 'err'); };
  const name = $('f-name').value.trim(), souvenir = $('f-souv').value.trim(), message = $('f-msg').value.trim();
  if (!name) { say('Dites-nous qui vous êtes, pour que les témoins sachent qui remercier.'); $('f-name').focus(); return; }
  if (!items.length && !souvenir && !message) { say('Ajoutez au moins une photo, une vidéo ou un petit mot.'); return; }
  if (!$('f-ok').checked) { say("Cochez la case d'accord juste au-dessus pour envoyer."); $('f-ok').focus(); return; }
  if (new Date() > deadline) { say('Les envois sont clos. Contactez un témoin si vous avez encore quelque chose à partager.'); return; }

  sending = true; $('send').disabled = true;
  try { localStorage.setItem('cm_guest', JSON.stringify({ name, side: $('f-side').value, rel: $('f-rel').value.trim() })); } catch {}
  const cid = pendingCid || uuid();
  say('Envoi en cours, gardez cette page ouverte…', true);
  if (!pendingCid) {
    const { error } = await sb.from('contributions').insert({ id: cid, name, side: $('f-side').value || null, relation: $('f-rel').value.trim() || null, souvenir: souvenir || null, message: message || null, consent: true, file_count: items.length });
    if (error) { sending = false; $('send').disabled = false; say("L'envoi n'a pas marché. Vérifiez votre connexion et réessayez."); return; }
    pendingCid = cid;
  }

  let ok = 0, fail = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.state === 'done') { ok++; continue; }
    const path = cid + '/' + String(i + 1).padStart(2, '0') + '-' + Date.now() + '-' + safe(it.file.name);
    try {
      await upload(it, path);
      const r = await sb.from('files').insert({ contribution_id: cid, path, name: it.file.name, mime: it.file.type || null, size: it.file.size, kind: isVideo(it.file) ? 'video' : 'photo' });
      if (r.error) throw r.error;
      it.state = 'done'; it.el.classList.add('done'); setProgress(it, 100, 'Envoyé ✓'); ok++;
    } catch (err) {
      it.state = 'error'; it.el.classList.add('err'); setProgress(it, 0, "Échec de l'envoi"); fail++;
    }
  }
  sending = false; $('send').disabled = false;
  if (fail) {
    say(ok + ' envoyé(s), ' + fail + " en échec. Vérifiez votre connexion, puis touchez « Envoyer » pour réessayer ceux qui manquent.");
    items = items.filter(it => it.state !== 'done');
    document.querySelectorAll('.file.done').forEach(el => el.remove());
    return;
  }
  pendingCid = null;
  items = []; $('files').innerHTML = ''; renderTotal();
  $('f-souv').value = ''; $('f-msg').value = ''; $('f-ok').checked = false; msg.textContent = '';
  $('thanks-txt').textContent = 'Merci ' + name.split(' ')[0] + ' ! ' + (ok ? ok + ' fichier' + (ok > 1 ? 's bien reçus' : ' bien reçu') + '. ' : 'Votre mot est bien reçu. ') + "Claire et Max ne savent pas encore ce qui les attend, et c'est grâce à vous.";
  $('form-wrap').classList.add('hide'); $('thanks').classList.remove('hide');
  $('envoyer').scrollIntoView(); $('thanks').focus({ preventScroll: true });
});
$('again').addEventListener('click', () => { $('thanks').classList.add('hide'); $('form-wrap').classList.remove('hide'); $('envoyer').scrollIntoView(); });
addEventListener('beforeunload', e => { if (sending) { e.preventDefault(); e.returnValue = ''; } });
}
