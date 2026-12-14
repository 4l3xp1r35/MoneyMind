/**
 * A line icon for a transaction's category, read from the category's name (English or Portuguese).
 * Categories are the user's own words, so this is a best guess: names it does not recognise show
 * their initial instead of a wrong picture. Transfers always show the two-way arrows.
 */
type Glyph = React.ReactNode;

const G = {
  cart: <><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2.5 3h2.5l2.2 11.2a1.5 1.5 0 0 0 1.5 1.3h9.1a1.5 1.5 0 0 0 1.5-1.2L21 7H6" /></>,
  cup: <><path d="M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z" /><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17" /><path d="M8 2.5v2.5M12 2.5v2.5" /></>,
  fuel: <><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16" /><path d="M3 21h12" /><path d="M7 8h4" /><path d="M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
  car: <><path d="M5 17H3v-5l2-5h14l2 5v5h-2" /><path d="M3 12h18" /><circle cx="7.5" cy="17" r="2" /><circle cx="16.5" cy="17" r="2" /></>,
  bus: <><rect x="4" y="3" width="16" height="14" rx="2" /><path d="M4 10h16" /><path d="M7 21v-4M17 21v-4" /><circle cx="8" cy="13.5" r=".6" /><circle cx="16" cy="13.5" r=".6" /></>,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  wifi: <><path d="M2 8.5a15 15 0 0 1 20 0" /><path d="M5.5 12a10 10 0 0 1 13 0" /><path d="M9 15.5a5 5 0 0 1 6 0" /><circle cx="12" cy="19" r=".8" /></>,
  repeat: <><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></>,
  home: <><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9v12h14V9" /><path d="M10 21v-6h4v6" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M3 13h18" /></>,
  health: <><path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21.5l8.8-8.8a5 5 0 0 0 0-7.1z" /></>,
  bag: <><path d="M5 7h14l-1 14H6z" /><path d="M9 10V6a3 3 0 0 1 6 0v4" /></>,
  ticket: <><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" /><path d="M14 6v12" strokeDasharray="2 2" /></>,
  plane: <path d="M10.5 13.5L3 11l1.5-1.5 8 .5 4-4.5a2 2 0 0 1 3 3l-4.5 4 .5 8L14 22l-2.5-7.5L8 18v3l-1.5 1L5 18.5 2 17l1-1.5h3z" />,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  receipt: <><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z" /><path d="M9 8h6M9 12h6" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v9h14v-9" /><path d="M12 8v13" /><path d="M12 8S10.5 3 8 3.5 7 8 12 8zM12 8s1.5-5 4-4.5S17 8 12 8z" /></>,
  book: <><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" /><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20" /></>,
  paw: <><circle cx="6" cy="10" r="1.8" /><circle cx="10" cy="6" r="1.8" /><circle cx="14" cy="6" r="1.8" /><circle cx="18" cy="10" r="1.8" /><path d="M12 11c-3 0-6 4.5-6 7a2.5 2.5 0 0 0 3.5 2.2c1.6-.6 3.4-.6 5 0A2.5 2.5 0 0 0 18 18c0-2.5-3-7-6-7z" /></>,
  dumbbell: <><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /></>,
  trend: <><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" /></>,
  cash: <><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 9.5v5M18 9.5v5" /></>,
  back: <><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19" /></>,
  transfer: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
} satisfies Record<string, Glyph>;

/** First match wins; patterns run on the lower-cased name with accents removed. */
const RULES: [RegExp, keyof typeof G][] = [
  [/supermerc|mercear|grocer|continente|pingo doce|lidl|aldi|minipre|auchan|intermarch/, "cart"],
  [/restaur|eating|\bcafe|coffee|\bbar\b|takeaway|take away|refei|almoc|jantar|comida|food|snack|pastel|uber eats|glovo|bolt food/, "cup"],
  [/fuel|combust|gasol|gasoleo|diesel|petrol|\bgas station|abastec/, "fuel"],
  [/transport|\bmetro|\btrain|comboio|autocarro|\bbus\b|\btaxi|uber|\bbolt\b|\bcp\b|navegante|carris/, "bus"],
  [/\bcar\b|\bcarro|\bauto\b|automov|vehicle|veicul|oficina|mecan|parking|estacion|portag|\btoll|via verde|\biuc\b|inspec/, "car"],
  [/electric|eletric|electric|energ|\bluz\b|\bedp\b/, "bolt"],
  [/water|\bagua|epal/, "drop"],
  [/internet|phone|telem|telef|comunica|\bmeo\b|\bnos\b|vodafone|digi\b|fibra/, "wifi"],
  [/subscri|assinat|streaming|netflix|spotify|disney|hbo|youtube|icloud|apple one/, "repeat"],
  [/\brent\b|\brenda\b|mortgage|hipotec|\bhome\b|\bcasa\b|house|habita|condom|credito habit/, "home"],
  [/salar|ordenado|\bwage|payroll|vencimento|\bwork\b|trabalho|freelanc|subsidio/, "briefcase"],
  [/health|\bsaude|pharm|farmac|doctor|medic|hospital|dent|clinic|optic/, "health"],
  [/cloth|\broupa|vestu|calcad|shoes|fashion|shopping|compras|amazon|\bloja/, "bag"],
  [/leisure|lazer|entertain|entreten|cinema|hobby|\bgame|jogos|concert|teatro|museu|\bfun\b/, "ticket"],
  [/travel|viage|\bferias|holiday|vacation|flight|\bvoo|hotel|airbnb|booking/, "plane"],
  [/insur|seguro/, "shield"],
  [/\btax|impost|\birs\b|\biva\b|\bfees?\b|comiss|taxa|bank charge|encargo|multa/, "receipt"],
  [/gift|presente|prenda|donat|doac|charity/, "gift"],
  [/educ|school|escola|curso|course|propin|universi|\bbooks?\b|livro|formac/, "book"],
  [/\bpets?\b|animal|\bvet|veterin|\bcao\b|\bgato|\bdog|\bcat\b/, "paw"],
  [/\bgym|ginasio|sport|desport|fitness|\bpadel|\btennis/, "dumbbell"],
  [/saving|poupan|invest|broker|dividend|\bjuros|interest|crypto|cripto|acoes|stocks/, "trend"],
  [/refund|reembols|cashback|devoluc|return/, "back"],
  [/\bcash\b|\batm\b|levantament|multibanco|numerario/, "cash"],
  [/\bcard\b|cartao|credit/, "card"],
];

function glyphFor(name: string): keyof typeof G | null {
  const n = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  for (const [re, g] of RULES) if (re.test(n)) return g;
  return null;
}

export default function CategoryGlyph({ name, transfer = false, size = 16 }: { name: string; transfer?: boolean; size?: number }) {
  const g = transfer ? "transfer" : glyphFor(name);
  if (!g) {
    const initial = name.trim().charAt(0).toUpperCase() || "·";
    return <span aria-hidden className="font-semibold leading-none" style={{ fontSize: Math.round(size * 0.85) }}>{initial}</span>;
  }
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {G[g]}
    </svg>
  );
}
