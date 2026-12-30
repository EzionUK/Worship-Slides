// Local, dependency-free audience slide exports.
const enc = new TextEncoder();
const bytes = s => enc.encode(s);
function join(parts) {
  const out = new Uint8Array(parts.reduce((n,p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}
// Each PDF page embeds a JPEG at the same 16:9 aspect ratio.
export function makePdf(images, width=1920, height=1080) {
  const objects = [], put = value => objects.push(typeof value === 'string' ? bytes(value) : value);
  put('<< /Type /Catalog /Pages 2 0 R >>');
  put('<< /Type /Pages /Count ' + images.length + ' /Kids [' + images.map((_,i) => (3+i*3) + ' 0 R').join(' ') + '] >>');
  images.forEach((image,i) => {
    const id = 3+i*3, stream = bytes('q 960 0 0 540 0 0 cm /Im0 Do Q');
    put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] /Resources << /XObject << /Im0 ' + (id+1) + ' 0 R >> >> /Contents ' + (id+2) + ' 0 R >>');
    put(join([bytes('<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.length + ' >>\nstream\n'),image,bytes('\nendstream')]));
    put(join([bytes('<< /Length ' + stream.length + ' >>\nstream\n'),stream,bytes('\nendstream')]));
  });
  const parts = [bytes('%PDF-1.4\n')], offsets = [0]; let offset = parts[0].length;
  objects.forEach((obj,i) => {
    offsets.push(offset);
    const block = join([bytes((i+1) + ' 0 obj\n'),obj,bytes('\nendobj\n')]);
    parts.push(block); offset += block.length;
  });
  const xref = 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map(n => String(n).padStart(10,'0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF\n';
  return join([...parts,bytes(xref)]);
}
const W = 1920, H = 1080;
function loadImage(src) {
  return new Promise((resolve,reject) => {
    const img = new Image(); img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('A song background could not be loaded.'));
    img.src = src;
  });
}
function wrapLine(ctx, line, max) {
  if (!line) return [''];
  const result = []; let current = '';
  for (const word of line.split(/(\s+)/u)) {
    if (current && ctx.measureText(current + word).width > max) { result.push(current.trimEnd()); current = ''; }
    if (ctx.measureText(word).width > max) {
      for (const char of Array.from(word)) {
        if (current && ctx.measureText(current + char).width > max) {result.push(current); current = '';}
        current += char;
      }
    } else current += current ? word : word.trimStart();
  }
  if (current || !result.length) result.push(current);
  return result;
}
export async function renderAudienceSlide(slide, backgroundImage) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = slide.color || '#101a2d'; ctx.fillRect(0,0,W,H);
  if (backgroundImage) {
    const scale = Math.min(W/backgroundImage.width,H/backgroundImage.height);
    const w = backgroundImage.width*scale, h = backgroundImage.height*scale;
    ctx.drawImage(backgroundImage,(W-w)/2,(H-h)/2,w,h);
  }
  const layout = slide.layout || {}, align = ['left','center','right'].includes(layout.alignment) ? layout.alignment : 'center';
  const spacing = Math.max(1,Math.min(2,Number(layout.spacing) || 1.3));
  const max = W*.9; let size = Math.min(81,W*.045)*Math.max(.6,Math.min(1.6,(Number(layout.size)||100)/100)), lines;
  do {
    ctx.font = '650 ' + size + 'px system-ui, sans-serif';
    lines = (slide.text || '').split('\n').flatMap(line => wrapLine(ctx,line,max));
    if (lines.length * size * spacing <= H*.88 || size <= 10) break;
    size--;
  } while (true);
  ctx.fillStyle = '#fff'; ctx.textAlign = align; ctx.textBaseline = 'middle';
  const x = align === 'left' ? W*.05 : align === 'right' ? W*.95 : W/2;
  const lineHeight = size*spacing, start = H/2 - (lines.length-1)*lineHeight/2;
  lines.forEach((line,i) => ctx.fillText(line,x,start+i*lineHeight));
  return canvas;
}
export async function exportSlides(slides) {
  if (!slides.length) throw new Error('There are no slides to export.');
  const images = [], backgrounds = new Map();
  for (const slide of slides) {
    if (slide.image && !backgrounds.has(slide.image)) backgrounds.set(slide.image,await loadImage(slide.image));
    const canvas = await renderAudienceSlide(slide,backgrounds.get(slide.image));
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.95));
    if (!blob) throw new Error('Could not render a slide.');
    images.push(new Uint8Array(await blob.arrayBuffer()));
    canvas.width = canvas.height = 0;
  }
  return new Blob([makePdf(images)], {type:'application/pdf'});
}
