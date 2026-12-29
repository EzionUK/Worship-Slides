export const keys = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const pitches = {C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11};
export const shapeKey = (key, capo) => keys[(pitches[key] - Number(capo) + 12) % 12];
export function transpose(chart, from, to) {
  const shift = (pitches[to] - pitches[from] + 12) % 12;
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
export function formatChart(raw) {
  const decoded = raw.replace(/&#x20;|&#32;|&nbsp;/gi, ' ').replace(/&amp;/g,'&').replace(/\r/g, '');
  const lines = decoded.split('\n'), normalized = [];
  for (let i=0;i<lines.length;i++) {
    const row = chordRow(lines[i]);
    if (row && lines[i+1]?.trim() && !chordRow(lines[i+1]) && !/^\s*\[.*\]\s*$/.test(lines[i+1])) {
      const lyric = lines[++i]; let result = '', cursor = 0;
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
    if (/^\[(?:verse|chorus|pre.?chorus|bridge|intro|outro|tag|interlude|instrumental)(?:\s+\d+)?\]$/i.test(line)) {
      flush(); group.push(line); continue;
    }
    const onlyChords = !!chordRow(line);
    if (!onlyChords && count >= 3) flush();
    group.push(line); if (!onlyChords) count++;
  }
  flush(); return output.join('\n\n');
}
export function chartMetadata(raw) {
  const title = raw.match(/^\s*Song\s*:\s*(.+)$/im)?.[1]?.trim();
  const key = raw.match(/\b(?:sounding\s+)?key\s*:\s*([A-G](?:#|b|♭|♯)?)/i)?.[1]?.replace('♭','b').replace('♯','#');
  const capo = raw.match(/\bcapo\s*:\s*(\d{1,2}|none|no capo)/i)?.[1];
  const pitch = key ? pitches[key[0].toUpperCase() + key.slice(1)] : undefined;
  const fret = capo ? (/^\d/.test(capo) ? Number(capo) : 0) : null;
  return {title, key:pitch === undefined ? null : keys[pitch], capo:fret !== null && fret <= 11 ? fret : null,
    chart:raw.replace(/^\s*(?:Artist|Album|Song)\s*:.*$/gim,'')
      .replace(/^\s*(?:Sounding\s+)?Key\s*:.*$/gim,'').trim()};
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
