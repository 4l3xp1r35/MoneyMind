/**
 * Voice lists: turns a spoken sentence into a list name + items.
 *   "cria uma lista de supermercado com água arroz leite pão"
 *     → { name: "Supermercado", icon: "🛒", items: água, arroz, leite, pão }
 *   "cria uma lista de livros a comprar vão ser o the kingdom o supreme e o test"
 *     → { name: "Livros a comprar", icon: "📚", items: The kingdom, Supreme, Test }
 * Portuguese and English. Pure (no DOM) so it can be tested with node --test.
 */

export interface VoiceItem { name: string; quantity: number }
export interface VoiceList { name: string; icon: string; items: VoiceItem[] }

const MAX_ITEMS = 100;

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cap = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, "").trim();

// "cria uma lista de", "criar a lista para", "nova lista", "create a shopping list of", "make a list for"…
const COMMAND = new RegExp(
  "^(?:(?:por favor|please|ok|olá|ola|hey)\\s+)?" +
  "(?:(?:cria|criar|crie|faz|fazer|faça|faca|abre|abrir|nova|novo|uma nova|create|make|new|start)\\s+)?" +
  "(?:(?:uma|a|um|o|me|uma nova|a new|a|an|new)\\s+)?" +
  "(?:lista|list)\\b(?:\\s+(?:de compras\\s+)?(?:de|da|do|das|dos|para|pra|p\\/|chamada|com o nome|of|for|called|named))?\\s*",
  "i",
);

// Where the name ends and the items begin
const ITEMS_MARKER = new RegExp(
  "\\s*(?::|\\s(?:com os seguintes itens|com os itens|com as coisas|com|contendo|que tem|que são|que sao|vão ser|vao ser|vai ser|vão|vao|são|sao|sendo|tipo|" +
  "with the items|with|containing|that has|which are|are|items)\\s)",
  "i",
);

/** A list split on articles: "o the kingdom o supreme e o test". */
const ARTICLES = new Set(["o", "a", "os", "as", "um", "uma", "uns", "umas"]);

/** Words that glue two words into one item: "pão de forma", "leite sem lactose". */
const GLUE = new Set(["de", "da", "do", "das", "dos", "d", "com", "sem", "para", "pra", "à", "ao", "em", "of", "with", "without", "for", "in", "&"]);

const NUMBERS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  doze: 12, duzia: 12, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, dozen: 12,
};
const numberOf = (w: string): number | null => {
  if (/^\d{1,3}$/.test(w)) return Number(w);
  return NUMBERS[strip(w)] ?? null;
};

const ICONS: [RegExp, string][] = [
  [/livro|book|leitura|reading/, "📚"],
  [/prenda|present|natal|aniversario|gift|christmas|birthday/, "🎁"],
  [/roupa|vestu|sapato|cloth|shoe|fashion/, "👕"],
  [/viage|ferias|mala|trip|travel|holiday|vacation/, "✈️"],
  [/carro|mota|oficina|car\b|motor/, "🚗"],
  [/obra|ferrament|bricol|tool|diy|repair/, "🛠️"],
  [/jardim|planta|horta|garden|plant/, "🌱"],
  [/cao|gato|animal|pet|dog|cat\b/, "🐾"],
  [/brinquedo|bebe|crianca|toy|baby|kid/, "🧸"],
  [/computador|tecnolog|informatica|gadget|tech|computer|pc\b/, "💻"],
  [/casa|home|house|moveis|furniture/, "🏠"],
];

/** Icon (one of LIST_ICONS) that fits the list's name; the cart by default. */
export function guessListIcon(name: string): string {
  const n = strip(name);
  return ICONS.find(([re]) => re.test(n))?.[1] ?? "🛒";
}

