# Fresh multilingual intent check

Frozen classifier from 5dbd3dc. These fictional prompts were written separately from the original 45 and scored before any further tuning. This is an author-designed challenge set, with no independent clinical review. It tests routing only. To reproduce, run the current holdout.mjs against guidance.js from commit 5dbd3dc. After publication, treat it as regression data.

## English — 9/12

| Request | Expected | Actual |
|---|---|---|
| What time does your front desk shut? | hours | book |
| Do you take a lunch break on Saturdays? | hours | hours |
| Who can check my gums? | Dentistry | Dentistry |
| Can I speak to a dermatologist about acne? | Dermatology | Dermatology |
| Where is your heart specialist? | Cardiology | Cardiology |
| Need a paediatrician for my toddler | Pediatrics | unclassified |
| Is an ophthalmologist on duty? | Eye care | Eye care |
| Please reschedule my visit to Tuesday | track | track |
| Where is my payment receipt? | track | track |
| Reserve a slot for two days from now | book | book |
| Let me talk to a real person please | human | unclassified |
| Could a staff member call me back? | human | human |

## Urdu — 6/12

| Request | Expected | Actual |
|---|---|---|
| شام میں کتنے بجے بند کرتے ہیں؟ | hours | hours |
| دوپہر کا وقفہ کب ہے؟ | hours | unclassified |
| میرے دانت کا ڈاکٹر کون ہے؟ | Dentistry | Dentistry |
| جلد کے ماہر کا نام بتائیں | Dermatology | Dermatology |
| ماہر امراض قلب دستیاب ہیں؟ | Cardiology | Cardiology |
| بچے کے لئے ڈاکٹر بتائیں | Pediatrics | unclassified |
| آنکھ کا ڈاکٹر آج آئے گا؟ | Eye care | Eye care |
| میرا نمبر کب آئے گا؟ | track | unclassified |
| بل کہاں دیکھوں؟ | track | unclassified |
| پیر کی بکنگ کر دیں | book | book |
| کسی انسان سے بات کرا دیں | human | unclassified |
| ریسپشن سے رابطہ چاہیے | human | unclassified |

## Roman Urdu — 11/12

| Request | Expected | Actual |
|---|---|---|
| jumay ko kitnay bajay tak khula hai | hours | unclassified |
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

**Overall 26/36**. Review missed requests with native speakers before expanding the vocabulary. Use a new, independently labelled sample to measure generalization.
