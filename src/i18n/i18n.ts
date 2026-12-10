// Translations. Game data and the engine never hold display text: they hold message keys with parameters (Msg),
// and the screen turns them into words in the chosen language. Missing words fall back to English, then to the key.

export type Lang = 'zh-Hant' | 'en';
export const LANGS: Lang[] = ['zh-Hant', 'en'];
export const DEFAULT_LANG: Lang = 'zh-Hant';
/** each language's own name for itself, for the language menu */
export const LANG_NAME: Record<Lang, string> = { 'zh-Hant': '繁體中文', en: 'English' };

export type Param = string | number | Msg | Msg[];
export interface Msg { k: string; p?: Record<string, Param> }
/** a message: key plus parameters. A parameter may itself be a message, or a list of messages joined as a list. */
export const m = (k: string, p?: Record<string, Param>): Msg => (p ? { k, p } : { k });
export const isMsg = (x: unknown): x is Msg => !!x && typeof x === 'object' && typeof (x as Msg).k === 'string';

/** a translation is a string with {name} slots, or plural forms chosen by the parameter `n` */
export type Entry = string | { one?: string; other: string };
export type Table = Record<string, Entry>;

const tables: Record<Lang, Table> = { 'zh-Hant': {}, en: {} };
let lang: Lang = DEFAULT_LANG;

export function addMessages(l: Lang, t: Table) { Object.assign(tables[l], t); }
export function addAll(all: Partial<Record<Lang, Table>>) { for (const l of LANGS) if (all[l]) addMessages(l, all[l]!); }
export const getLang = () => lang;
export function setLang(l: Lang) { if (LANGS.includes(l)) lang = l; }
export const hasMessage = (k: string, l: Lang = lang) => k in tables[l] || k in tables.en;

/** the language to start with: a saved choice, else the browser's, else Traditional Chinese */
export function pickLang(saved: string | null, browser: readonly string[] = []): Lang {
  if (saved && LANGS.includes(saved as Lang)) return saved as Lang;
  for (const b of browser) {
    const x = b.toLowerCase();
    if (x.startsWith('zh')) return 'zh-Hant';
    if (x.startsWith('en')) return 'en';
  }
  return DEFAULT_LANG;
}

function lookup(k: string, l: Lang): Entry | undefined { return tables[l][k] ?? tables.en[k]; }

/** translate a key with parameters */
export function t(k: string, p?: Record<string, Param>, l: Lang = lang): string {
  let e = lookup(k, l);
  // a message may carry its own last resort, such as a place's name from the map file
  if (e === undefined) return p && 'fallback' in p ? paramText(p.fallback, l) : k;
  if (typeof e !== 'string') {
    const n = Number(p?.n ?? 0);
    e = (new Intl.PluralRules(l).select(n) === 'one' ? e.one : undefined) ?? e.other;
  }
  if (!p) return e;
  return e.replace(/\{(\w+)\}/g, (all, name: string) => name in p ? paramText(p[name], l) : all);
}
function paramText(v: Param, l: Lang): string {
  if (Array.isArray(v)) return listText(v.map(x => tm(x, l)), l);
  return isMsg(v) ? tm(v, l) : String(v);
}
/** render a message */
export const tm = (msg: Msg, l: Lang = lang): string => t(msg.k, msg.p, l);
/** join words as a list: "a, b and c" / 「甲、乙和丙」 */
export function listText(items: string[], l: Lang = lang): string {
  if (items.length < 2) return items.join('');
  try { return new Intl.ListFormat(l, { type: 'conjunction' }).format(items); } catch { return items.join(t('list.sep', undefined, l)); }
}
