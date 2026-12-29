const id = location.hash.slice(1);
const channel = id && 'BroadcastChannel' in window ? new BroadcastChannel('worship-audience-' + id) : null;
const screen = document.getElementById('screen'), words = document.getElementById('words');
let scale = 1;
function fit() {
  let size = Math.min(81, innerWidth * .045) * scale; words.style.fontSize = size + 'px';
  while (size > 10 && (words.scrollHeight > innerHeight * .88 || words.scrollWidth > words.clientWidth + 1)) {
    words.style.fontSize = --size + 'px';
  }
}
channel?.addEventListener('message', e => {
  if (e.data?.type !== 'slide') return;
  const p = e.data.payload;
  const layout = p.layout || {};
  scale = Math.max(.6, Math.min(1.6, (Number(layout.size) || 100) / 100));
  words.style.textAlign = ['left','center','right'].includes(layout.alignment) ? layout.alignment : 'center';
  words.style.lineHeight = String(Math.max(1, Math.min(2, Number(layout.spacing) || 1.3)));
  words.textContent = p.text || '';
  screen.style.backgroundColor = p.blackout ? '#000' : p.color;
  screen.style.backgroundImage = !p.blackout && p.image ? 'url("' + p.image + '")' : 'none';
  fit();
});
window.addEventListener('resize', fit);
channel?.postMessage({type:'request'});
