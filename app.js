import {exportSlides} from './slide-export.js?v=42';
import {keys, shapeKey, soundingKey, estimateCapo, inferShapeKey, transpose, slides, lyrics, formatChart, chartMetadata, normalizeSectionHeadings, songDetailsFromUrl, leader} from './chart.js?v=42';
import * as cloud from './cloud.js?v=42';
const $ = id => document.getElementById(id);
const empty = () => ({version:1, songs:[], setlist:[]});
let doc = empty(), scope = 'local', revision = null, dirty = false, ready = false;
let selected = null, index = 0, blackout = false, presenting = false, editing = null, editShape = null, originalTuning = null, lastTuning = null;
let servicePosition = -1;
let audienceWindow = null, studioContinuous = false;
let timer, syncTimer, syncing = false, generation = 0, conflict = false;
const audienceId = crypto.randomUUID();
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('worship-audience-' + audienceId) : null;
function notify(message) {
  $('toast').textContent = message; $('toast').style.display = 'block';
  clearTimeout(timer); timer = setTimeout(() => $('toast').style.display = 'none', 4500);
}
function valid(data) {
  return data?.version === 1 && Array.isArray(data.songs) && Array.isArray(data.setlist)
    && data.songs.every(s => s && typeof s.id === 'string' && typeof s.title === 'string'
      && typeof s.chart === 'string' && keys.includes(s.key) && Number.isInteger(s.capo) && s.capo >= 0 && s.capo <= 11);
}
function cacheKey() { return 'worship-library-v1-' + scope; }
function cache() {
  try { localStorage.setItem(cacheKey(), JSON.stringify({doc, revision, dirty})); }
  catch { notify('Browser storage is full. Free browser storage before making more changes.'); throw new Error('Local storage failed'); }
}
function loadCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    if (valid(saved?.doc)) { doc = saved.doc; revision = saved.revision ?? null; dirty = !!saved.dirty; return true; }
  } catch { /* ignore damaged cache */ }
  doc = empty(); revision = null; dirty = false; return false;
}
function status(message) { $('status').textContent = message; }
function changed() {
  dirty = scope !== 'local'; generation++; cache(); render();
  if (dirty && !conflict) { status('Saved locally · syncing'); clearTimeout(syncTimer); syncTimer = setTimeout(sync, 600); }
}
async function sync() {
  if (scope === 'local' || !dirty || syncing || conflict || !ready) return;
  syncing = true;
  const stamp = generation, snapshot = structuredClone(doc), oldScope = scope;
  try {
    const nextRevision = await cloud.writeCloud(snapshot, revision);
    if (scope !== oldScope) return;
    revision = nextRevision; dirty = generation !== stamp; cache();
    status(dirty ? 'Saved locally · syncing' : 'Cloud saved');
  } catch (e) {
    if (scope !== oldScope) return;
    // A failed write may have reached the server. Never overwrite blindly.
    conflict = true; status('Sync paused'); notify('Sync paused. Open Account to review or retry. ' + e.message);
  } finally {
    syncing = false;
    if (dirty && !conflict && scope !== 'local') { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 600); }
  }
}
async function openScope(user) {
  document.querySelector('.shell').inert = true;
  scope = user ? user.id : 'local'; conflict = false; ready = false; selected = null; index = 0; blackout = false;
  const hadCache = loadCache(); render();
  if (!user) { ready = true; status('Local workspace'); document.querySelector('.shell').inert = false; return; }
  status('Connecting…');
  try {
    const remote = await cloud.readCloud();
    if (remote && !valid(remote.document)) throw new Error('Unsupported cloud library format');
    if (dirty) {
      if ((remote?.revision ?? null) !== revision) { conflict = true; status('Sync conflict'); }
      else status('Pending sync');
    } else if (remote) {
      doc = remote.document; revision = remote.revision; dirty = false; cache(); status('Cloud saved');
    } else if (hadCache && doc.songs.length) {
      dirty = true; cache(); status('Pending sync');
    } else { revision = null; status('Cloud ready'); }
    ready = true; render(); if (dirty && !conflict) sync();
  } catch (e) {
    ready = true; conflict = true; status('Offline / sync paused'); notify(e.message);
  } finally { document.querySelector('.shell').inert = false; }
}
function song() { return doc.songs.find(s => s.id === selected); }
function currentSlides() { return song() ? slides(song().chart) : []; }
function pick(id, i=0, position=-1) { selected = id; index = i; servicePosition = position; blackout = false; render(); }
function el(tag, cls, text) {
  const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n;
}
function button(label, title, fn, cls='icon') {
  const b = el('button', cls, label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b;
}
function songKeyLabel(s) {
  return s.key + ' (' + shapeKey(s.key, s.capo) + ') · Capo ' + s.capo;
}
let alphabetical = false;
try { alphabetical = localStorage.getItem('worship-library-alphabetical') === '1'; } catch { /* storage unavailable */ }
const titleOrder = new Intl.Collator(undefined, {sensitivity:'base', numeric:true});
function updateLibrarySort() {
  $('sortLibrary').setAttribute('aria-pressed', String(alphabetical));
  $('sortLibrary').title = alphabetical ? 'Restore library order' : 'Arrange songs alphabetically';
  $('sortLibrary').setAttribute('aria-label', $('sortLibrary').title);
}
$('sortLibrary').onclick = () => {
  alphabetical = !alphabetical;
  try { localStorage.setItem('worship-library-alphabetical', alphabetical ? '1' : '0'); } catch { /* storage unavailable */ }
  updateLibrarySort(); renderLists();
};
updateLibrarySort();
function renderLists() {
  const list = $('songs'); list.replaceChildren();
  const query = $('search').value.toLowerCase();
  const filtered = doc.songs.filter(s => s.title.toLowerCase().includes(query));
  if (alphabetical) filtered.sort((a,b) => titleOrder.compare(a.title,b.title));
  if (!filtered.length) list.append(el('p','muted', query ? 'No matching songs.' : 'Add your first song to begin.'));
  for (const s of filtered) {
    const row = el('div','row' + (s.id === selected ? ' active' : ''));
    const choose = button('', 'Select ' + s.title, () => pick(s.id), 'choose');
    choose.append(el('strong','',s.title));
    if (s.artist) choose.append(el('small','',s.artist));
    choose.append(el('small','',songKeyLabel(s)));
    row.append(choose, button('＋','Add to setlist', () => { doc.setlist.push(s.id); changed(); notify('Added to setlist'); }),
      button('✎','Edit song', () => openEditor(s)), button('×','Delete song', () => {
        if (!confirm('Delete ' + s.title + ' and its setlist entries?')) return;
        doc.songs = doc.songs.filter(x => x.id !== s.id); doc.setlist = doc.setlist.filter(id => id !== s.id);
        if (selected === s.id) selected = null; changed();
      }));
    list.append(row);
  }
  const set = $('setlist'); set.replaceChildren();
  if (!doc.setlist.length) set.append(el('p','muted','Use ＋ beside a song to add it.'));
  doc.setlist.forEach((id, i) => {
    const s = doc.songs.find(x => x.id === id); if (!s) return;
    const row = el('div','row'); row.draggable = true;
    row.ondragstart = e => e.dataTransfer.setData('text/plain', String(i));
    row.ondragover = e => e.preventDefault();
    row.ondrop = e => {
      e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain'));
      if (!Number.isInteger(from) || from < 0 || from >= doc.setlist.length) return;
      doc.setlist.splice(i, 0, doc.setlist.splice(from, 1)[0]); changed();
    };
    const choose = button('', 'Select setlist item', () => pick(id, 0, i), 'choose');
    choose.append(el('strong','', (i+1) + '. ' + s.title), el('small','',songKeyLabel(s)));
    const moveItem = (from, to) => {
      if (to < 0 || to >= doc.setlist.length) return;
      [doc.setlist[from], doc.setlist[to]] = [doc.setlist[to], doc.setlist[from]];
      if (servicePosition === from) servicePosition = to;
      else if (servicePosition === to) servicePosition = from;
      changed();
    };
    const up = button('↑','Move up', () => moveItem(i, i-1));
    const down = button('↓','Move down', () => moveItem(i, i+1));
    up.disabled = i === 0;
    down.disabled = i === doc.setlist.length-1;
    row.append(choose, up, down, button('×','Remove from setlist', () => {doc.setlist.splice(i,1); changed();}));
    set.append(row);
  });
}
const defaultLayout = {size:100, alignment:'center', spacing:1.3};
function songLayout(s = song()) {
  const v = s?.slideLayout || {};
  return {
    size: Number.isFinite(Number(v.size)) ? Math.max(60, Math.min(160, Number(v.size))) : defaultLayout.size,
    alignment: ['left','center','right'].includes(v.alignment) ? v.alignment : defaultLayout.alignment,
    spacing: Number.isFinite(Number(v.spacing)) ? Math.max(1, Math.min(2, Number(v.spacing))) : defaultLayout.spacing
  };
}
function audiencePayload() {
  const s = song(), part = currentSlides()[index] || '';
  return {text:blackout ? '' : ($('audChords').checked ? leader(part) : lyrics(part)),
    color:s?.backgroundColor || '#101a2d', image:s?.backgroundImage || '', blackout, layout:songLayout(s)};
}
function broadcast() { channel?.postMessage({type:'slide', payload:audiencePayload()}); }
channel?.addEventListener('message', e => { if (e.data?.type === 'request') broadcast(); });
function fitStage() {
  const stage = $('stage'), text = $('stageText');
  if (!stage.clientHeight) return;
  let size = Math.min(58, Math.max(14, stage.clientWidth * .045)) * songLayout().size / 100;
  text.style.fontSize = size + 'px';
  while (size > 10 && (text.scrollHeight > stage.clientHeight * .86 || text.scrollWidth > text.clientWidth + 1)) {
    size -= 1; text.style.fontSize = size + 'px';
  }
}
function paintStage() {
  const p = audiencePayload();
  $('stageText').style.textAlign = p.layout.alignment;
  $('stageText').style.lineHeight = String(p.layout.spacing);
  $('stage').style.backgroundColor = p.blackout ? '#000' : p.color;
  $('stage').style.backgroundImage = !p.blackout && p.image ? 'url("' + p.image + '")' : 'none';
  $('stageText').textContent = song() ? p.text : 'Select a song to begin';
  fitStage(); broadcast();
}
function render() {
  updateAccountNotice();
  renderLists();
  const s = song(), parts = currentSlides(); index = Math.max(0, Math.min(index, parts.length-1));
  $('title').textContent = presenting ? 'Presenting' : (s?.title || 'Studio');
  $('editCurrent').hidden = !s || presenting;
  $('counter').textContent = parts.length ? 'Slide ' + (index+1) + ' of ' + parts.length : 'No slide selected';
  $('prev').disabled = !parts.length || (index === 0 && !(presenting && servicePosition > 0));
  $('next').disabled = !parts.length || (index >= parts.length-1 && !(presenting && servicePosition >= 0 && servicePosition < doc.setlist.length-1));
  const leaderArea = $('leader'), previousScroll = leaderArea.scrollTop;
  leaderArea.replaceChildren();
  if ($('continuous').checked) {
    parts.forEach((part, i) => {
      const item = button('', 'Go to slide ' + (i+1), () => {index = i; blackout = false; render();}, 'leader-slide' + (i === index ? ' current' : ''));
      item.append(el('pre','',leader(part))); leaderArea.append(item);
    });
    if (presenting) {
      leaderArea.scrollTop = previousScroll;
      const current = leaderArea.children[index];
      // Reveal the slide in both the leader's scroll area and the page.
      // The panel may be unbounded on smaller screens.
      if (current && $('showLeader').checked) {
        requestAnimationFrame(() => {
          if (presenting && current.isConnected && !$('leader').parentElement.hidden)
            current.scrollIntoView({block:'nearest', inline:'nearest', behavior:'instant'});
        });
      }
    }
  } else leaderArea.append(el('pre','',leader(parts[index] || '')));
  const nextSong = presenting && servicePosition >= 0 ? doc.songs.find(x => x.id === doc.setlist[servicePosition+1]) : null;
  $('upcoming').textContent = lyrics(parts[index+1] || (nextSong ? slides(nextSong.chart)[0] : '') || '');
  $('blackout').textContent = blackout ? 'Unblackout' : 'Blackout';
  $('background').disabled = !s;
  $('layout').disabled = !s;
  paintStage();
}
function move(delta) {
  const parts = currentSlides(); if (!parts.length) return;
  const target = index + delta;
  if (presenting && servicePosition >= 0 && (target >= parts.length || target < 0)) {
    const pos = servicePosition + (delta > 0 ? 1 : -1), next = doc.songs.find(s => s.id === doc.setlist[pos]);
    if (next) {pick(next.id, delta > 0 ? 0 : slides(next.chart).length-1, pos); return;}
  }
  index = Math.max(0, Math.min(parts.length-1, target)); blackout = false; render();
}
$('prev').onclick = () => move(-1); $('next').onclick = () => move(1);
$('blackout').onclick = () => {blackout = !blackout; render();};
$('search').oninput = renderLists;
function setSearchOpen(open) {
  const panel = $('searchPanel'), toggle = $('searchToggle');
  panel.classList.toggle('open', open);
  panel.inert = !open;
  panel.setAttribute('aria-hidden', String(!open));
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Hide song search' : 'Show song search');
  if (open) requestAnimationFrame(() => $('search').focus({preventScroll:true}));
  else {
    $('search').value = '';
    renderLists();
    toggle.focus({preventScroll:true});
  }
}
$('searchToggle').onclick = () => setSearchOpen($('searchToggle').getAttribute('aria-expanded') !== 'true');
$('search').addEventListener('keydown', e => {
  if (e.key === 'Escape') {e.preventDefault(); setSearchOpen(false);}
});
$('audChords').onchange = render; $('continuous').onchange = render;
$('sidebarToggle').onclick = () => document.querySelector('.shell').classList.toggle('collapsed');
$('clearSet').onclick = () => {if (doc.setlist.length && confirm('Clear this service setlist?')) {doc.setlist = []; changed();}};
new ResizeObserver(fitStage).observe($('stage'));
$('key').append(new Option('Select key', ''));
$('shape').append(new Option('Select shape key', ''));
for (const k of keys) {
  $('key').append(new Option(k, k));
  $('shape').append(new Option(k, k));
}
for (let i=0;i<=11;i++) $('capo').append(new Option(i ? 'Fret ' + i : 'No capo', String(i)));
function currentTuning() {
  const key = $('key').value;
  return keys.includes(key) ? {key, capo:Number($('capo').value)} : null;
}
function updateResetKey() {
  const now = currentTuning();
  $('resetKey').disabled = !originalTuning || (now?.key === originalTuning.key && now?.capo === originalTuning.capo);
  $('originalKeyInfo').textContent = originalTuning ? 'Original: ' + originalTuning.key + ' · Capo ' + originalTuning.capo : '';
}
function beforeRetune() {
  if (!originalTuning && lastTuning && $('chart').value.trim()) originalTuning = {...lastTuning};
}
function afterRetune() {
  lastTuning = currentTuning(); updateResetKey();
}
function openEditor(s=null) {
  editing = s?.id || null; $('editTitle').textContent = s ? 'Edit Song' : 'Add Song';
  $('songTitle').value = s?.title || ''; $('chart').value = s?.chart || '';
  $('songArtist').value = s?.artist || '';
  $('sourceUrl').value = s?.sourceUrl || ''; updateSourceLink();
  $('key').value = s?.key || ''; $('capo').value = String(s?.capo || 0);
  editShape = $('key').value ? shapeKey($('key').value, $('capo').value) : null;
  $('shape').value = editShape || '';
  originalTuning = s && keys.includes(s.originalKey) && Number.isInteger(s.originalCapo) && s.originalCapo >= 0 && s.originalCapo <= 11
    ? {key:s.originalKey, capo:s.originalCapo} : currentTuning();
  lastTuning = currentTuning(); updateResetKey();
  $('editor').showModal();
}
function sourceLink() {
  try {
    const url = new URL($('sourceUrl').value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
}
function updateSourceLink() {
  const url = sourceLink();
  $('openSource').hidden = !url;
  if (url) $('openSource').href = url.href;
  else $('openSource').removeAttribute('href');
}
$('sourceUrl').addEventListener('input', updateSourceLink);
$('useSource').onclick = () => {
  const url = sourceLink();
  if (!url) { notify('Enter a valid HTTPS song page URL first.'); return; }
  const details = songDetailsFromUrl(url);
  if (!details) { notify('Enter the song title and artist manually.'); return; }
  if (($('songTitle').value && $('songTitle').value !== details.title ||
      details.artist && $('songArtist').value && $('songArtist').value !== details.artist) &&
      !confirm('Replace the current song details with those from this URL?')) return;
  $('songTitle').value = details.title;
  if (details.artist) $('songArtist').value = details.artist;
  notify(details.artist ? 'Title and artist suggested. Check them before saving.' :
    'Title suggested. This URL does not identify an artist; enter it manually.');
};
function applyShape(next) {
  if (editShape && next) $('chart').value = transpose($('chart').value, editShape, next);
  editShape = next || null;
  $('shape').value = next || '';
}
function retune() {
  beforeRetune();
  applyShape($('key').value ? shapeKey($('key').value, $('capo').value) : '');
  afterRetune();
}
$('key').onchange = retune; $('capo').onchange = retune;
$('shape').onchange = () => {
  beforeRetune();
  const next = $('shape').value;
  if (next) $('key').value = soundingKey(next, $('capo').value);
  applyShape(next);
  afterRetune();
};
$('resetKey').onclick = () => {
  if (!originalTuning) return;
  $('key').value = originalTuning.key;
  $('capo').value = String(originalTuning.capo);
  applyShape(shapeKey(originalTuning.key, originalTuning.capo));
  afterRetune();
};
$('add').onclick = () => openEditor();
$('editCurrent').onclick = () => { const current = song(); if (current && !presenting) openEditor(current); };
$('chart').addEventListener('paste', e => {
  const raw = e.clipboardData?.getData('text/plain'); if (!raw) return;
  const parsed = chartMetadata(raw);
  if ($('chart').value.trim() && !parsed.page) {
    const normalized = normalizeSectionHeadings(raw);
    if (normalized !== raw) {
      e.preventDefault();
      const editor = $('chart');
      editor.setRangeText(normalized, editor.selectionStart, editor.selectionEnd, 'end');
    }
    return;
  }
  e.preventDefault();
  const editor = $('chart');
  if (editor.value.trim() && !(editor.selectionStart === 0 && editor.selectionEnd === editor.value.length) &&
      !confirm('Replace the current chart with the song extracted from this page?')) return;
  if (parsed.title && !$('songTitle').value) $('songTitle').value = parsed.title;
  if (parsed.artist && !$('songArtist').value) $('songArtist').value = parsed.artist;
  const inferred = inferShapeKey(parsed.chart);
  const estimatedCapo = parsed.capo === null && parsed.key && inferred
    ? estimateCapo(parsed.key, inferred) : null;
  if (parsed.capo !== null) $('capo').value = String(parsed.capo);
  else if (estimatedCapo !== null) $('capo').value = String(estimatedCapo);
  const sourceKey = parsed.key || (inferred ? soundingKey(inferred, $('capo').value) : null);
  if (sourceKey) $('key').value = sourceKey;
  editShape = $('key').value ? shapeKey($('key').value, $('capo').value) : null;
  $('shape').value = editShape || '';
  $('chart').value = formatChart(parsed.chart);
  originalTuning = currentTuning(); lastTuning = currentTuning(); updateResetKey();
  notify(estimatedCapo !== null && estimatedCapo > 0 ?
    'Capo estimated at fret ' + estimatedCapo + ' from ' + parsed.key + ' and ' + inferred + ' chord shapes. Please confirm.' :
    parsed.page ? 'Song extracted from page. Review the key, chords and slide breaks.' :
    inferred ? 'Starting key estimated as ' + sourceKey + '. Please confirm the key and capo.' :
    parsed.key ? 'Chart formatted using its stated key.' : 'Chart formatted. Select its original sounding key before transposing.');
});
$('editForm').onsubmit = e => {
  e.preventDefault(); const title = $('songTitle').value.trim(), chart = $('chart').value.trim();
  if (!title || !chart) {notify('Enter a title and lyrics or chords.'); return;}
  const source = sourceLink();
  if ($('sourceUrl').value.trim() && !source) {notify('Use a valid HTTPS source URL.'); return;}
  const old = doc.songs.find(s => s.id === editing);
  const s = {...old, id:editing || crypto.randomUUID(), title, artist:$('songArtist').value.trim(), chart, key:$('key').value, capo:Number($('capo').value), originalKey:originalTuning?.key || $('key').value, originalCapo:originalTuning?.capo ?? Number($('capo').value), sourceUrl:source?.href || null};
  if (old) doc.songs = doc.songs.map(x => x.id === editing ? s : x); else doc.songs.push(s);
  $('editor').close(); selected = s.id; index = 0; changed();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
const colors = ['#000000','#101a2d','#203b36','#342744','#442c2c','#e8e5db'];
function slidesForExport(scope) {
  const songs = scope === 'set' ? doc.setlist.map(id => doc.songs.find(s => s.id === id)).filter(Boolean) : [song()].filter(Boolean);
  return songs.flatMap(s => slides(s.chart).map(part => ({
    text: $('audChords').checked ? leader(part) : lyrics(part),
    color:s.backgroundColor || '#101a2d', image:s.backgroundImage || '', layout:songLayout(s)
  })));
}
document.querySelectorAll('[data-slide-export]').forEach(button => button.onclick = () => {
  $('exportScope').value = song() ? 'song' : 'set';
  $('slideExportStatus').textContent = '';
  $('slideExportDialog').showModal();
});
$('slideExportForm').onsubmit = async e => {
  e.preventDefault();
  const scope = $('exportScope').value, items = slidesForExport(scope);
  if (!items.length) { $('slideExportStatus').textContent = 'Select a song or add songs to the service setlist first.'; return; }
  $('downloadSlides').disabled = true; $('slideExportStatus').textContent = 'Preparing slides…';
  try {
    const blob = await exportSlides(items);
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    const name = scope === 'song' ? song()?.title || 'song' : 'service-setlist';
    link.href = url; link.download = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() + '.pdf';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    $('slideExportDialog').close(); notify('Audience slides downloaded.');
  } catch (error) { $('slideExportStatus').textContent = error.message || 'Could not export slides.'; }
  finally { $('downloadSlides').disabled = false; }
};
$('exportFile').onclick = () => {
  const blob = new Blob([JSON.stringify(doc, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = 'worship-slides-' + new Date().toISOString().slice(0,10) + '.json';
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('importFile').onclick = () => $('importInput').click();
$('importInput').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('Choose a backup smaller than 25 MB.');
    const incoming = JSON.parse(await file.text());
    if (!valid(incoming) || new Set(incoming.songs.map(s => s.id)).size !== incoming.songs.length ||
        !incoming.setlist.every(id => typeof id === 'string'))
      throw new Error('This is not a supported Worship Slides backup.');
    const ids = new Set(incoming.songs.map(s => s.id));
    if (incoming.setlist.some(id => !ids.has(id))) throw new Error('The backup contains missing setlist songs.');
    for (const s of incoming.songs) {
      if (typeof s.backgroundColor === 'number')
        s.backgroundColor = '#' + (s.backgroundColor & 0xffffff).toString(16).padStart(6,'0');
      if (s.backgroundColor && !/^#[0-9a-f]{6}$/i.test(s.backgroundColor)) delete s.backgroundColor;
      if (s.backgroundImage && !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s.backgroundImage))
        delete s.backgroundImage;
    }
    if (!confirm('Merge ' + incoming.songs.length + ' songs and ' + incoming.setlist.length +
        ' setlist entries into this workspace? Existing songs will be kept.')) return;
    const merged = structuredClone(doc), mapping = new Map();
    for (const song of incoming.songs) {
      const existing = merged.songs.find(s => s.id === song.id);
      if (existing && JSON.stringify(existing) === JSON.stringify(song)) {
        mapping.set(song.id, existing.id); continue;
      }
      const id = existing ? crypto.randomUUID() : song.id;
      mapping.set(song.id, id); merged.songs.push({...song, id});
    }
    merged.setlist.push(...incoming.setlist.map(id => mapping.get(id)));
    // Check browser capacity before changing the current workspace.
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({doc:merged, revision, dirty:scope !== 'local'}));
    } catch { throw new Error('Browser storage is full. Your current library was left unchanged.'); }
    doc = merged; selected = null; index = 0; servicePosition = -1;
    changed(); notify('Backup imported and merged.');
  } catch (err) { notify(err instanceof SyntaxError ? 'Choose a valid JSON backup file.' : err.message); }
};
function showLayoutValues() {
  $('sizeValue').textContent = $('lyricSize').value + '%';
  $('spacingValue').textContent = Number($('lineSpacing').value).toFixed(1);
}
$('layout').onclick = () => {
  if (!song()) return;
  const v = songLayout();
  $('lyricSize').value = v.size; $('alignment').value = v.alignment; $('lineSpacing').value = v.spacing;
  showLayoutValues(); $('layoutDialog').showModal();
};
function saveLayout() {
  if (!song()) return;
  song().slideLayout = {size:Number($('lyricSize').value), alignment:$('alignment').value, spacing:Number($('lineSpacing').value)};
  showLayoutValues(); changed();
}
for (const id of ['lyricSize','alignment','lineSpacing']) $(id).oninput = saveLayout;
$('resetLayout').onclick = () => {
  $('lyricSize').value = defaultLayout.size; $('alignment').value = defaultLayout.alignment;
  $('lineSpacing').value = defaultLayout.spacing; saveLayout();
};
for (const color of colors) {
  const b = button('', 'Use ' + color, () => setBackground(color), 'swatch');
  b.style.backgroundColor = color; $('swatches').append(b);
}
function setBackground(color) { if (!song()) return; song().backgroundColor = color; $('color').value = color; changed(); }
$('background').onclick = () => {
  if (!song()) return; $('color').value = song().backgroundColor || '#101a2d'; $('bgDialog').showModal();
};
$('color').onchange = () => setBackground($('color').value);
$('noImage').onclick = () => { if (song()) {delete song().backgroundImage; changed();} };
$('image').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; const s = song(); if (!file || !s) return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2*1024*1024) {
    notify('Choose a PNG, JPEG or WebP under 2 MB.'); return;
  }
  const reader = new FileReader();
  reader.onload = () => { s.backgroundImage = reader.result; changed(); };
  reader.onerror = () => notify('Could not read image.');
  reader.readAsDataURL(file);
};
$('present').onclick = () => {
  if (!song() && doc.setlist.length) pick(doc.setlist[0], 0, 0);
  if (!song()) {notify('Select a song or add a setlist first.'); return;}
  if (servicePosition < 0 || doc.setlist[servicePosition] !== selected) servicePosition = doc.setlist.indexOf(selected);
  presenting = true; document.body.classList.add('presenting');
  studioContinuous = $('continuous').checked;
  $('continuous').checked = true;
  $('showStage').checked = false; $('showLeader').checked = true; $('showNext').checked = true;
  $('hideAbove').checked = true;
  document.querySelector('.shell').classList.add('collapsed');
  $('presentTools').hidden = false; applyPanels(); render();
  openAudienceWindow();
};
function endPresent() {
  resetWheelNavigation();
  presenting = false; document.body.classList.remove('presenting');
  $('continuous').checked = studioContinuous;
  if (audienceWindow && !audienceWindow.closed) audienceWindow.close();
  audienceWindow = null;
  document.querySelector('.shell').classList.remove('collapsed');
  $('presentTools').hidden = true; applyPanels(); render();
}
$('endPresent').onclick = endPresent;
function applyPanels() {
  $('hideAboveLabel').hidden = !presenting;
  const hideAbove = presenting && $('hideAbove').checked;
  document.querySelector('.top').hidden = hideAbove;
  $('aboveControls').hidden = hideAbove;
  document.body.classList.toggle('operator-only', presenting && !$('showStage').checked);
  $('stage').hidden = presenting && !$('showStage').checked;
  document.querySelector('.stage-heading').hidden = presenting && !$('showStage').checked;
  $('leader').parentElement.hidden = presenting && !$('showLeader').checked;
  $('upcoming').parentElement.hidden = presenting && !$('showNext').checked;
}
$('hideAbove').onchange = () => { applyPanels(); if (!$('aboveControls').hidden) fitStage(); };
for (const id of ['showStage','showLeader','showNext']) $(id).onchange = () => {
  if (id === 'showStage' && $('showStage').checked) $('hideAbove').checked = false;
  applyPanels();
  if (presenting && id === 'showLeader' && $('showLeader').checked) render();
};
function openAudienceWindow() {
  audienceWindow = window.open('./audience.html#' + audienceId, 'worship-audience-' + audienceId, 'popup,width=1100,height=700');
  if (!audienceWindow) notify('Your browser blocked the Audience Window. Allow pop-ups, then select Show Audience Window.');
  else { audienceWindow.focus(); broadcast(); }
}
$('openAudience').onclick = openAudienceWindow;
window.addEventListener('pagehide', () => {
  if (audienceWindow && !audienceWindow.closed) audienceWindow.close();
});
// Advance once per wheel or trackpad gesture, ignoring momentum until it settles.
let wheelDistance = 0, wheelTriggered = false, wheelIdle;
function resetWheelNavigation() {
  clearTimeout(wheelIdle); wheelDistance = 0; wheelTriggered = false;
}
window.addEventListener('wheel', e => {
  if (!presenting || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') ||
      Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY ||
      e.target.closest?.('input, select, textarea')) return;
  e.preventDefault();
  clearTimeout(wheelIdle);
  wheelIdle = setTimeout(resetWheelNavigation, 220);
  if (wheelTriggered) return;
  const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  if (wheelDistance && Math.sign(delta) !== Math.sign(wheelDistance)) wheelDistance = 0;
  wheelDistance += delta;
  if (Math.abs(wheelDistance) >= 40) {
    move(wheelDistance > 0 ? 1 : -1);
    wheelTriggered = true;
  }
}, {passive:false});
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (e.key === ' ' && document.activeElement?.tagName === 'BUTTON') return;
  if (e.key === 'Escape' && presenting) {endPresent(); return;}
  if (['ArrowRight','ArrowDown',' '].includes(e.key)) {e.preventDefault(); move(1);}
  if (['ArrowLeft','ArrowUp'].includes(e.key)) {e.preventDefault(); move(-1);}
});
let authMode = 'signin', authBusy = false;
function setAuthMode(mode) {
  authMode = mode;
  const reset = mode === 'reset', recovery = mode === 'recovery', signup = mode === 'signup';
  $('authTitle').textContent = recovery ? 'Set your password' : reset ? 'Reset password' :
    signup ? 'Create account' : 'Welcome back';
  $('emailLabel').hidden = recovery;
  $('email').disabled = recovery;
  $('passwordFields').hidden = reset;
  $('password').disabled = reset;
  $('password').required = !reset;
  $('password').autocomplete = signup || recovery ? 'new-password' : 'current-password';
  $('password').minLength = signup || recovery ? 8 : 1;
  $('forgotPassword').hidden = mode !== 'signin';
  $('emailSubmit').textContent = recovery ? 'Save password' : reset ? 'Send reset email' :
    signup ? 'Create account' : 'Sign in';
  $('switchText').textContent = signup ? 'Already have an account?' : 'Don’t have an account?';
  $('switchAuth').textContent = signup || reset ? 'Sign in' : 'Sign up';
  $('switchText').hidden = reset;
  $('switchAuth').hidden = recovery;
  document.querySelector('.auth-switch').hidden = recovery;
  document.querySelector('.provider-list').hidden = reset || recovery || signup;
  $('providerNote').hidden = reset || recovery || signup || !cloud.configured;
  document.querySelector('.auth-divider').hidden = reset || recovery || signup;
  $('password').type = 'password'; $('showPassword').textContent = 'Show';
  $('showPassword').setAttribute('aria-label', 'Show password');
  $('password').value = '';
  $('authMessage').textContent = '';
}
function accountInfo() {
  const user = cloud.currentUser();
  if (user && authMode !== 'recovery') $('authTitle').textContent = 'Profile';
  $('authInfo').textContent = authMode === 'recovery' ? 'Choose a new password to finish recovery.' :
    user ? 'Signed in as ' + user.email : !cloud.configured ?
    'Cloud sign-in is not configured yet. You can use the local studio now.' :
    authMode === 'signup' ? 'Create an account to sync your private library.' :
    authMode === 'reset' ? 'Enter your account email to request a reset link.' :
    'Sign in to sync your private library across devices.';
  $('signInOptions').hidden = !cloud.configured || (!!user && authMode !== 'recovery');
  document.querySelectorAll('[data-provider]').forEach(b => {
    b.disabled = !cloud.providerAvailable(b.dataset.provider);
    b.title = b.disabled ? 'This provider is not configured yet' : '';
  });
  const unavailable = ['azure','apple'].filter(p => !cloud.providerAvailable(p));
  $('providerNote').textContent = unavailable.length ? 'Some sign-in providers are not available yet.' : '';
  $('providerNote').hidden = !unavailable.length || authMode !== 'signin';
  $('signout').hidden = !user;
  if (authMode === 'recovery') $('signout').hidden = true;
  $('syncActions').hidden = !user || authMode === 'recovery';
  $('localImport').hidden = !user || authMode === 'recovery';
  $('aboutCloudRow').hidden = !!user || authMode !== 'signin';
}
function localLibrary() {
  try { return JSON.parse(localStorage.getItem('worship-library-v1-local') || 'null')?.doc; }
  catch { return null; }
}
function updateAccountNotice() {
  const user = cloud.currentUser();
  $('account').textContent = user ? 'Signed In' : 'Sign In';
  $('localCopyNotice').hidden = !user || scope === 'local' || !valid(localLibrary()) ||
    !localLibrary().songs.length || sessionStorage.getItem('dismiss-local-copy-' + user.id) === '1';
}
$('dismissLocalNotice').onclick = () => {
  const user = cloud.currentUser();
  if (user) sessionStorage.setItem('dismiss-local-copy-' + user.id, '1');
  updateAccountNotice();
};
function showSignIn() {
  setAuthMode('signin'); accountInfo(); $('auth').showModal();
}
function showCloudWelcome() { $('cloudWelcome').showModal(); }
$('account').onclick = () => {
  if (cloud.currentUser()) showSignIn();
  else showCloudWelcome();
};
$('continueFree').onclick = () => $('cloudWelcome').close();
$('aboutCloud').onclick = () => { $('auth').close(); showCloudWelcome(); };
$('emailForm').onsubmit = async e => {
  e.preventDefault();
  if (authBusy) return;
  authBusy = true; $('emailSubmit').disabled = true; $('authMessage').textContent = 'Please wait…';
  const email = $('email').value.trim(), password = $('password').value;
  try {
    if (authMode === 'reset') {
      await cloud.resetPassword(email);
      $('authMessage').textContent = 'If this email has an account, check your inbox for a reset link.';
    } else if (authMode === 'recovery') {
      await cloud.updatePassword(password); setAuthMode('signin'); accountInfo(); $('auth').close();
      notify('Password updated.');
    } else {
      const user = authMode === 'signup' ? await cloud.signUp(email, password) :
        await cloud.passwordLogin(email, password);
      if (!user) $('authMessage').textContent = 'Check your email to confirm your account, then sign in.';
      else {
        setAuthMode('signin'); await openScope(user); accountInfo(); $('auth').close();
        notify('Signed in. Check the cloud sync status.');
      }
    }
  } catch (err) {$('authMessage').textContent = err.message;}
  finally {authBusy = false; $('emailSubmit').disabled = false; $('password').value = '';}
};
$('switchAuth').onclick = () => {setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); accountInfo();};
$('forgotPassword').onclick = () => {setAuthMode('reset'); accountInfo();};
$('showPassword').onclick = () => {
  const show = $('password').type === 'password';
  $('password').type = show ? 'text' : 'password'; $('showPassword').textContent = show ? 'Hide' : 'Show';
  $('showPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
};
document.querySelectorAll('[data-provider]').forEach(b => b.onclick = () => {
  try {cloud.providerLogin(b.dataset.provider);} catch (err) {$('authMessage').textContent = err.message;}
});
$('signout').onclick = async () => {
  if (syncing) {$('authMessage').textContent = 'Wait for the current sync to finish.'; return;}
  try {await cloud.signOut();} catch { /* local session cleared */ }
  $('auth').close(); await openScope(null); notify('Signed out. Local workspace opened.');
};
$('retrySync').onclick = async () => {
  if (syncing) return;
  await openScope(cloud.currentUser()); accountInfo();
};
$('loadRemote').onclick = async () => {
  if (syncing || !confirm('Replace this local copy with the cloud version? Unsynced local changes will be lost.')) return;
  try {
    const remote = await cloud.readCloud();
    if (!remote || !valid(remote.document)) throw new Error('No valid cloud library found.');
    doc = remote.document; revision = remote.revision; dirty = false; conflict = false; selected = null; index = 0;
    cache(); status('Cloud saved'); render(); $('auth').close();
  } catch (err) {$('authMessage').textContent = err.message;}
};
$('localImport').onclick = $('copyLocalNotice').onclick = () => {
  const local = localLibrary(), user = cloud.currentUser();
  if (!user || !valid(local) || !local.songs.length) {$('authMessage').textContent = 'No local songs to copy.'; return;}
  if (!confirm('Copy local songs and setlist into this account?')) return;
  const mapping = new Map();
  for (const s of local.songs) {const id = crypto.randomUUID(); mapping.set(s.id,id); doc.songs.push({...s,id});}
  doc.setlist.push(...local.setlist.map(id => mapping.get(id)).filter(Boolean));
  sessionStorage.setItem('dismiss-local-copy-' + user.id, '1');
  changed(); if ($('auth').open) $('auth').close(); notify('Local songs copied. Check the sync status.');
};
async function start() {
  try {
    const user = await cloud.initialise(); await openScope(user);
    if (user && cloud.recovering) {setAuthMode('recovery'); accountInfo(); $('auth').showModal();}
  }
  catch (err) {
    await openScope(null); accountInfo();
    $('authMessage').textContent = 'Sign-in failed: ' + err.message + ' Request a fresh link.';
    $('auth').showModal();
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
    navigator.serviceWorker.register('./sw.js?v=42').catch(() => {});
}
window.addEventListener('online', () => {if (scope !== 'local' && !conflict) sync();});
start();
