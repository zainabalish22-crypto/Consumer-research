/**
 * Anonymising a table on this device before analysis. Account names (in account columns and as
 * @mentions inside text) become codes A001, A002... with one code per account, so links between
 * accounts survive. Email addresses and phone numbers inside text are removed. The key that
 * links codes to names is returned for the researcher to download and keep separately.
 */

export type AnonCounts = { accounts: number; mentions: number; emails: number; phones: number };
export type AnonResult = { rows: string[][]; key: [string, string][]; counts: AnonCounts };

/** An account name as one key: without a leading @, lower case, trimmed. */
const norm = (s: string) => s.trim().replace(/^@+/, "").toLowerCase();

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// A mention: @ then letters, digits, underscores or dots (Arabic letters too), not inside a word or email.
const MENTION = /(^|[^\w@.])@([\p{L}\p{N}_.]{1,50})/gu;
// Seven or more digits (Western or Arabic-Indic), with optional +, spaces, dashes, dots or brackets.
const PHONE = /(?<![\p{L}\p{N}])\+?[\d٠-٩](?:[\d٠-٩\s().-]{5,18})[\d٠-٩](?![\p{L}\p{N}])/gu;
const digits = (s: string) => (s.match(/[\d٠-٩]/g) ?? []).length;

/**
 * Anonymises the given columns: account columns are replaced whole; text columns have their
 * mentions, emails and phone numbers replaced. The same account gets the same code everywhere.
 */
export function anonymiseTable(header: string[], rows: string[][], accountCols: string[], textCols: string[]): AnonResult {
  const acc = accountCols.map((c) => header.indexOf(c)).filter((i) => i >= 0);
  const txt = textCols.map((c) => header.indexOf(c)).filter((i) => i >= 0 && !acc.includes(i));
  const codes = new Map<string, string>();
  const names = new Map<string, string>();
  // Codes are as wide as needed (at least three digits): A001... or A0001...
  const all = new Set<string>();
  for (const r of rows) for (const i of acc) if (r[i]?.trim()) all.add(norm(r[i]));
  const width = Math.max(3, String(all.size + 500).length);
  const code = (raw: string) => {
    const k = norm(raw);
    if (!codes.has(k)) {
      codes.set(k, `A${String(codes.size + 1).padStart(width, "0")}`);
      names.set(k, raw.trim().replace(/^@+/, ""));
    }
    return codes.get(k)!;
  };
  const counts: AnonCounts = { accounts: 0, mentions: 0, emails: 0, phones: 0 };
  const out = rows.map((r) => {
    const copy = [...r];
    for (const i of acc) if (copy[i]?.trim()) copy[i] = code(copy[i]);
    for (const i of txt) {
      let s = copy[i] ?? "";
      if (!s) continue;
      s = s.replace(EMAIL, () => {
        counts.emails++;
        return "[email]";
      });
      s = s.replace(MENTION, (m, pre: string, name: string) => {
        // A full stop after the name ends the sentence, not the name.
        const bare = name.replace(/\.+$/, "");
        if (!bare) return m;
        counts.mentions++;
        return `${pre}@${code(bare)}${name.slice(bare.length)}`;
      });
      s = s.replace(PHONE, (m) => {
        // Dates such as 2026-12-22 are not phone numbers.
        if (digits(m) < 7 || /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(m.trim())) return m;
        counts.phones++;
        return "[phone]";
      });
      copy[i] = s;
    }
    return copy;
  });
  counts.accounts = codes.size;
  return { rows: out, key: [...codes].map(([k, c]) => [c, names.get(k) ?? k]), counts };
}
