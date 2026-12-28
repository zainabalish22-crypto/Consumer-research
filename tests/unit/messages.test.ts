import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

/** Every text by its full key. */
function flat(o: object, at = ""): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [k, v] of Object.entries(o)) {
    const key = at ? `${at}.${k}` : k;
    if (v && typeof v === "object") for (const [a, b] of flat(v, key)) out.set(a, b);
    else out.set(key, v);
  }
  return out;
}
const [E, A] = [flat(en), flat(ar)];
/** Without the parts in quotes: '{brand}' is shown as it is, braces included. */
const plain = (message: string) => message.replace(/'[{}][^']*'/g, "");
/** The names a text needs filled in: {n}, {n, plural, one {# text} other {{n} texts}}, and tags such as <b>. */
function needs(message: string): string {
  const text = plain(message);
  const names = new Set([...text.matchAll(/<(\w+)>/g)].map((m) => `<${m[1]}>`));
  let i = 0;
  const read = () => {
    // Inside plain text: every "{" starts a name.
    for (; i < text.length && text[i] !== "}"; i++) {
      if (text[i] !== "{") continue;
      names.add(/^\{\s*(\w+)/.exec(text.slice(i))![1]);
      // After the name: each "{" starts the text of one plural or select form.
      for (i++; text[i] !== "}"; i++)
        if (text[i] === "{") {
          i++;
          read();
        }
    }
  };
  read();
  return [...names].sort().join(" ");
}
/** The text as the page shows it, or the library's error. */
function shown(messages: object, locale: string, key: string, n: number) {
  let error = "";
  const t = createTranslator({ locale, messages: messages as Record<string, never>, onError: (e) => (error = e.message) }) as unknown as { markup: (k: string, v: object) => string };
  const message = String((locale === "ar" ? A : E).get(key));
  const names = needs(message).split(" ").filter(Boolean);
  const text = t.markup(key, Object.fromEntries(names.map((x) => (x.startsWith("<") ? [x.slice(1, -1), (inner: string) => inner] : [x, n]))));
  return error || (/[{}]/.test(text) && plain(message) === message ? text : "");
}

describe("site texts", () => {
  it("exist in both languages under the same keys", () => {
    expect([...E.keys()].filter((k) => !A.has(k)), "missing in Arabic").toEqual([]);
    expect([...A.keys()].filter((k) => !E.has(k)), "missing in English").toEqual([]);
  });

  it("fill in the same values in both languages", () => {
    expect(needs("{a} x {n, plural, =0 {none} one {# {b}} other {# <i>all</i>}} {c}")).toBe("<i> a b c n");
    expect([...E].filter(([k, v]) => needs(String(v)) !== needs(String(A.get(k)))).map(([k]) => k)).toEqual([]);
  });

  it("can all be shown, for every form of a number in Arabic", () => {
    const broken: string[] = [];
    for (const [locale, messages] of [["en", en], ["ar", ar]] as const) for (const key of E.keys()) for (const n of [0, 1, 2, 5, 11, 100]) if (shown(messages, locale, key, n)) broken.push(`${locale} ${key}: ${shown(messages, locale, key, n)}`);
    expect(broken).toEqual([]);
  });

  it("are never empty in one language only", () => {
    expect([...E].filter(([k, v]) => !String(v).trim() !== !String(A.get(k)).trim()).map(([k]) => k)).toEqual([]);
  });
});
