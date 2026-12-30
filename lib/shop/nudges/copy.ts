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

const find = (words: string) => `/search-filters?q=${encodeURIComponent(words)}`;
const SCAN = "/tabs/scan";
const SHOP = "/tabs/shop";
const ROUTINE = "/routine";

export const DAILY: Readonly<Record<Slot, readonly Line[]>> = {
  morning: [
    { en: ["Good morning, glow getter", "Cleanser, moisturiser, sunscreen. Three steps and you are ready to shine."], te: ["శుభోదయం! ముఖం మెరవాలి కదా", "క్లెన్సర్, మాయిశ్చరైజర్, సన్‌స్క్రీన్. మూడే స్టెప్పులు, రోజంతా ఫ్రెష్."], link: ROUTINE },
    { en: ["Sunscreen first, selfies later", "The sun never takes a day off. Your SPF should not either."], te: ["సెల్ఫీ తర్వాత, సన్‌స్క్రీన్ ముందు", "సూర్యుడికి సెలవు లేదు. మీ సన్‌స్క్రీన్‌కి కూడా వద్దు."], link: find("sunscreen") },
    { en: ["Your mirror says hi", "Give it two minutes of skincare before the day gets busy."], te: ["అద్దం మిమ్మల్ని పిలుస్తోంది", "రోజు బిజీ అయ్యేలోపు రెండు నిమిషాలు చర్మానికి ఇవ్వండి."], link: ROUTINE },
    { en: ["Tea is ready. Is your skin?", "A gentle face wash wakes you up almost as well as chai."], te: ["టీ రెడీ. మరి మీ చర్మం?", "ఫేస్ వాష్ కూడా చాయ్ లాగే ఫ్రెష్‌గా లేపుతుంది."], link: find("face wash") },
    { en: ["Lips feeling dry?", "Keep a lip balm in your bag today. Future you will say thanks."], te: ["పెదాలు పొడిబారాయా?", "ఈరోజు బ్యాగ్‌లో లిప్ బామ్ పెట్టుకోండి. తర్వాత మీరే థ్యాంక్స్ చెప్తారు."], link: find("lip balm") },
    { en: ["Good hair day, loading", "Pick a shampoo that suits you and let your hair do the talking."], te: ["జుట్టు బాగుంటే రోజు బాగుంటుంది", "మీ జుట్టుకి సరిపోయే షాంపూ ఒకసారి చూడండి."], link: find("shampoo") },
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
    { en: ["Hands work hard too", "When did they last get some cream? Today is a good day."], te: ["చేతులు కూడా కష్టపడతాయి", "వాటికి చివరిసారి క్రీమ్ ఎప్పుడు రాశారు? ఈరోజు రాయండి."], link: find("hand cream") },
    { en: ["Weekend mood, any day", "A face mask makes an ordinary day feel like a small holiday."], te: ["మామూలు రోజే, కానీ ఫేస్ మాస్క్ ఉంటే", "చిన్న సెలవు తీసుకున్నట్టే ఉంటుంది. ఒకటి చూడండి."], link: find("face mask") },
    { en: ["Which serum is for you?", "Vitamin C, niacinamide, hyaluronic acid. Read, compare, pick one."], te: ["మీకు ఏ సీరమ్ సరిపోతుంది?", "విటమిన్ C, నియాసినమైడ్, హైలురోనిక్. చూసి, పోల్చి, ఎంచుకోండి."], link: find("serum") },
    { en: ["Kajal on the run?", "Let us find one that you will love."], te: ["కాజల్ జారిపోతోందా?", "మీకు నచ్చే కాజల్ ఒకటి వెతుకుదాం."], link: find("kajal") },
    { en: ["Perfume says hello first", "It reaches the room before you do. Choose a good one."], te: ["మీ కంటే ముందు మీ పర్ఫ్యూమ్ వస్తుంది", "అందుకే మీకు నచ్చింది జాగ్రత్తగా ఎంచుకోండి."], link: find("perfume") },
    { en: ["Two minutes for a skin check", "Good light, clean face, one photo. See how your skin is doing."], te: ["రెండు నిమిషాల స్కిన్ చెక్", "మంచి వెలుతురు, శుభ్రమైన ముఖం, ఒక ఫోటో. మీ చర్మం ఎలా ఉందో చూడండి."], link: SCAN },
    { en: ["Running low on something?", "Check your face wash and shampoo before they run out on you."], te: ["ఏదైనా అయిపోతోందా?", "ఫేస్ వాష్, షాంపూ అయిపోయేలోపే ఒకసారి చూసుకోండి."], link: SHOP },
  ],
  evening: [
    { en: ["The day is done. Wash it off", "Dust, sweat, sunscreen. Let a cleanser say the goodbyes."], te: ["రోజు అయిపోయింది, ముఖం కడిగేయండి", "దుమ్ము, చెమట, సన్‌స్క్రీన్. అన్నింటికీ క్లెన్సర్ బై చెప్తుంది."], link: find("cleanser") },
    { en: ["Never sleep in makeup", "Your pillow did not sign up for that. Cleanse first."], te: ["మేకప్‌తో నిద్రపోకండి", "మీ దిండుకి మేకప్ వద్దు. ముందు ముఖం శుభ్రం చేయండి."], link: find("makeup remover") },
    { en: ["It is night cream o'clock", "A little care now, then a good night's sleep."], te: ["నైట్ క్రీమ్ టైమ్ అయింది", "కొంచెం క్రీమ్ రాసి హాయిగా నిద్రపోండి."], link: find("night cream") },
    { en: ["Oil your hair tonight?", "Ammamma was right all along. Pick a good hair oil."], te: ["ఈరోజు తలకి నూనె పెడదామా?", "అమ్మమ్మ చెప్పింది నిజమే. మంచి హెయిర్ ఆయిల్ చూడండి."], link: find("hair oil") },
    { en: ["You did well today", "Now two quiet minutes for your skin."], te: ["ఈరోజు బాగా కష్టపడ్డారు", "ఇప్పుడు రెండు నిమిషాలు మీ చర్మం కోసం."], link: ROUTINE },
    { en: ["Your feet carried you all day", "Say thank you with a little cream."], te: ["రోజంతా నడిపించింది పాదాలే", "వాటికి కొంచెం క్రీమ్ రాసి థ్యాంక్స్ చెప్పండి."], link: find("foot cream") },
    { en: ["Put the phone down. Almost", "First pick something nice for tomorrow, then sleep well."], te: ["ఫోన్ పక్కన పెట్టే ముందు ఒక్క నిమిషం", "రేపటి కోసం ఏదైనా మంచిది చూసి, హాయిగా నిద్రపోండి."], link: SHOP },
    { en: ["How did your skin feel today?", "Take a calm evening skin check and see how it is doing."], te: ["ఈరోజు మీ చర్మం ఎలా అనిపించింది?", "సాయంత్రం ఒక స్కిన్ చెక్ చేసి చూడండి."], link: SCAN },
    { en: ["Tomorrow's outfit, which lipstick?", "Choose the shade tonight and save five minutes in the morning."], te: ["రేపటి డ్రెస్‌కి ఏ లిప్‌స్టిక్?", "ఈ రాత్రే షేడ్ ఎంచుకోండి, పొద్దున ఐదు నిమిషాలు ఆదా."], link: find("lipstick") },
    { en: ["Body lotion, anyone?", "Right after a shower is a good time. Your elbows agree."], te: ["బాడీ లోషన్ రాశారా?", "స్నానం తర్వాత రాస్తే బాగుంటుంది. మోచేతులూ ఒప్పుకుంటాయి."], link: find("body lotion") },
    { en: ["A little time for you", "Slow music, clean face, favourite serum. You earned it."], te: ["కొంచెం సేపు మీ కోసం", "మెల్లని పాట, శుభ్రమైన ముఖం, ఇష్టమైన సీరమ్. ఇంకేం కావాలి?"], link: find("serum") },
  ],
};

