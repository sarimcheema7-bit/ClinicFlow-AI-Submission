// Handwritten regression set. These examples are never used to train the model.
import { classify } from "./guidance.js";
import { compare } from "./planning.js";
const cases = [
  [
    "hours",
    "When do you close on Fridays?",
    "ہفتے کے اوقات بتائیں",
    "clinic shaam ko kab band hota hai",
  ],
  [
    "hours",
    "Are you open at noon?",
    "کلینک کب کھلتا ہے",
    "aap ka lunch break kab hai",
  ],
  [
    "Dentistry",
    "Can I see a dentist this week?",
    "دانتوں کا معائنہ کروانا ہے",
    "mujhe daant ka checkup karwana hai",
  ],
  [
    "Dermatology",
    "I need a skin appointment next week",
    "جلد کے ڈاکٹر کا وقت ملے گا",
    "jild ki appointment chahiye",
  ],
  [
    "Cardiology",
    "Any cardiac specialists on Monday?",
    "دل کے ڈاکٹر سے ملاقات",
    "dil ke doctor se milna hai",
  ],
  [
    "Pediatrics",
    "How much is a pediatrician visit?",
    "بچوں کے ڈاکٹر کی فیس",
    "bachon ke doctor ki fees kya hai",
  ],
  [
    "Eye care",
    "Is an eye exam available?",
    "آنکھوں کا معائنہ",
    "nazar ka checkup karna hai",
  ],
  [
    "General care",
    "Looking for a family physician",
    "جنرل ڈاکٹر کی فیس",
    "aam doctor ki fee kitni hai",
  ],
  [
    "book",
    "Any slots for next Thursday?",
    "میں ملاقات لینا چاہتا ہوں",
    "mujhe kal ka waqt chahiye",
  ],
  [
    "track",
    "I need to move my appointment",
    "مجھے رسید چاہیے",
    "meri booking tabdeel karni hai",
  ],
  [
    "human",
    "Can I speak with someone at reception?",
    "عملہ سے بات کرنی ہے",
    "mujhe insaan se baat karni hai",
  ],
  [
    "track",
    "Where can I get my invoice?",
    "میری بکنگ کہاں ہے",
    "mera token kab ayega",
  ],
  [
    "Dentistry",
    "I need braces fitted",
    "داڑھ کے لیے ڈاکٹر",
    "masooron ke liye doctor chahiye",
  ],
  [
    "human",
    "Transfer me to a receptionist",
    "نمائندہ سے رابطہ",
    "kisi numainda se baat karni hai",
  ],
  [
    "book",
    "Please book the next appointment",
    "اپائنٹمنٹ درکار ہے",
    "kya kal slot milega",
  ],
];
const labels = ["English", "Urdu", "Roman Urdu"];
let total = 0;
console.log(
  "# Reproducible evaluation\n\nRun `npm run evaluate` on Node 24. This measures the local classifier before conversation context, safety routing or external inference. The 45 prompts are handwritten development examples. The original score was 38/45 (84.4%). Vocabulary and tracking rules were tuned after reviewing the errors in [the baseline](BASELINE.md). This repeat measures regression coverage on the same prompts. They do not establish accuracy on patient conversations.\n\n| Language | Correct | Accuracy |\n|---|---:|---:|",
);
const misses = [];
labels.forEach((label, i) => {
  let n = 0;
  for (const [expected, ...texts] of cases) {
    const text = texts[i],
      got = classify(text);
    if (got === expected) n++;
    else misses.push([label, text, expected, got || "Unrecognized"]);
  }
  total += n;
  console.log(
    "| " +
      label +
      " | " +
      n +
      "/" +
      cases.length +
      " | " +
      ((100 * n) / cases.length).toFixed(1) +
      "% |",
  );
});
console.log(
  "| Overall | " +
    total +
    "/" +
    3 * cases.length +
    " | " +
    ((100 * total) / (3 * cases.length)).toFixed(1) +
    "% |",
);
console.log(
  "\n## Review these errors\n\n| Language | Prompt | Expected | Predicted |\n|---|---|---|---|",
);
if (!misses.length) console.log("| All | No errors in this set | — | — |");
for (const row of misses) console.log("| " + row.join(" | ") + " |");
console.log(
  "\n## Staffing experiment\n\nEach scenario starts with two people waiting. Eight more arrive ten minutes apart. Visits last 30 minutes and the first clinician is unavailable for ten minutes. All other clinicians start immediately. These results are projections, with no breaks, cancellations, specialties or shift limits.\n\n| Doctors | Mean wait (min) | 90th percentile (min) | Started within 15 min | Last finish (min) |\n|---:|---:|---:|---:|---:|",
);
for (let doctors = 1; doctors <= 6; doctors++) {
  const s = compare({
    doctors,
    waiting: 2,
    arrivals: 8,
    interval: 10,
    duration: 30,
    delay: 10,
  }).scenario;
  console.log(
    "| " +
      [doctors, s.mean.toFixed(1), s.p90, s.within + "/10", s.end].join(" | ") +
      " |",
  );
}
