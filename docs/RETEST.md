# Multilingual regression check

Retest after vocabulary changes. See [first results](HOLDOUT.md) for the original scores. This is an author-designed challenge set, with no independent clinical review. It tests routing only. Re-run with `node holdout.mjs`. After publication, treat it as regression data.

## English — 12/12

| Request | Expected | Actual |
|---|---|---|
| What time does your front desk shut? | hours | hours |
| Do you take a lunch break on Saturdays? | hours | hours |
| Who can check my gums? | Dentistry | Dentistry |
| Can I speak to a dermatologist about acne? | Dermatology | Dermatology |
| Where is your heart specialist? | Cardiology | Cardiology |
| Need a paediatrician for my toddler | Pediatrics | Pediatrics |
| Is an ophthalmologist on duty? | Eye care | Eye care |
| Please reschedule my visit to Tuesday | track | track |
| Where is my payment receipt? | track | track |
| Reserve a slot for two days from now | book | book |
| Let me talk to a real person please | human | human |
| Could a staff member call me back? | human | human |

## Urdu — 12/12

| Request | Expected | Actual |
|---|---|---|
| شام میں کتنے بجے بند کرتے ہیں؟ | hours | hours |
| دوپہر کا وقفہ کب ہے؟ | hours | hours |
| میرے دانت کا ڈاکٹر کون ہے؟ | Dentistry | Dentistry |
| جلد کے ماہر کا نام بتائیں | Dermatology | Dermatology |
| ماہر امراض قلب دستیاب ہیں؟ | Cardiology | Cardiology |
| بچے کے لئے ڈاکٹر بتائیں | Pediatrics | Pediatrics |
| آنکھ کا ڈاکٹر آج آئے گا؟ | Eye care | Eye care |
| میرا نمبر کب آئے گا؟ | track | track |
| بل کہاں دیکھوں؟ | track | track |
| پیر کی بکنگ کر دیں | book | book |
| کسی انسان سے بات کرا دیں | human | human |
| ریسپشن سے رابطہ چاہیے | human | human |

## Roman Urdu — 12/12

| Request | Expected | Actual |
|---|---|---|
| jumay ko kitnay bajay tak khula hai | hours | hours |
| sunday ki timing bata dein | hours | hours |
| daanton ki safai karwani hai | Dentistry | Dentistry |
| skin specialist ki fees bta do | Dermatology | Dermatology |
| dil ka specialist mile ga | Cardiology | Cardiology |
| bachay ko kis doctor ko dikhaun | Pediatrics | Pediatrics |
| aankhon ka doctor kis din aata hai | Eye care | Eye care |
| apni appointment cancel krni hai | track | track |
| invoice download kaise karun | track | track |
| kal subah appointment laga do | book | book |
| reception se rabta karwa do | human | human |
| operator se baat karwao | human | human |

**Overall 36/36**. Review missed requests with native speakers before expanding the vocabulary. Use a new, independently labelled sample to measure generalization.
