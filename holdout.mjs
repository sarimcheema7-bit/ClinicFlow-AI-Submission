import {classify} from "./guidance.js";
const cases = [
["hours","What time does your front desk shut?","شام میں کتنے بجے بند کرتے ہیں؟","jumay ko kitnay bajay tak khula hai"],
["hours","Do you take a lunch break on Saturdays?","دوپہر کا وقفہ کب ہے؟","sunday ki timing bata dein"],
["Dentistry","Who can check my gums?","میرے دانت کا ڈاکٹر کون ہے؟","daanton ki safai karwani hai"],
["Dermatology","Can I speak to a dermatologist about acne?","جلد کے ماہر کا نام بتائیں","skin specialist ki fees bta do"],
["Cardiology","Where is your heart specialist?","ماہر امراض قلب دستیاب ہیں؟","dil ka specialist mile ga"],
["Pediatrics","Need a paediatrician for my toddler","بچے کے لئے ڈاکٹر بتائیں","bachay ko kis doctor ko dikhaun"],
["Eye care","Is an ophthalmologist on duty?","آنکھ کا ڈاکٹر آج آئے گا؟","aankhon ka doctor kis din aata hai"],
["track","Please reschedule my visit to Tuesday","میرا نمبر کب آئے گا؟","apni appointment cancel krni hai"],
["track","Where is my payment receipt?","بل کہاں دیکھوں؟","invoice download kaise karun"],
["book","Reserve a slot for two days from now","پیر کی بکنگ کر دیں","kal subah appointment laga do"],
["human","Let me talk to a real person please","کسی انسان سے بات کرا دیں","reception se rabta karwa do"],
["human","Could a staff member call me back?","ریسپشن سے رابطہ چاہیے","operator se baat karwao"]
];
console.log("# Multilingual regression check\n\nRetest after vocabulary changes. See [first results](HOLDOUT.md) for the original scores. This is an author-designed challenge set, with no independent clinical review. It tests routing only. Re-run with `node holdout.mjs`. After publication, treat it as regression data.\n");
let total=0;
for(const [i,name] of ["English","Urdu","Roman Urdu"].entries()){
 const rows=cases.map(row=>[row[i+1],row[0],classify(row[i+1])||"unclassified"]);
 const score=rows.filter(([,expected,actual])=>expected===actual).length;
 total+=score;
 console.log("## "+name+" — "+score+"/"+rows.length+"\n\n| Request | Expected | Actual |\n|---|---|---|");
 for(const row of rows) console.log("| "+row.join(" | ")+" |");
 console.log();
}
console.log("**Overall "+total+"/36**. Review missed requests with native speakers before expanding the vocabulary. Use a new, independently labelled sample to measure generalization.");
