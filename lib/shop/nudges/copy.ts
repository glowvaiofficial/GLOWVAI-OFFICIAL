// The words of the automatic messages (lib/shop/nudges). English and Telugu, playful and kind. The rules, checked by
// __tests__/nudges: short enough for a phone's tray, no emoji, no prices, offers, medical promises or anything about the reader
// that GlowVai does not know. Every pool has an odd number of lines, so each line comes round in both languages.
export type Slot = "morning" | "noon" | "evening";
export const SLOTS: readonly Slot[] = ["morning", "noon", "evening"];
export type Lang = "en" | "te";
export type WeatherKind = "rain" | "hot" | "cold" | "humid";

export interface Line {
  en: readonly [title: string, body: string];
  te: readonly [title: string, body: string];
  // A page of the app (src/features/notifications/notificationLink.ts there).
  link: string;
}

// Searches only for shelves that stores really have. On 30 Dec 2026 lipstick, shampoo, lip balm, kajal, perfume, hair oil, hair serum
// and makeup remover opened a page of sold out products, so no message leads there. Look at the page in the app before adding one.
export const STOCKED = ["sunscreen", "face wash", "cleanser", "moisturizer", "gel moisturizer", "serum", "body lotion"] as const;
const find = (words: (typeof STOCKED)[number]) => `/search-filters?q=${encodeURIComponent(words)}`;
const SCAN = "/tabs/scan";
const SHOP = "/tabs/shop";
const ROUTINE = "/routine";