/** "2 leites" / "dois pacotes de arroz" / "leite x2" → name + quantity. */
function toItem(raw: string): VoiceItem | null {
  let words = clean(raw).split(" ").filter(Boolean);
  // Leading article: "o the kingdom" → "the kingdom" (but "uma dúzia de ovos" keeps its number)
  while (words.length > 1 && ARTICLES.has(strip(words[0])) && numberOf(words[0]) === null) words = words.slice(1);
  let quantity = 1;
  if (words.length > 1) {
    const n = numberOf(words[0]);
    if (n !== null && n >= 1 && n <= 999) { quantity = n; words = words.slice(1); }
  }
  let name = words.join(" ");
  const m = name.match(/^(.+?)\s*[x×]\s*(\d{1,3})$/i);
  if (m && Number(m[2]) >= 1) { name = m[1]; quantity = Number(m[2]); }
  name = clean(name).slice(0, 120);
  return name ? { name: cap(name), quantity } : null;
}

/**
 * Items said without pauses ("água arroz leite pão") arrive as plain words:
 * each word is an item, unless glued ("pão de forma") or a quantity ("2 leite").
 */
function splitWords(text: string): string[] {
  const words = text.split(" ").filter(Boolean);
  const out: string[] = [];
  let cur: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const lw = strip(w);
    const prev = cur.length ? strip(cur[cur.length - 1]) : null;
    const joins = cur.length > 0 && (GLUE.has(lw) || (prev !== null && (GLUE.has(prev) || (numberOf(prev) !== null && cur.length === 1))));
    if (!joins && cur.length) { out.push(cur.join(" ")); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
}

/** The items part of the sentence → items. */
export function parseVoiceItems(text: string): VoiceItem[] {
  const t = clean(text.replace(/\s+(?:e|and|y)\s+(?:também\s+|tambem\s+)?/gi, ", ").replace(/[;\n]/g, ","));
  if (!t) return [];
  let chunks = t.split(",").map(clean).filter(Boolean);

  // "o the kingdom o supreme, o test": items introduced by an article → the article is the separator
  if (chunks.some((c) => ARTICLES.has(strip(c.split(" ")[0])))) {
    chunks = chunks.flatMap((c) => c.split(/\s+(?=(?:o|a|os|as|um|uma)\s)/i)).map(clean).filter(Boolean);
  } else if (!/[,;\n]/.test(text)) {
    // No real pauses (only spaces, maybe an "e" before the last one): split into words
    chunks = chunks.flatMap(splitWords);
  }

  const seen = new Set<string>();
  const items: VoiceItem[] = [];
  for (const c of chunks) {
    const it = toItem(c);
    if (!it) continue;
    const key = strip(it.name);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(it);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

/** Whole sentence → list. Null when nothing usable was said. */
export function parseVoiceList(sentence: string): VoiceList | null {
  let s = clean(sentence);
  if (!s) return null;
  s = s.replace(COMMAND, "");
  const m = ITEMS_MARKER.exec(s);
  // No "com" / "vão ser" / ":" → it is all the name (the preview lets the user fix it)
  const rest = m ? s.slice(m.index + m[0].length) : "";
  const name = clean(m ? s.slice(0, m.index) : s).replace(/^(?:a|o|as|os|the)\s+/i, "").slice(0, 60);
  const items = parseVoiceItems(rest);
  if (!name && !items.length) return null;
  const finalName = cap(name);
  return { name: finalName, icon: guessListIcon(finalName), items };
}

// "adiciona…", "põe também…", "add…", "mete na lista…"
const ADD_COMMAND = /^(?:(?:adiciona|adicionar|acrescenta|acrescentar|põe|poe|pôr|por|mete|meter|junta|juntar|add|put)\s+)(?:(?:também|tambem|ainda|also|too)\s+)?(?:(?:na|à|a|ao|no)\s+lista\s+|to the list\s+)?/i;

/** Items said inside an open list: "adiciona 2 leites e pão" → Leites ×2, Pão. */
export function parseVoiceAdd(sentence: string): VoiceItem[] {
  return parseVoiceItems(clean(sentence).replace(ADD_COMMAND, ""));
}
