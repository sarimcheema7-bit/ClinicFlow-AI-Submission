import { requestedDate } from "./dates.js";
import { Doctor, Visit } from "./db.js";
import { day, times, valid } from "./domain.js";
import { guidance, words, speaker } from "./guidance.js";
export { classify } from "./guidance.js";
export async function suggest(message, external, context = {}) {
  const response = await guidance(message, external);
  if (response.answer) return response;
  const { intent, source, ur, roman } = response;
  const { say } = speaker(message);
  const result = (answer, extra = {}) => ({
    answer,
    ur,
    roman,
    source: "Local",
    ...extra,
  });
  const date = requestedDate(message);
  if (!date || date < day() || date > day(30))
    return result(
      say(
        "Please enter a date within the next 30 days as YYYY-MM-DD.",
        "اگلے تیس دنوں کی تاریخ YYYY-MM-DD میں درج کریں۔",
        "Agley 30 din ki tareekh YYYY-MM-DD mein likhein.",
      ),
      { context },
    );
  const doctors = await Doctor.find({ disabled: { $ne: true } })
    .sort({ id: 1 })
    .lean();
  const match = doctors.find((d) =>
    d.name
      .split(" ")
      .slice(1)
      .some((t) => t.length > 2 && words(message).includes(t.toLowerCase())),
  );
  // Follow-up turns ("what about 2026-12-20?") reuse the previous doctor or
  // department when the new message names neither. Only real records are used.
  const known = (d) => doctors.some((x) => x.department === d);
  const remembered =
    !match && (!intent || intent === "book")
      ? doctors.find((d) => d.id === context.doctor) ||
        (known(context.department) && { department: context.department })
      : null;
  const candidates = doctors.filter((d) =>
    match
      ? match.id === d.id
      : remembered?.id !== undefined
        ? remembered.id === d.id
        : (remembered?.department || intent) === d.department,
  );
  const nextContext = {
    department: match?.department || remembered?.department || intent,
    doctor: match?.id ?? remembered?.id,
  };
  if (!candidates.length)
    return result(
      say(
        "Which department would you like? Choose below or include a date as YYYY-MM-DD.",
        "کون سا شعبہ چاہیے؟ نام اور تاریخ لکھیں۔",
        "Kaunsa shoba chahiye? Neeche se chunein ya tareekh YYYY-MM-DD mein likhein.",
      ),
      { departments: [...new Set(doctors.map((d) => d.department))] },
    );
  const taken = await Visit.find({ date, active: true }, "doctor time").lean();
  const choices = candidates
    .map((d) => ({
      doctor: d.id,
      provider: d.name,
      date,
      fee: d.fee,
      slots: times
        .filter(
          (t) =>
            valid(date, t) &&
            !d.off.includes(date) &&
            !taken.some((v) => v.doctor === d.id && v.time === t),
        )
        .slice(0, 4),
    }))
    .filter((d) => d.slots.length)
    .sort((a, b) => a.slots[0].localeCompare(b.slots[0]) || a.fee - b.fee);
  const first = choices[0];
  if (!first)
    return result(
      say(
        "No opening on that date. Try another day in the next 30 days.",
        "اس تاریخ پر وقت دستیاب نہیں ہے۔ کوئی اور دن منتخب کریں۔",
        "Is tareekh par koi waqt khali nahi. Agle 30 din mein koi aur din chunein.",
      ),
      { context: nextContext },
    );
  return result(
    say("Earliest opening", "پہلا دستیاب وقت", "Sab se pehla khali waqt") +
      " · " +
      first.provider +
      " · " +
      date +
      " · PKR " +
      first.fee +
      " · " +
      first.slots.join(", ") +
      " PKT",
    { choices, source, context: nextContext },
  );
}