export const DAILY: Readonly<Record<Slot, readonly Line[]>> = {
  morning: [
    { en: ["Good morning, glow getter", "Cleanser, moisturiser, sunscreen. Three steps and you are ready to shine."], te: ["శుభోదయం! ముఖం మెరవాలి కదా", "క్లెన్సర్, మాయిశ్చరైజర్, సన్‌స్క్రీన్. మూడే స్టెప్పులు, రోజంతా ఫ్రెష్."], link: ROUTINE },
    { en: ["Sunscreen first, selfies later", "The sun never takes a day off. Your SPF should not either."], te: ["సెల్ఫీ తర్వాత, సన్‌స్క్రీన్ ముందు", "సూర్యుడికి సెలవు లేదు. మీ సన్‌స్క్రీన్‌కి కూడా వద్దు."], link: find("sunscreen") },
    { en: ["Your mirror says hi", "Give it two minutes of skincare before the day gets busy."], te: ["అద్దం మిమ్మల్ని పిలుస్తోంది", "రోజు బిజీ అయ్యేలోపు రెండు నిమిషాలు చర్మానికి ఇవ్వండి."], link: ROUTINE },
    { en: ["Tea is ready. Is your skin?", "A gentle face wash wakes you up almost as well as chai."], te: ["టీ రెడీ. మరి మీ చర్మం?", "ఫేస్ వాష్ కూడా చాయ్ లాగే ఫ్రెష్‌గా లేపుతుంది."], link: find("face wash") },
    { en: ["Wash your face like you mean it", "One gentle minute with a cleanser. Then the day can begin."], te: ["ముఖం కడగడానికి ఒక్క నిమిషం", "క్లెన్సర్‌తో మెల్లగా ఒక నిమిషం. తర్వాత రోజు మొదలుపెట్టండి."], link: find("cleanser") },
    { en: ["Dress up your skin first", "Clothes come second. A light moisturiser goes on before everything."], te: ["ముందు చర్మం, తర్వాత డ్రెస్", "అన్నింటికంటే ముందు లైట్ మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["How is your skin today?", "Take a quick skin check and see what it is asking for."], te: ["ఈరోజు మీ చర్మం ఎలా ఉంది?", "ఒక చిన్న స్కిన్ చెక్ చేసి, దానికి ఏం కావాలో చూడండి."], link: SCAN },
    { en: ["Small steps, big glow", "Skincare likes people who show up every day. Start with today."], te: ["చిన్న అడుగులు, మంచి మెరుపు", "స్కిన్‌కేర్‌కి రోజూ కొంచెం టైమ్ చాలు. ఈరోజుతో మొదలుపెట్టండి."], link: ROUTINE },
    { en: ["Do not skip the moisturiser", "Even oily skin likes a light one. Find yours."], te: ["మాయిశ్చరైజర్ మర్చిపోకండి", "ఆయిలీ స్కిన్‌కి కూడా లైట్ మాయిశ్చరైజర్ బాగుంటుంది. మీది చూడండి."], link: find("moisturizer") },
    { en: ["One minute before you step out", "A dab of serum, a little sunscreen, and you are set."], te: ["బయటికి వెళ్లే ముందు ఒక్క నిమిషం", "కొంచెం సీరమ్, కొంచెం సన్‌స్క్రీన్. అంతే, మీరు రెడీ."], link: find("serum") },
    { en: ["New day, fresh face", "Start clean, stay light, and wear your sunscreen."], te: ["కొత్త రోజు, ఫ్రెష్ ముఖం", "శుభ్రంగా మొదలుపెట్టండి, సన్‌స్క్రీన్ మర్చిపోకండి."], link: ROUTINE },
  ],
  noon: [
    { en: ["Lunch done? Sunscreen, round two", "It wears off by the afternoon. A quick top-up helps."], te: ["భోజనం అయిందా? సన్‌స్క్రీన్ రౌండ్ టూ", "మధ్యాహ్నానికి సన్‌స్క్రీన్ తగ్గిపోతుంది. ఇంకోసారి రాయండి."], link: find("sunscreen") },
    { en: ["Afternoon shine check", "Brighter than the tube light? A gentle face wash can help."], te: ["ముఖం ట్యూబ్‌లైట్‌లా మెరుస్తోందా?", "ఆయిల్ ఎక్కువైతే ఒక మంచి ఫేస్ వాష్ చూడండి."], link: find("face wash") },
    { en: ["Drink some water. Yes, now", "Done? Now come and browse something nice for your skin."], te: ["నీళ్లు తాగారా? ఇప్పుడే తాగండి", "తాగాక, మీ చర్మానికి ఏదైనా మంచిది చూద్దాం."], link: SHOP },
    { en: ["Five minute beauty break", "Work can wait a little. See what is on the shelf."], te: ["ఐదు నిమిషాల బ్యూటీ బ్రేక్", "పని కొంచెం ఆగుతుంది. షెల్ఫ్‌లో ఏముందో చూడండి."], link: SHOP },
    { en: ["Hands work hard too", "Whatever cream you use on your face, share a little with them."], te: ["చేతులు కూడా కష్టపడతాయి", "ముఖానికి రాసే క్రీమ్ కొంచెం వాటికి కూడా ఇవ్వండి."], link: find("moisturizer") },
    { en: ["A small holiday at your desk", "Close your eyes, breathe slowly, and relax your face for a minute."], te: ["కుర్చీలోనే చిన్న సెలవు", "కళ్లు మూసుకుని, మెల్లగా ఊపిరి తీసుకుని, ఒక నిమిషం ముఖాన్ని రిలాక్స్ చేయండి."], link: ROUTINE },
    { en: ["Which serum is for you?", "Vitamin C, niacinamide, hyaluronic acid. Read, compare, pick one."], te: ["మీకు ఏ సీరమ్ సరిపోతుంది?", "విటమిన్ C, నియాసినమైడ్, హైలురోనిక్. చూసి, పోల్చి, ఎంచుకోండి."], link: find("serum") },
    { en: ["Hands off your face", "It has been a long morning and your hands know it. Wash them first."], te: ["ముఖాన్ని ముట్టుకోకండి", "పొద్దున్నుంచి చేతులు ఎన్నో ముట్టుకున్నాయి. ముందు వాటిని కడగండి."], link: ROUTINE },
    { en: ["New product? Patch test first", "Try it on a small area before your face. We show you how."], te: ["కొత్త ప్రొడక్టా? ముందు ప్యాచ్ టెస్ట్", "ముఖానికి రాసే ముందు చిన్న చోట రాసి చూడండి. ఎలాగో మేము చెప్తాం."], link: ROUTINE },
    { en: ["Two minutes for a skin check", "Good light, clean face, one photo. See how your skin is doing."], te: ["రెండు నిమిషాల స్కిన్ చెక్", "మంచి వెలుతురు, శుభ్రమైన ముఖం, ఒక ఫోటో. మీ చర్మం ఎలా ఉందో చూడండి."], link: SCAN },
    { en: ["Running low on something?", "Check your face wash and moisturiser before they run out on you."], te: ["ఏదైనా అయిపోతోందా?", "ఫేస్ వాష్, మాయిశ్చరైజర్ అయిపోయేలోపే ఒకసారి చూసుకోండి."], link: SHOP },
  ],
  evening: [
    { en: ["The day is done. Wash it off", "Dust, sweat, sunscreen. Let a cleanser say the goodbyes."], te: ["రోజు అయిపోయింది, ముఖం కడిగేయండి", "దుమ్ము, చెమట, సన్‌స్క్రీన్. అన్నింటికీ క్లెన్సర్ బై చెప్తుంది."], link: find("cleanser") },
    { en: ["Never sleep in makeup", "Your pillow did not sign up for that. Cleanse first."], te: ["మేకప్‌తో నిద్రపోకండి", "మీ దిండుకి మేకప్ వద్దు. ముందు ముఖం శుభ్రం చేయండి."], link: find("cleanser") },
    { en: ["It is moisturiser o'clock", "A little care now, then a good night's sleep."], te: ["మాయిశ్చరైజర్ టైమ్ అయింది", "కొంచెం క్రీమ్ రాసి హాయిగా నిద్రపోండి."], link: find("moisturizer") },
    { en: ["Ammamma was right", "Sleep early, drink water, wash your face. Skincare the old way."], te: ["అమ్మమ్మ చెప్పింది నిజమే", "త్వరగా పడుకోండి, నీళ్లు తాగండి, ముఖం కడగండి. పాత పద్ధతే మంచి స్కిన్‌కేర్."], link: ROUTINE },
    { en: ["You did well today", "Now two quiet minutes for your skin."], te: ["ఈరోజు బాగా కష్టపడ్డారు", "ఇప్పుడు రెండు నిమిషాలు మీ చర్మం కోసం."], link: ROUTINE },
    { en: ["Your feet carried you all day", "Say thank you with a little lotion."], te: ["రోజంతా నడిపించింది పాదాలే", "వాటికి కొంచెం లోషన్ రాసి థ్యాంక్స్ చెప్పండి."], link: find("body lotion") },
    { en: ["Put the phone down. Almost", "First pick something nice for tomorrow, then sleep well."], te: ["ఫోన్ పక్కన పెట్టే ముందు ఒక్క నిమిషం", "రేపటి కోసం ఏదైనా మంచిది చూసి, హాయిగా నిద్రపోండి."], link: SHOP },
    { en: ["How did your skin feel today?", "Take a calm evening skin check and see how it is doing."], te: ["ఈరోజు మీ చర్మం ఎలా అనిపించింది?", "సాయంత్రం ఒక స్కిన్ చెక్ చేసి చూడండి."], link: SCAN },
    { en: ["Which goes first tonight?", "Cleanser, serum, moisturiser. The order matters, and we have it ready."], te: ["ఈ రాత్రి ముందు ఏది రాయాలి?", "క్లెన్సర్, సీరమ్, మాయిశ్చరైజర్. ఏది తర్వాత ఏదో చూడండి."], link: ROUTINE },
    { en: ["Body lotion, anyone?", "Right after a shower is a good time. Your elbows agree."], te: ["బాడీ లోషన్ రాశారా?", "స్నానం తర్వాత రాస్తే బాగుంటుంది. మోచేతులూ ఒప్పుకుంటాయి."], link: find("body lotion") },
    { en: ["A little time for you", "Slow music, clean face, favourite serum. You earned it."], te: ["కొంచెం సేపు మీ కోసం", "మెల్లని పాట, శుభ్రమైన ముఖం, ఇష్టమైన సీరమ్. ఇంకేం కావాలి?"], link: find("serum") },
  ],
};

// Sent only when the forecast for the reader's town says so (weather.ts). Two lines each, by day.
export const WEATHER: Readonly<Record<WeatherKind, readonly Line[]>> = {
  rain: [
    { en: ["Rain on the way", "Carry an umbrella, and keep your moisturiser light today."], te: ["వాన వచ్చేలా ఉంది", "గొడుగు పెట్టుకోండి. ఈరోజు లైట్ మాయిశ్చరైజర్ చాలు."], link: find("gel moisturizer") },
    { en: ["Clouds are gathering", "Damp day, light routine. Cleanse well when you get home."], te: ["మబ్బులు పట్టాయి", "తేమ రోజు, లైట్ స్కిన్‌కేర్ చాలు. ఇంటికి రాగానే ముఖం బాగా కడగండి."], link: find("cleanser") },
  ],
  hot: [
    { en: ["It is a hot one today", "Sunscreen on, water bottle full. Then step out."], te: ["ఈరోజు ఎండ ఎక్కువే", "సన్‌స్క్రీన్ రాసి, నీళ్ల బాటిల్ తీసుకుని బయటికి వెళ్లండి."], link: find("sunscreen") },
    { en: ["The sun is showing off", "Top up your sunscreen and keep the rest of your routine light."], te: ["సూర్యుడు ఈరోజు ఫుల్ ఫామ్‌లో ఉన్నాడు", "సన్‌స్క్రీన్ ఇంకోసారి రాయండి. మిగతా స్కిన్‌కేర్ లైట్‌గా ఉంచండి."], link: find("sunscreen") },
  ],
  cold: [
    { en: ["Chilly outside", "Cold air can leave skin dry. A richer moisturiser feels good today."], te: ["బయట చలిగా ఉంది", "చలికి చర్మం పొడిబారుతుంది. మంచి మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["Cold wind, soft skin", "Put your moisturiser on before you step out today."], te: ["చలి గాలి, మెత్తటి చర్మం", "ఈరోజు బయటికి వెళ్లే ముందు మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
  ],
  humid: [
    { en: ["Sticky weather today", "A gel moisturiser and a gentle face wash keep things light."], te: ["ఈరోజు ఉక్కపోతగా ఉంది", "జెల్ మాయిశ్చరైజర్, మంచి ఫేస్ వాష్ ఉంటే హాయిగా ఉంటుంది."], link: find("face wash") },
    { en: ["Feeling the humidity?", "Keep it simple. Cleanse, light moisturiser, sunscreen."], te: ["ఉక్కపోత ఎక్కువగా ఉందా?", "సింపుల్‌గా ఉంచండి. క్లెన్సర్, లైట్ మాయిశ్చరైజర్, సన్‌స్క్రీన్."], link: ROUTINE },
  ],
};

export const TITLE_MAX = 45;
export const BODY_MAX = 110;

// A new product's own name and picture, nothing else claimed.
export function newProductsLine(name: string): Line {
  const short = name.length > 60 ? `${name.slice(0, 57).trimEnd()}...` : name;
  return {
    en: ["Just landed on GlowVai", `${short} and more. Come and see.`],
    te: ["GlowVai లో కొత్తగా వచ్చాయి", `${short}, ఇంకా మరిన్ని. వచ్చి చూడండి.`],
    link: "",
  };
}
