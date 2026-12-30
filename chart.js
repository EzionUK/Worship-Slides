const chromatic = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
export const keys = [...chromatic, ...chromatic.map(k => k + 'm')];
const pitches = {C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11};
const keyPitch = key => pitches[key?.replace(/m$/, '')];
export const shapeKey = (key, capo) => chromatic[(keyPitch(key) - Number(capo) + 12) % 12] + (key.endsWith('m') ? 'm' : '');
export const soundingKey = (shape, capo) => chromatic[(keyPitch(shape) + Number(capo)) % 12] + (shape.endsWith('m') ? 'm' : '');
// A stated sounding key and a confidently inferred chord-shape key can
// suggest a capo when a copied page leaves its capo field blank.
export function estimateCapo(sounding, shape) {
  const a = keyPitch(sounding), b = keyPitch(shape);
  if (a === undefined || b === undefined || sounding.endsWith('m') !== shape.endsWith('m')) return null;
  const fret = (a - b + 12) % 12;
  return fret <= 7 ? fret : null;
}
export function transpose(chart, from, to) {
  const shift = (keyPitch(to) - keyPitch(from) + 12) % 12;
  if (!shift) return chart;
  return chart.replace(/\[([^\]\n]+)\]/g, (whole, chord) => {
    const m = chord.match(/^([A-G](?:#|b)?)((?:maj|min|m|sus|dim|aug|add|[0-9]|[()+-])*)(?:\/([A-G](?:#|b)?))?$/);
    if (!m || pitches[m[1]] === undefined || (m[3] && pitches[m[3]] === undefined)) return whole;
    const move = n => keys[(pitches[n] + shift) % 12];
    return '[' + move(m[1]) + m[2] + (m[3] ? '/' + move(m[3]) : '') + ']';
  });
}
export const slides = chart => chart.trim().split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
export function lyrics(chart) {
  return chart.split('\n').map(l => l.replace(/\[[^\]\n]+\]/g, '').trim()).filter(Boolean).join('\n');
}
const chordToken = /^[A-G](?:#|b)?(?:(?:maj|min|m|sus|dim|aug|add|[0-9]|[()+-])*)(?:\/[A-G](?:#|b)?)?$/;
function chordRow(line) {
  const tokens = [...line.matchAll(/\[[^\]\n]+\]|\S+/g)];
  if (!tokens.length || !tokens.every(m => chordToken.test(m[0].replace(/^\[|\]$/g,'')))) return null;
  return tokens.map(m => ({name:m[0].replace(/^\[|\]$/g,''), column:m.index}));
}
function cleanChartText(raw) {
  return raw
    .replace(/\\\r?\n/g, '\n')
    .replace(/^\s*(?:#{1,6}\s*)?\[[^\]\n]+\]\(https?:\/\/[^\n)]+\)[ \t]*$/gim, '')
    .replace(/&#x0*a;|&#10;|<br\s*\/?>/gi, '\n')
    .replace(/&#x0*20;|&#32;|&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\r/g, '');
}
const sectionHeading = /^\s*\[(?:verse|chorus|pre[ -]?chorus|bridge|intro|outro|tag|interlude|instrumental|refrain|end|ending)(?:\s+\d+)?\]\s*$/i;
// Recognise standalone section labels without changing lyric lines or chord markers.
export function normalizeSectionHeadings(raw) {
  return raw.replace(/^(\s*?)(intro|verse|pre[ -]?chorus|chorus|interlude|tag|bridge|end|ending|outro|instrumental|refrain)([ \t]+\d+)?[ \t]*:?[ \t]*$/gim,
    (_, indent, name, number = '') => {
      const title = name.toLowerCase().replace(/^pre[ -]?chorus$/, 'pre-chorus');
      return indent + '[' + title.replace(/(^|-)([a-z])/g, (_, separator, letter) => separator + letter.toUpperCase()) + number + ']';
    });
}
// Only trim page furniture when there is evidence this is a copied web page.
// Ordinary charts, including their intentional spacing and repetitions, stay intact.
function pageChart(raw) {
  const lines = raw.split('\n');
  const isPage = /ultimate[ -]guitar\.com|\bDifficulty\s*:|\bLast update\s*:|\bRelated tabs\b|\bTerms of Service\b/i.test(raw);
  if (!isPage) return null;
  const start = lines.findIndex(line => sectionHeading.test(line));
  if (start < 0) return null;
  const body = [];
  for (const line of lines.slice(start)) {
    if (/^\s*(?:X|Last update\s*:|Rating\s*$|Related tabs\s*$|Strumming pattern\s*$|Please, rate this tab|©\s*\d{4}|All artists\s*$|More Versions\s*$|\d+ comments\s*$)\s*$/i.test(line) ||
        /^\s*Last update\s*:/i.test(line)) break;
    body.push(line);
  }
  return body.join('\n').trim();
}
// Chord charts can fit both a major key and its relative minor. Prefer the
// chord most clearly used as the tonic, and decline weak or tied guesses.
export function inferShapeKey(raw) {
  const names = [];
  for (const line of cleanChartText(raw).split('\n')) {
    const row = chordRow(line);
    if (row) names.push(...row.map(c => c.name));
    else for (const m of line.matchAll(/\[([^\]\n]+)\]/g)) {
      if (chordToken.test(m[1])) names.push(m[1]);
    }
  }
  const chords = names.map(name => {
    const m = name.match(/^([A-G](?:#|b)?)(.*?)(?:\/[A-G](?:#|b)?)?$/);
    return m && pitches[m[1]] !== undefined ? {
      root:pitches[m[1]], quality:/^(?:dim|m(?:$|[0-9]|sus)|min)/.test(m[2]) ? (m[2].startsWith('dim') ? 'dim' : 'min') : 'maj'
    } : null;
  }).filter(Boolean);
  if (new Set(chords.map(c => c.root)).size < 2) return null;
  const major = [[0,'maj'],[2,'min'],[4,'min'],[5,'maj'],[7,'maj'],[9,'min'],[11,'dim']];
  const minor = [[0,'min'],[2,'dim'],[3,'maj'],[5,'min'],[7,'min'],[8,'maj'],[10,'maj']];
  const scores = [];
  for (let root=0;root<12;root++) for (const mode of ['major','minor']) {
    const scale = mode === 'major' ? major : minor;
    let score = 0, inScale = 0;
    for (const chord of chords) {
      const degree = (chord.root - root + 12) % 12;
      const match = scale.find(([n]) => n === degree);
      if (!match) { score -= 3; continue; }
      inScale++;
      score += match[1] === chord.quality ? 3 : (mode === 'minor' && degree === 7 && chord.quality === 'maj' ? 3 : 1);
      if (degree === 0 && chord.quality === (mode === 'major' ? 'maj' : 'min')) score += 2;
    }
    for (const chord of [chords[0], chords[chords.length-1]]) {
      if (chord.root === root && chord.quality === (mode === 'major' ? 'maj' : 'min')) score += 3;
    }
    scores.push({root, mode, score, inScale});
  }
  scores.sort((a,b) => b.score-a.score);
  const best = scores[0], other = scores.find(s => s.root !== best.root);
  return best.inScale / chords.length >= .75 && best.score - other.score >= 3
    ? chromatic[best.root] + (best.mode === 'minor' ? 'm' : '') : null;
}
export function formatChart(raw) {
  const decoded = normalizeSectionHeadings(cleanChartText(raw));
  const lines = decoded.split('\n'), normalized = [];
  for (let i=0;i<lines.length;i++) {
    const row = chordRow(lines[i]);
    let next = i + 1;
    if (row) while (next < lines.length && !lines[next].trim()) next++;
    if (row && lines[next]?.trim() && !chordRow(lines[next]) && !/^\s*\[.*\]\s*$/.test(lines[next])) {
      const lyric = lines[next]; i = next; let result = '', cursor = 0;
      for (const chord of row) {
        // Move an estimated chord position to the start of its word.
        let pos = Math.min(chord.column, lyric.length);
        while (pos > cursor && pos < lyric.length && /\S/.test(lyric[pos-1]) && /\S/.test(lyric[pos])) pos--;
        pos = Math.max(cursor, pos);
        result += lyric.slice(cursor,pos) + '[' + chord.name + ']'; cursor = pos;
      }
      normalized.push((result + lyric.slice(cursor)).trim());
    } else if (row) normalized.push(row.map(c => '[' + c.name + ']').join(' '));
    else normalized.push(lines[i].trim());
  }
  const output = []; let group = [], count = 0;
  const flush = () => { if (group.length) output.push(group.join('\n')); group = []; count = 0; };
  for (const line of normalized) {
    if (!line) {flush(); continue;}
    if (sectionHeading.test(line)) {
      flush(); group.push(line); continue;
    }
    const onlyChords = !!chordRow(line);
    if (!onlyChords && count >= 3) flush();
    group.push(line); if (!onlyChords) count++;
  }
  flush(); return output.join('\n\n');
}
export function chartMetadata(raw) {
  const linkedArtist = raw.match(/^\s*(?:#{1,6}\s*)?\[([^\]]+)\]\(https?:\/\/[^\s)]+\/artist\/[^\s)]+\)\s*$/im);
  raw = normalizeSectionHeadings(cleanChartText(raw));
  const ugTitle = raw.match(/^\s*(.+?)\s+Chords by\s+(.+?)\s*$/im);
  const title = raw.match(/^\s*Song\s*:\s*(.+)$/im)?.[1]?.trim() || ugTitle?.[1]?.trim();
  const artist = raw.match(/^\s*Artist\s*:\s*(.+)$/im)?.[1]?.trim() || ugTitle?.[2]?.trim() || linkedArtist?.[1]?.trim();
  const key = raw.match(/(?:\b|(?<=[A-G]))(?:sounding[ \t]+)?key[ \t]*:[ \t]*([A-G](?:#|b|♭|♯)?(?:m(?!aj)|[ \t]+minor)?)/i)?.[1]?.replace('♭','b').replace('♯','#').replace(/[ \t]+minor$/i,'m');
  // Some pages show an empty toolbar field followed by a separate
  // "CAPO 3 (Key: Bb)" instruction above the chart.
  const metadata = raw.split('\n');
  const section = metadata.findIndex(line => sectionHeading.test(line));
  const header = section < 0 ? raw : metadata.slice(0, section).join('\n');
  const capo = header.match(/capo[ \t]*(?::[ \t]*|[ \t]+)(?:on[ \t]+)?(?:fret[ \t]*)?(\d{1,2}|none|no capo)/i)?.[1];
  const minor = key?.endsWith('m');
  const pitch = key ? keyPitch(key[0].toUpperCase() + key.slice(1)) : undefined;
  const fret = capo ? (/^\d/.test(capo) ? Number(capo) : 0) : null;
  const page = pageChart(raw);
  return {title, artist, key:pitch === undefined ? null : chromatic[pitch] + (minor ? 'm' : ''), capo:fret !== null && fret <= 11 ? fret : null,
    page:page !== null, chart:page ?? raw.replace(/^\s*(?:Artist|Album|Song)\s*:.*$/gim,'')
      .replace(/^\s*(?:Sounding\s+)?Key\s*:.*$/gim,'')
      .replace(/^\s*Capo\s*:.*$/gim,'').trim()};
}
export function songDetailsFromUrl(url) {
  let parts;
  try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); }
  catch { return null; }
  if (!parts.length) return null;
  const titleCase = text => text.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase());
  const slug = parts.at(-1).replace(/[-_](?:chords?|lyrics?)(?:[-_]\d+)?$/i, '').replace(/[-_]\d+$/, '');
  if (!slug || /^\d+$/.test(slug)) return null;
  const isUltimateGuitar = /(^|\.)ultimate-guitar\.com$/i.test(url.hostname);
  const artist = isUltimateGuitar && parts.length >= 3 && parts[0].toLowerCase() === 'tab'
    ? titleCase(parts[1]) : null;
  return {title:titleCase(slug), artist};
}
// Render inline chord markers above intact lyric lines for the leader.
export function leader(chart) {
  return chart.split('\n').map(line => {
    if (/^\s*(?:\[[A-G](?:#|b)?[^\]]*\]\s*)+$/.test(line))
      return line.replace(/\[|\]/g, '');
    let lyric = '', chordLine = '', cursor = 0, match;
    const re = /\[([A-G](?:#|b)?(?:maj|min|m|sus|dim|aug|add|[0-9]|[()+-])*(?:\/[A-G](?:#|b)?)?)\]/g;
    while ((match = re.exec(line))) {
      lyric += line.slice(cursor, match.index);
      const pos = Math.max(lyric.length, chordLine.trimEnd().length + (chordLine.trim() ? 1 : 0));
      chordLine = chordLine.padEnd(pos, ' ') + match[1];
      cursor = re.lastIndex;
    }
    lyric += line.slice(cursor);
    return chordLine ? chordLine + '\n' + lyric : lyric;
  }).join('\n');
}
