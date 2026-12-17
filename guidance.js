// A small supervised nearest-centroid classifier. Feature weights are fitted
// from the labelled example corpus when the service starts.
const corpus = {
  Dermatology:
    "dermatology dermatologist skin specialist skin hair جلد جلدی ماہر jild jildi baal",
  Dentistry:
    "dentistry dental dentist teeth tooth دندان دانت دانتوں daant dant danton daanton dantoon braces orthodontist gums مسوڑھے داڑھ masooray masooron",
  Pediatrics:
    "paediatrics pediatrics child kids pediatrician paediatrician toddler بچے children بچوں بچہ bacha bachay bachon bachi",
  "General care": "general care family physician GP general معالج جنرل aam",
  Cardiology: "cardiology cardiologist heart cardiac دل قلب dil",
  "Eye care":
    "eye eyes ophthalmologist vision نظر آنکھ آنکھوں aankh ankh aankhon nazar",
  hours:
    "opening hours timings open close closed break closing اوقات کھلتا بند khulta khulti band auqat timing shut وقفہ khula",
  track:
    "reschedule cancel track invoice payment receipt status move change بل منسوخ رسید تبدیل mansookh raseed tabdeel token queue turn ٹوکن باری قطار baari bari intezar",
  human:
    "staff human agent receptionist support representative نمائندہ عملہ insaan banda numainda amla reception frontdesk operator استقبالیہ انسان ریسپشن",
  book: "book appointments appointment availability available slot slots openings visit booking time وقت ملاقات اپائنٹمنٹ بکنگ waqt mulaqat",
};
export const words = (s) => s.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
const labels = Object.entries(corpus).map(([label, s]) => [label, words(s)]);
const idf = new Map(
  labels
    .flatMap(([, ts]) => ts)
    .map((t) => [
      t,
      1 +
        Math.log(
          labels.length /
            labels.filter(([, tokens]) => tokens.includes(t)).length,
        ),
    ]),
);
function vector(ts) {
  const v = new Map();
  for (const t of ts) if (idf.has(t)) v.set(t, (v.get(t) || 0) + idf.get(t));
  const norm = Math.hypot(...v.values());
  return new Map([...v].map(([t, x]) => [t, x / norm]));
}
const vectors = labels.map(([k, ts]) => [k, vector(ts)]);
export function classify(text) {
  if (/میرا نمبر کب|میری باری کب/.test(text)) return "track";
  if (/\breal person\b/i.test(text)) return "human";
  if (
    /(?:میری|میرے).*(?:اپائنٹمنٹ|بکنگ).*(?:کہاں|کب)|\b(?:where|when) is my (?:appointment|booking)\b/i.test(
      text,
    )
  )
    return "track";
  const input = vector(words(text));
  const scores = vectors
    .map(([label, v]) => [
      label,
      [...input].reduce((sum, [t, w]) => sum + w * (v.get(t) || 0), 0),
    ])
    .filter(([, score]) => score > 0);
  return scores.sort(
    (a, b) => Number(a[0] === "book") - Number(b[0] === "book") || b[1] - a[1],
  )[0]?.[0];
}
// Common Roman Urdu function words. Two or more mark a message as Roman Urdu.
const romanWords = new Set(
  "mujhe mujhay mjhe hai hain hy kya kab kahan chahiye chahye chaiye karna karni krna kar ka ki ke ko se mein main aap ap apka mera meri hamein milega milegi kitni kitna".split(
    " ",
  ),
);
export const isRoman = (message) =>
  !/[\u0600-\u06ff]/.test(message) &&
  words(message).filter((w) => romanWords.has(w)).length >= 2;
export function speaker(message) {
  const ur = /[\u0600-\u06ff]/.test(message),
    roman = isRoman(message);
  return {
    ur,
    roman,
    say: (en, urdu, romanUrdu = en) => (ur ? urdu : roman ? romanUrdu : en),
  };
}
export async function guidance(message, external) {
  const { ur, roman, say } = speaker(message);
  const result = (answer, extra = {}) => ({
    answer,
    ur,
    roman,
    source: "Local",
    ...extra,
  });
  if (
    /emergency|chest pain|suicid|breath|unconscious|bleeding|ایمرجنسی|سانس|سینے|\bsaans|\bseenay|\bsenay|behosh|khoon/i.test(
      message,
    )
  )
    return result(
      say(
        "Contact local emergency services now (Rescue 1122 in Islamabad). This inbox cannot provide urgent care.",
        "فوراً مقامی ایمرجنسی سروس (ریسکیو 1122) سے رابطہ کریں۔",
        "Foran emergency service (Rescue 1122) se rabta karein. Yeh inbox fori ilaj faraham nahi kar sakta.",
      ),
      { emergency: true },
    );
  if (
    /pain|medicine|diagnos|dose|symptom|treatment|prescri|دوائی|دوا|علاج|درد|بیماری|\bdawai|\bdawa\b|\bdard|\bilaj|\bilaaj|bimari|beemari|\bnuskha/i.test(
      message,
    )
  )
    return result(
      say(
        "I can help with scheduling only. Please consult a qualified clinician.",
        "طبی مشورے کے لیے ڈاکٹر سے رجوع کریں۔",
        "Main sirf appointment mein madad kar sakta hoon. Tibbi mashware ke liye doctor se rujoo karein.",
      ),
    );
  let intent = classify(message),
    source = "Local";
  if (!intent && external) {
    const model = await external(message);
    if (Object.hasOwn(corpus, model)) {
      intent = model;
      source = "External";
    }
  }
  if (intent === "human")
    return result(
      say(
        "Human support requested. Use the staff inbox if connected, or contact reception.",
        "عملے سے رابطے کے لیے استقبالیہ سے رجوع کریں۔",
        "Staff se baat ki darkhwast mil gayi. Reception ya staff inbox se rabta karein.",
      ),
      { handoff: true },
    );
  if (intent === "hours")
    return result(
      say(
        "Open daily 9 am–7 pm PKT. Break 1–2 pm.",
        "روزانہ صبح 9 سے شام 7 بجے تک۔ وقفہ 1 سے 2 بجے تک۔",
        "Clinic rozana subah 9 se shaam 7 baje tak khula hai (PKT). Waqfa 1 se 2 baje.",
      ),
    );
  if (intent === "track")
    return result(
      say(
        "Open Visits to track an appointment, change a time or download a completed invoice.",
        "اپنی ملاقات یا رسید کے لیے Visits کھولیں۔",
        "Appointment track karne, waqt badalne ya raseed ke liye Visits kholein.",
      ),
    );
  return { intent, source, ur, roman };
}
