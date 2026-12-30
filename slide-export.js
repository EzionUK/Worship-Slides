// Local, dependency-free audience slide exports.
const enc = new TextEncoder();
const bytes = s => enc.encode(s);
function join(parts) {
  const out = new Uint8Array(parts.reduce((n,p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}
const crcTable = Uint32Array.from({length:256}, (_, n) => {
  for (let i=0;i<8;i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data) {
  let n = 0xffffffff;
  for (const b of data) n = crcTable[(n ^ b) & 255] ^ (n >>> 8);
  return (n ^ 0xffffffff) >>> 0;
}
function record(length, fields) {
  const b = new Uint8Array(length), v = new DataView(b.buffer);
  for (const [offset, value, size] of fields) {
    if (size === 2) v.setUint16(offset, value, true); else v.setUint32(offset, value, true);
  }
  return b;
}
// ZIP store mode keeps PNG/JPEG bytes intact and requires no compression library.
export function zipFiles(entries) {
  if (entries.length > 65535) throw new Error('Too many slides for this export.');
  const local = [], central = []; let offset = 0, centralSize = 0;
  for (const [name, data] of entries) {
    const filename = bytes(name), crc = crc32(data);
    const h = record(30, [[0,0x04034b50,4],[4,20,2],[14,crc,4],[18,data.length,4],[22,data.length,4],[26,filename.length,2]]);
    const c = record(46, [[0,0x02014b50,4],[4,20,2],[6,20,2],[16,crc,4],[20,data.length,4],[24,data.length,4],[28,filename.length,2],[42,offset,4]]);
    local.push(h,filename,data); central.push(c,filename);
    offset += h.length + filename.length + data.length; centralSize += c.length + filename.length;
    if (offset + centralSize > 0xffffffff) throw new Error('Export exceeds the ZIP size limit.');
  }
  return join([...local,...central,record(22,[[0,0x06054b50,4],[8,entries.length,2],[10,entries.length,2],[12,centralSize,4],[16,offset,4]])]);
}
const ns = 'http://schemas.openxmlformats.org/';
const relNs = ns + 'package/2006/relationships';
const office = ns + 'officeDocument/2006/relationships';
const pns = ns + 'presentationml/2006/main';
const ans = ns + 'drawingml/2006/main';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const rels = list => xml + '<Relationships xmlns="' + relNs + '">' + list.map(([id,type,target]) =>
  '<Relationship Id="' + id + '" Type="' + office + '/' + type + '" Target="' + target + '"/>').join('') + '</Relationships>';
const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const root = ' xmlns:p="' + pns + '" xmlns:a="' + ans + '" xmlns:r="' + office + '"';
export function makePptx(images) {
  const count = images.length, w = 12192000, h = 6858000;
  const entries = [];
  const add = (name, text) => entries.push([name,bytes(text)]);
  const overrides = [
    ['/ppt/presentation.xml','application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
    ['/ppt/theme/theme1.xml','application/vnd.openxmlformats-officedocument.theme+xml'],
    ['/ppt/slideMasters/slideMaster1.xml','application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml'],
    ['/ppt/slideLayouts/slideLayout1.xml','application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml'],
    ...images.map((_,i) => ['/ppt/slides/slide' + (i+1) + '.xml','application/vnd.openxmlformats-officedocument.presentationml.slide+xml'])
  ];
  add('[Content_Types].xml',xml + '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
    overrides.map(([part,type]) => '<Override PartName="' + part + '" ContentType="' + type + '"/>').join('') + '</Types>');
  add('_rels/.rels',rels([['rId1','officeDocument','ppt/presentation.xml']]));
  add('ppt/presentation.xml',xml + '<p:presentation' + root + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' +
    images.map((_,i) => '<p:sldId id="' + (256+i) + '" r:id="rId' + (i+2) + '"/>').join('') +
    '</p:sldIdLst><p:sldSz cx="' + w + '" cy="' + h + '"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
  add('ppt/_rels/presentation.xml.rels',rels([['rId1','slideMaster','slideMasters/slideMaster1.xml'],
    ...images.map((_,i) => ['rId' + (i+2),'slide','slides/slide' + (i+1) + '.xml'])]));
  add('ppt/slideMasters/slideMaster1.xml',xml + '<p:sldMaster' + root + '><p:cSld><p:spTree>' + group +
    '</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>');
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels',rels([['rId1','slideLayout','../slideLayouts/slideLayout1.xml'],['rId2','theme','../theme/theme1.xml']]));
  const palette = {dk1:'000000',lt1:'FFFFFF',dk2:'101A2D',lt2:'E5E7EB',accent1:'00B7A0',accent2:'3672B8',accent3:'E9B83D',accent4:'D45C62',accent5:'7658AD',accent6:'328A83',hlink:'0563C1',folHlink:'954F72'};
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = '<a:ln w="9525">' + fill + '<a:prstDash val="solid"/></a:ln>';
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>';
  add('ppt/theme/theme1.xml',xml + '<a:theme xmlns:a="' + ans + '" name="Worship Slides"><a:themeElements><a:clrScheme name="Worship Slides">' +
    Object.entries(palette).map(([k,v]) => '<a:' + k + '><a:srgbClr val="' + v + '"/></a:' + k + '>').join('') +
    '</a:clrScheme><a:fontScheme name="System"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
    '<a:fmtScheme name="Simple"><a:fillStyleLst>' + fill.repeat(3) + '</a:fillStyleLst><a:lnStyleLst>' + line.repeat(3) +
    '</a:lnStyleLst><a:effectStyleLst>' + effect.repeat(3) + '</a:effectStyleLst><a:bgFillStyleLst>' + fill.repeat(3) + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>');
  add('ppt/slideLayouts/slideLayout1.xml',xml + '<p:sldLayout' + root + ' type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>' + group + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
  add('ppt/slideLayouts/_rels/slideLayout1.xml.rels',rels([['rId1','slideMaster','../slideMasters/slideMaster1.xml']]));
  images.forEach((image,i) => {
    const n = i+1;
    add('ppt/slides/slide' + n + '.xml',xml + '<p:sld' + root + '><p:cSld><p:spTree>' + group +
      '<p:pic><p:nvPicPr><p:cNvPr id="2" name="Audience slide ' + n + '"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + w + '" cy="' + h + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>');
    add('ppt/slides/_rels/slide' + n + '.xml.rels',rels([['rId1','slideLayout','../slideLayouts/slideLayout1.xml'],['rId2','image','../media/slide' + n + '.png']]));
    entries.push(['ppt/media/slide' + n + '.png',image]);
  });
  return zipFiles(entries);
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
export async function exportSlides(slides, format) {
  if (!slides.length) throw new Error('There are no slides to export.');
  const images = [], backgrounds = new Map();
  for (const slide of slides) {
    if (slide.image && !backgrounds.has(slide.image)) backgrounds.set(slide.image,await loadImage(slide.image));
    const canvas = await renderAudienceSlide(slide,backgrounds.get(slide.image));
    const blob = await new Promise(resolve => canvas.toBlob(resolve,format === 'pdf' ? 'image/jpeg' : 'image/png',.95));
    if (!blob) throw new Error('Could not render a slide.');
    images.push(new Uint8Array(await blob.arrayBuffer()));
    canvas.width = canvas.height = 0;
  }
  return new Blob([format === 'pdf' ? makePdf(images) : makePptx(images)], {
    type:format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  });
}
