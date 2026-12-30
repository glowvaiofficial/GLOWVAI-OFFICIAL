// Festivals and special days, by India date. From the 2027 holiday lists of Telangana and Andhra Pradesh. Days that the lists
// disagree on are left out, or worded so that they are true on both days. ADD THE NEXT YEAR HERE each December: the admin
// preview says until when this list goes.
import type { Line } from "./copy";

export interface Occasion {
  date: string; // yyyy-mm-dd
  name: string;
  // The message of the day itself (morning).
  day: Line;
  // The evening before. Absent: nothing is sent the evening before.
  eve?: Line;
  // Celebrated in Andhra Pradesh and Telangana: only for addresses there.
  local?: true;
  // The moon decides the day: the admin preview asks a person to check it.
  moon?: true;
}

const FESTIVE = "/search-filters?q=lipstick";
const FACE = "/search-filters?q=face%20mask";
const SHOP = "/tabs/shop";
const line = (en: Line["en"], te: Line["te"], link: string): Line => ({ en, te, link });
const eveOf = (en: string, te: string): Line => line([`${en} is tomorrow`, "Pick your festive look tonight and keep the morning easy."], [`రేపే ${te}`, "ఈ రాత్రే మీ పండుగ లుక్ ఎంచుకోండి, పొద్దున హాయిగా ఉంటుంది."], FESTIVE);

