// Rule-based feedback classifier for English, Urdu script and Roman Urdu.
// It runs locally (no external AI), so patient comments never leave the app.
// Words are matched as whole tokens; Roman Urdu spellings vary, so common
// variants are listed. The star rating breaks ties.

const words = {
  positive: [
    "good", "great", "excellent", "best", "nice", "helpful", "friendly", "kind",
    "clean", "quick", "fast", "satisfied", "thanks", "thank", "recommend",
    "professional", "caring", "amazing", "perfect",
    "acha", "achha", "acchi", "achi", "achaa", "behtar", "behtareen", "bohat",
    "zabardast", "shukriya", "shukria", "khush", "mehrban", "jaldi", "saaf",
    "kamaal", "kamal", "umda",
    "اچھا", "اچھی", "اچھے", "بہترین", "شکریہ", "خوش", "زبردست", "مہربان", "صاف", "عمدہ",
  ],
  negative: [
    "bad", "worst", "poor", "rude", "late", "slow", "dirty", "expensive",
    "unhappy", "disappointed", "waste", "terrible", "horrible", "careless",
    "problem", "issue", "wrong", "angry", "overcharged",
    "bura", "buri", "bekaar", "bekar", "ganda", "gandi", "mehnga", "mehenga",
    "mehanga", "mehngi", "mehengi", "badtameez", "badtameezi", "der", "dair", "intezar", "intizar",
    "pareshan", "pareshani", "naraz", "ghalat", "galat", "fazool", "lapparwah",
    "laparwah",
    "برا", "بری", "بیکار", "گندا", "گندی", "مہنگا", "مہنگی", "بدتمیز", "بدتمیزی", "دیر",
    "انتظار", "پریشان", "ناراض", "غلط", "لاپرواہ",
  ],
  complaint: [
    "complaint", "complain", "refund", "unacceptable", "manager",
    "shikayat", "shikayet", "shikait",
    "شکایت",
  ],
};
// "not good" / "acha nahi" flip the meaning of the word next to them.
const negators = ["not", "no", "never", "nahi", "nahin", "na", "نہیں", "نہ"];

export const topics = {
  wait: [
    "wait", "waiting", "late", "delay", "delayed", "queue", "slow", "hours",
    "der", "dair", "intezar", "intizar", "ghante", "ghanta",
    "انتظار", "دیر", "گھنٹے", "گھنٹہ",
  ],
  staff: [
    "staff", "reception", "receptionist", "rude", "behaviour", "behavior",
    "attitude", "badtameez", "badtameezi", "rawaiya", "rawayya", "akhlaq",
    "عملہ", "رویہ", "بدتمیز", "بدتمیزی", "اخلاق",
  ],
  cost: [
    "fee", "fees", "price", "cost", "expensive", "cheap", "money", "overcharged",
    "paisay", "paise", "mehnga", "mehenga", "mehanga", "mehngi", "mehengi",
    "sasta", "kharcha",
    "فیس", "پیسے", "مہنگا", "مہنگی", "سستا", "خرچہ",
  ],
  cleanliness: [
    "clean", "dirty", "hygiene", "smell", "washroom", "toilet",
    "saaf", "safai", "safaai", "ganda", "gandi",
    "صاف", "صفائی", "گندا", "گندی",
  ],
  doctor: [
    "doctor", "dr", "treatment", "checkup", "diagnosis", "consultation",
    "daktar", "doctr", "ilaj", "ilaaj", "muaina",
    "ڈاکٹر", "علاج", "معائنہ",
  ],
  booking: [
    "app", "booking", "online", "website", "appointment", "slot", "qr",
    "token", "system",
    "ایپ", "ٹوکن",
  ],
};

const tokenize = (text) =>
  String(text)
    .toLowerCase()
    .normalize("NFC")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

export function classify(text = "", rating = 3) {
  const tokens = tokenize(text);
  const has = (list) => tokens.some((t) => list.includes(t));
  let score = 0;
  tokens.forEach((t, i) => {
    // A negator just before ("not good") or just after ("acha nahi") flips.
    const flipped =
      negators.includes(tokens[i - 1]) || negators.includes(tokens[i + 1]);
    if (words.positive.includes(t)) score += flipped ? -1 : 1;
    else if (words.negative.includes(t)) score += flipped ? 1 : -1;
  });
  const stars = Number.isInteger(rating) ? Math.min(5, Math.max(1, rating)) : 3;
  score += (stars - 3) * 1.5;
  const sentiment = score > 0.5 ? "positive" : score < -0.5 ? "negative" : "neutral";
  const found = Object.entries(topics)
    .filter(([, list]) => has(list))
    .map(([name]) => name);
  const complaint =
    has(words.complaint) || (sentiment === "negative" && stars <= 2);
  return { sentiment, complaint, topics: found };
}

// Totals for the admin report.
export function feedbackSummary(rows) {
  const out = {
    count: rows.length,
    average: rows.length
      ? Math.round((rows.reduce((n, r) => n + r.rating, 0) / rows.length) * 10) /
        10
      : null,
    positive: 0,
    neutral: 0,
    negative: 0,
    complaints: 0,
    topics: Object.fromEntries(Object.keys(topics).map((k) => [k, 0])),
  };
  for (const r of rows) {
    out[r.sentiment]++;
    if (r.complaint) out.complaints++;
    for (const t of r.topics || []) out.topics[t]++;
  }
  return out;
}