// Sent only when the forecast for the reader's town says so (weather.ts). Two lines each, by day.
export const WEATHER: Readonly<Record<WeatherKind, readonly Line[]>> = {
  rain: [
    { en: ["Rain on the way", "Carry an umbrella, and keep your moisturiser light today."], te: ["వాన వచ్చేలా ఉంది", "గొడుగు పెట్టుకోండి. ఈరోజు లైట్ మాయిశ్చరైజర్ చాలు."], link: find("gel moisturizer") },
    { en: ["Clouds are gathering", "Frizzy hair weather. A hair serum is a good friend today."], te: ["మబ్బులు పట్టాయి", "ఈ వాతావరణంలో జుట్టు చెదురుతుంది. హెయిర్ సీరమ్ ఒకటి చూడండి."], link: find("hair serum") },
  ],
  hot: [
    { en: ["It is a hot one today", "Sunscreen on, water bottle full. Then step out."], te: ["ఈరోజు ఎండ ఎక్కువే", "సన్‌స్క్రీన్ రాసి, నీళ్ల బాటిల్ తీసుకుని బయటికి వెళ్లండి."], link: find("sunscreen") },
    { en: ["The sun is showing off", "Top up your sunscreen and keep the rest of your routine light."], te: ["సూర్యుడు ఈరోజు ఫుల్ ఫామ్‌లో ఉన్నాడు", "సన్‌స్క్రీన్ ఇంకోసారి రాయండి. మిగతా స్కిన్‌కేర్ లైట్‌గా ఉంచండి."], link: find("sunscreen") },
  ],
  cold: [
    { en: ["Chilly outside", "Cold air can leave skin dry. A richer moisturiser feels good today."], te: ["బయట చలిగా ఉంది", "చలికి చర్మం పొడిబారుతుంది. మంచి మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["Cold wind, soft lips", "Keep a lip balm close today."], te: ["చలి గాలి, మెత్తటి పెదాలు", "ఈరోజు లిప్ బామ్ దగ్గర పెట్టుకోండి."], link: find("lip balm") },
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