export const OCCASIONS: readonly Occasion[] = [
  { date: "2027-01-01", name: "New Year", day: line(["Happy New Year 2027", "New year, same lovely you. Start it with a little self care."], ["నూతన సంవత్సర శుభాకాంక్షలు", "కొత్త సంవత్సరాన్ని కొంచెం మీ కోసం టైమ్ తీసుకుని మొదలుపెట్టండి."], SHOP), eve: line(["Last night of 2026", "Party or pyjamas, end the year with a fresh face."], ["2026 చివరి రాత్రి", "పార్టీ అయినా, ఇంట్లో అయినా, ఫ్రెష్ ముఖంతో ముగిద్దాం."], FACE) },
  { date: "2027-01-14", name: "Bhogi", local: true, day: line(["Happy Bhogi", "Out with the old, in with a fresh glow."], ["భోగి శుభాకాంక్షలు", "పాతవి వదిలేద్దాం, కొత్త మెరుపుతో పండుగ మొదలుపెడదాం."], SHOP), eve: eveOf("Bhogi", "భోగి") },
  { date: "2027-01-15", name: "Sankranti", day: line(["Happy Sankranti", "Rangoli outside, glow inside. Have a lovely day with family."], ["సంక్రాంతి శుభాకాంక్షలు", "వాకిట్లో ముగ్గు, ముఖంలో మెరుపు. కుటుంబంతో హాయిగా గడపండి."], SHOP), eve: eveOf("Sankranti", "సంక్రాంతి") },
  { date: "2027-01-16", name: "Kanuma", local: true, day: line(["Happy Kanuma", "Good food, good company, and a little rest for your skin."], ["కనుమ శుభాకాంక్షలు", "మంచి భోజనం, మంచి మనుషులు. చర్మానికీ కొంచెం విశ్రాంతి."], SHOP) },
  { date: "2027-01-26", name: "Republic Day", day: line(["Happy Republic Day", "Going out for the flag hoisting? Do not forget your sunscreen."], ["గణతంత్ర దినోత్సవ శుభాకాంక్షలు", "జెండా వందనానికి వెళ్తున్నారా? సన్‌స్క్రీన్ మర్చిపోకండి."], "/search-filters?q=sunscreen") },
  { date: "2027-02-14", name: "Valentine's Day", day: line(["Love yourself first", "A small gift for the person in the mirror."], ["ముందు మిమ్మల్ని మీరు ప్రేమించండి", "అద్దంలో కనిపించే మనిషికి ఒక చిన్న గిఫ్ట్."], SHOP) },
  { date: "2027-03-06", name: "Maha Shivaratri", day: line(["Maha Shivaratri wishes", "A calm and peaceful day to you and your family."], ["మహా శివరాత్రి శుభాకాంక్షలు", "మీకు, మీ కుటుంబానికి ప్రశాంతమైన రోజు కావాలి."], SHOP) },
  { date: "2027-03-08", name: "Women's Day", day: line(["Happy Women's Day", "Here is to you. Take a little time for yourself today."], ["మహిళా దినోత్సవ శుభాకాంక్షలు", "ఈరోజు మీ కోసం కొంచెం టైమ్ తీసుకోండి."], SHOP) },
  { date: "2027-03-10", name: "Ramzan (Eid)", moon: true, day: line(["Eid Mubarak", "Warm wishes to you and your family from GlowVai."], ["ఈద్ ముబారక్", "మీకు, మీ కుటుంబానికి GlowVai శుభాకాంక్షలు."], SHOP) },
  { date: "2027-03-22", name: "Holi", day: line(["Holi is here", "Oil your skin and hair before the colours come out."], ["హోలీ వచ్చేసింది", "రంగులు ఆడే ముందు చర్మానికి, జుట్టుకి నూనె రాయండి."], "/search-filters?q=oil") },
  { date: "2027-04-07", name: "Ugadi", day: line(["Happy Ugadi", "Sweet, sour and everything in between. Have a bright new year."], ["ఉగాది శుభాకాంక్షలు", "షడ్రుచుల పచ్చడితో కొత్త సంవత్సరం మెరిసిపోవాలి."], SHOP), eve: eveOf("Ugadi", "ఉగాది") },
  { date: "2027-04-15", name: "Sri Rama Navami", day: line(["Sri Rama Navami wishes", "Panakam, vadapappu and a peaceful day to you."], ["శ్రీరామ నవమి శుభాకాంక్షలు", "పానకం, వడపప్పు, ప్రశాంతమైన రోజు మీకు."], SHOP) },
  { date: "2027-05-09", name: "Mother's Day", day: line(["Happy Mother's Day", "Call her first. Then find her something she will love."], ["హ్యాపీ మదర్స్ డే", "ముందు అమ్మకి ఫోన్ చేయండి. తర్వాత ఆమెకి నచ్చేది చూడండి."], SHOP) },
  { date: "2027-05-17", name: "Bakrid (Eid al-Adha)", moon: true, day: line(["Eid al-Adha Mubarak", "Warm wishes to you and your family from GlowVai."], ["బక్రీద్ శుభాకాంక్షలు", "మీకు, మీ కుటుంబానికి GlowVai శుభాకాంక్షలు."], SHOP) },
  { date: "2027-08-01", name: "Friendship Day", day: line(["Happy Friendship Day", "To the friend who tells you when your lipstick is on your teeth."], ["హ్యాపీ ఫ్రెండ్‌షిప్ డే", "పళ్లకి లిప్‌స్టిక్ అంటితే చెప్పే ఫ్రెండ్‌కి థ్యాంక్స్ చెప్పండి."], FESTIVE) },
  { date: "2027-08-02", name: "Bonalu", local: true, day: line(["Happy Bonalu", "A bright and joyful day to you and your family."], ["బోనాల శుభాకాంక్షలు", "మీకు, మీ కుటుంబానికి ఆనందమైన పండుగ."], SHOP) },
  { date: "2027-08-13", name: "Varalakshmi Vratham", local: true, day: line(["Varalakshmi Vratham wishes", "May your home be full of light today."], ["వరలక్ష్మీ వ్రతం శుభాకాంక్షలు", "ఈరోజు మీ ఇల్లు వెలుగుతో నిండాలి."], SHOP), eve: eveOf("Varalakshmi Vratham", "వరలక్ష్మీ వ్రతం") },
  { date: "2027-08-15", name: "Independence Day", day: line(["Happy Independence Day", "Out for the parade? Sunscreen first."], ["స్వాతంత్ర్య దినోత్సవ శుభాకాంక్షలు", "వేడుకలకి వెళ్తున్నారా? ముందు సన్‌స్క్రీన్."], "/search-filters?q=sunscreen") },
  { date: "2027-08-17", name: "Raksha Bandhan", day: line(["Happy Raksha Bandhan", "A rakhi, a sweet, and a gift they will really use."], ["రాఖీ శుభాకాంక్షలు", "రాఖీ, స్వీట్, ఇంకా నిజంగా వాడే ఒక గిఫ్ట్."], SHOP), eve: line(["Raksha Bandhan is tomorrow", "Still thinking about the gift? Have a look tonight."], ["రేపే రాఖీ పండుగ", "గిఫ్ట్ ఇంకా ఆలోచిస్తున్నారా? ఈ రాత్రే చూడండి."], SHOP) },
  { date: "2027-09-04", name: "Vinayaka Chavithi", day: line(["Happy Vinayaka Chavithi", "Modakam, music and a bright smile. Enjoy the day."], ["వినాయక చవితి శుభాకాంక్షలు", "ఉండ్రాళ్లు, పూజ, మంచి చిరునవ్వు. పండుగ బాగా జరుపుకోండి."], SHOP), eve: eveOf("Vinayaka Chavithi", "వినాయక చవితి") },
  { date: "2027-10-07", name: "Bathukamma", local: true, day: line(["Happy Bathukamma", "Flowers, songs and a glow to match."], ["బతుకమ్మ శుభాకాంక్షలు", "పూలు, పాటలు, వాటికి తగ్గ మెరుపు."], FESTIVE), eve: eveOf("Bathukamma", "బతుకమ్మ") },
  { date: "2027-10-09", name: "Dasara", day: line(["Happy Dasara", "New clothes on, smile ready. Have a wonderful day."], ["దసరా శుభాకాంక్షలు", "కొత్త బట్టలు, మంచి చిరునవ్వు. పండుగ బాగా జరుపుకోండి."], FESTIVE), eve: eveOf("Dasara", "దసరా") },
  { date: "2027-10-29", name: "Diwali", day: line(["Happy Diwali", "Lamps, sweets and your own glow. Have a safe and bright day."], ["దీపావళి శుభాకాంక్షలు", "దీపాలు, స్వీట్లు, మీ మెరుపు. జాగ్రత్తగా, ఆనందంగా జరుపుకోండి."], FESTIVE), eve: eveOf("Diwali", "దీపావళి") },
  { date: "2027-11-14", name: "Karthika Purnima", local: true, day: line(["Karthika Purnima wishes", "A peaceful evening of lamps to you."], ["కార్తీక పౌర్ణమి శుభాకాంక్షలు", "దీపాల వెలుగులో ప్రశాంతమైన సాయంత్రం మీకు."], SHOP) },
  { date: "2027-12-25", name: "Christmas", day: line(["Merry Christmas", "Cake, carols and a little sparkle. Enjoy the day."], ["క్రిస్మస్ శుభాకాంక్షలు", "కేక్, పాటలు, కొంచెం మెరుపు. ఆనందంగా గడపండి."], SHOP), eve: line(["Christmas is tomorrow", "Pick your sparkle tonight."], ["రేపే క్రిస్మస్", "ఈ రాత్రే మీ పండుగ లుక్ ఎంచుకోండి."], FESTIVE) },
  { date: "2028-01-01", name: "New Year", day: line(["Happy New Year 2028", "New year, same lovely you. Start it with a little self care."], ["నూతన సంవత్సర శుభాకాంక్షలు", "కొత్త సంవత్సరాన్ని కొంచెం మీ కోసం టైమ్ తీసుకుని మొదలుపెట్టండి."], SHOP), eve: line(["Last night of 2027", "Party or pyjamas, end the year with a fresh face."], ["2027 చివరి రాత్రి", "పార్టీ అయినా, ఇంట్లో అయినా, ఫ్రెష్ ముఖంతో ముగిద్దాం."], FACE) },
];

export const CALENDAR_ENDS: string = OCCASIONS[OCCASIONS.length - 1].date;
