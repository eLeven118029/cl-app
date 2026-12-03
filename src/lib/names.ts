/** Guest names typed by the host: "Tuấn, Hùng, Lan" or one per line. One word is enough; a name the
 *  list already has (or typed twice) is flagged, since nobody could tell the two apart. */
export const normName = (s: string) => s.trim().replace(/\s+/g, ' ');
const key = (s: string) => normName(s).toLowerCase();
export const sameName = (a: string, b: string) => key(a) === key(b);

export function parseNames(text: string, existing: string[]) {
  const taken = new Set(existing.map(key));
  const names: string[] = [];
  const dupes: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const n = normName(raw);
    if (!n) continue;
    if (taken.has(key(n))) dupes.push(n);
    else names.push(n);
    taken.add(key(n));
  }
  return { names, dupes };
}

export const nameTakenMsg = (n: string) => {
  const x = normName(n);
  return `Đã có người tên ${x}. Thêm họ hoặc đặc điểm để phân biệt${x.includes(' ') ? '' : `, VD: ${x} Béo`}.`;
};
