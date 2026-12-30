// The words of the automatic messages (lib/shop/nudges). English and Telugu, playful and kind. The rules, checked by
// __tests__/nudges: short enough for a phone's tray, no emoji, no prices, offers, medical promises or anything about the reader
// that GlowVai does not know. Compliments are welcome, but never about a body, a skin colour or a flaw. Each time of day has at least
// 31 lines, so a month brings no line twice (rules.ts deals them out, a different order for every customer).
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
    { en: ["You again, looking this good?", "Every day a little prettier. What is the secret? Is it sunscreen?"], te: ["రోజురోజుకీ ఇంత అందమా?", "ఏంటి సంగతి? రహస్యం మాకూ చెప్పండి. సన్‌స్క్రీనేనా?"], link: find("sunscreen") },
    { en: ["Stop. Who allowed this glow?", "The day has barely started. Save some for the evening."], te: ["ఆగండి, ఇంత మెరుపు ఎవరిచ్చారు?", "ఇంకా పొద్దున్నే. సాయంత్రానికి కూడా కొంచెం ఉంచండి."], link: ROUTINE },
    { en: ["The mirror is blushing", "It saw you first thing this morning. Give it one more look."], te: ["అద్దం సిగ్గుపడుతోంది", "పొద్దున్నే మిమ్మల్ని చూసింది మరి. ఇంకోసారి చూడనివ్వండి."], link: SCAN },
    { en: ["Did you sleep well, gorgeous?", "If not, cold water and a light cream are on your side."], te: ["బాగా నిద్రపట్టిందా?", "పట్టకపోతే చల్లని నీళ్లు, కొంచెం క్రీమ్. మళ్లీ మీరే అందం."], link: find("moisturizer") },
    { en: ["Five more minutes?", "Fine. But then your face wash gets to see you first."], te: ["ఇంకో ఐదు నిమిషాలు పడుకుంటారా?", "సరే. కానీ లేవగానే ముందు ఫేస్ వాష్ దగ్గరికే రావాలి."], link: find("face wash") },
    { en: ["Someone will smile at you today", "Be ready. Clean face, light cream, good mood."], te: ["ఈరోజు ఎవరో మిమ్మల్ని చూసి నవ్వుతారు", "రెడీగా ఉండండి. శుభ్రమైన ముఖం, మంచి మూడ్ చాలు."], link: ROUTINE },
    { en: ["Main character, your scene is next", "A little serum first. Then lights, camera, you."], te: ["ఈరోజు మెయిన్ రోల్ మీదే", "ఎంట్రీకి ముందు కొంచెం సీరమ్. తర్వాత లైట్స్, కెమెరా, మీరు."], link: find("serum") },
    { en: ["Breakfast for you, cream for your skin", "Nobody should start the day hungry."], te: ["మీకు ఇడ్లీ, మీ చర్మానికి క్రీమ్", "పొద్దున్నే ఎవరూ ఆకలితో ఉండకూడదు కదా."], link: find("moisturizer") },
    { en: ["Even messy hair suits you", "Now give your face two minutes of the same love."], te: ["చెదిరిన జుట్టు కూడా మీకు బాగుంటుంది", "ఇప్పుడు ముఖానికి కూడా రెండు నిమిషాలు ప్రేమగా ఇవ్వండి."], link: ROUTINE },
    { en: ["We woke up thinking of you", "Well, mostly of your moisturiser. Did you put it on?"], te: ["పొద్దున్నే మీరే గుర్తొచ్చారు", "అంటే, మీ మాయిశ్చరైజర్ గుర్తొచ్చింది. రాశారా మరి?"], link: find("moisturizer") },
    { en: ["Traffic can wait. Glow cannot", "Two minutes at the mirror first. Then we face the signals."], te: ["ట్రాఫిక్ ఎలాగూ ఉంటుంది", "ముందు అద్దం ముందు రెండు నిమిషాలు. తర్వాత సిగ్నల్ సంగతి చూద్దాం."], link: ROUTINE },
    { en: ["Is that you or the sunrise?", "Hard to tell from here. Wash your face and confuse everyone."], te: ["ఈ వెలుగు సూర్యుడిదా, మీదా?", "ఇక్కడి నుంచి తెలియడం లేదు. ముఖం కడిగి అందరినీ కన్ఫ్యూజ్ చేయండి."], link: find("cleanser") },
    { en: ["Good skin day is loading", "Cleanser, moisturiser, sunscreen. And you are at a hundred."], te: ["గుడ్ స్కిన్ డే లోడ్ అవుతోంది", "క్లెన్సర్, మాయిశ్చరైజర్, సన్‌స్క్రీన్. అంతే, వంద శాతం పూర్తి."], link: ROUTINE },
    { en: ["Smile. It goes with everything", "Add a clean face and you are overdressed."], te: ["నవ్వండి, అన్నింటికీ మ్యాచ్ అవుతుంది", "శుభ్రమైన ముఖం, చిన్న నవ్వు. ఇంకేం మేకప్ కావాలి?"], link: find("cleanser") },
    { en: ["Your serum misses you", "One night apart and it is already writing poetry."], te: ["మీ సీరమ్ మిమ్మల్ని మిస్ అవుతోంది", "ఒక్క రాత్రి దూరానికే కవిత్వం రాసేస్తోంది."], link: find("serum") },
    { en: ["Roll call: where is the glow?", "Say present. A quick skin check will mark you in."], te: ["హాజరు తీసుకుంటున్నాం, మెరుపు ఎక్కడ?", "ప్రెజెంట్ అనండి. ఒక చిన్న స్కిన్ చెక్ చేసేయండి."], link: SCAN },
    { en: ["Not in the mood today?", "That is fine. Wash your face, drink some water, and we try again."], te: ["ఇవాళ మూడ్ బాగాలేదా?", "పర్లేదు. ముఖం కడిగి, నీళ్లు తాగండి. మెల్లగా అన్నీ సర్దుకుంటాయి."], link: ROUTINE },
    { en: ["The sun cannot stop staring", "Can you blame it? Just wear your sunscreen."], te: ["సూర్యుడు మిమ్మల్నే చూస్తున్నాడు", "చూడక ఏం చేస్తాడు? మీరు మాత్రం సన్‌స్క్రీన్ రాయండి."], link: find("sunscreen") },
    { en: ["Walk in like a favourite song", "Fresh face, light cream, and let the room hum along."], te: ["మీరు వస్తే పాట మొదలవ్వాలి", "ఫ్రెష్ ముఖం, కొంచెం క్రీమ్. ఇక ఎంట్రీ ఇవ్వండి."], link: find("moisturizer") },
    { en: ["A new day wants to meet you", "Go fresh. A few pretty things are waiting for you here too."], te: ["కొత్త రోజు మిమ్మల్ని కలవాలట", "ఫ్రెష్‌గా వెళ్లండి. ఇక్కడ కూడా కొన్ని అందమైనవి ఎదురుచూస్తున్నాయి."], link: SHOP },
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
    { en: ["Still this pretty at lunch time?", "Everybody takes a break. Your glow clearly does not."], te: ["మధ్యాహ్నం కూడా ఇంత అందమా?", "అందరూ బ్రేక్ తీసుకుంటారు. మీ మెరుపు మాత్రం తీసుకోదా?"], link: SHOP },
    { en: ["Did you eat?", "Good. And did your skin get anything? Just asking, with love."], te: ["తిన్నారా?", "మంచిది. మరి మీ చర్మానికి ఏమైనా పెట్టారా? ప్రేమగా అడుగుతున్నాం, అంతే."], link: find("moisturizer") },
    { en: ["Meeting soon? One minute first", "A little cream, and nobody needs to know you are sleepy."], te: ["మీటింగ్ ఉందా? ముందు ఒక్క నిమిషం", "కొంచెం క్రీమ్ రాయండి. నిద్ర వస్తోందని ఎవరికీ తెలియక్కర్లేదు."], link: find("moisturizer") },
    { en: ["Sleepy after lunch?", "Splash some water on your face before you go for a third coffee."], te: ["పప్పన్నం తిని నిద్ర వస్తోందా?", "మూడో కాఫీకి ముందు ఒకసారి ముఖం మీద నీళ్లు చల్లి చూడండి."], link: find("cleanser") },
    { en: ["This is your sign", "You were waiting for one, so here it is. Be good to your skin."], te: ["సైన్ కోసం చూస్తున్నారా?", "ఇదిగో వచ్చింది. ఈరోజు మీ చర్మాన్ని బాగా చూసుకోండి."], link: ROUTINE },
    { en: ["There is something on your face", "It is called beauty. Leave it there."], te: ["మీ ముఖం మీద ఏదో ఉంది", "దాన్ని అందం అంటారు. తుడవకండి, అలాగే ఉంచండి."], link: SCAN },
    { en: ["Scrolling again? Caught you", "Since you are here, come and see something pretty."], te: ["ఫోన్ చూస్తూ దొరికిపోయారు", "ఎలాగూ వచ్చారు కదా, కొన్ని అందమైనవి చూసి వెళ్లండి."], link: SHOP },
    { en: ["We are not clingy", "We only think about your skin morning, noon and night."], te: ["మేము అస్సలు విసిగించం", "పొద్దున, మధ్యాహ్నం, రాత్రి మీ చర్మం గుర్తొస్తుంది. అంతే."], link: ROUTINE },
    { en: ["Your selfie camera is bored", "Give it something nice to look at. Time for a skin check?"], te: ["మీ సెల్ఫీ కెమెరాకి బోర్ కొడుతోంది", "ఒకసారి మీ ముఖం చూపించండి. చిన్న స్కిన్ చెక్ చేద్దాం."], link: SCAN },
    { en: ["Breathe in. Breathe out. Glow", "That was the whole message. You are doing fine."], te: ["ఊపిరి తీసుకోండి, వదలండి, మెరవండి", "అంతే, ఇంకేం లేదు. మీరు బాగానే చేస్తున్నారు."], link: ROUTINE },
    { en: ["Half the day gone, charm still full", "How do you do it? Tell us over a serum."], te: ["సగం రోజు అయింది, అందం తగ్గలేదు", "ఎలా సాధ్యం? ఒక సీరమ్ చూస్తూ మాకూ చెప్పండి."], link: find("serum") },
    { en: ["Your moisturiser asked about you", "It feels a little ignored. Go and say hello."], te: ["మాయిశ్చరైజర్ అలిగింది", "మీరు పట్టించుకోవట్లేదట. ఒకసారి పలకరించండి."], link: find("moisturizer") },
    { en: ["Sitting under the AC?", "Cool air can leave skin dry. A little moisturiser helps."], te: ["ఏసీ గదిలో ఉన్నారా?", "చల్లగాలికి చర్మం పొడిబారొచ్చు. కొంచెం మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["Are you a sunscreen?", "Because we would like to have you around every day."], te: ["మీరు సన్‌స్క్రీనా ఏంటి?", "ప్రతిరోజూ మీరు ఉంటేనే బాగుంటుంది."], link: find("sunscreen") },
    { en: ["Rate your day out of ten", "Below seven? Take five quiet minutes for yourself."], te: ["ఈరోజుకి పదికి ఎన్ని మార్కులు?", "ఏడు కంటే తక్కువా? ఐదు నిమిషాలు మీ కోసం తీసుకోండి."], link: ROUTINE },
    { en: ["Gossip from the beauty shelf", "The serums are talking about you. Come and hear it."], te: ["బ్యూటీ షెల్ఫ్‌లో గుసగుసలు", "సీరమ్‌లన్నీ మీ గురించే మాట్లాడుకుంటున్నాయి. వచ్చి వినండి."], link: find("serum") },
    { en: ["Do not frown at that message", "Your forehead did nothing wrong. Relax it and smile."], te: ["ఆ మెసేజ్ చూసి ముఖం చిట్లించకండి", "పాపం నుదురు ఏం చేసింది? ఒక్కసారి నవ్వండి."], link: ROUTINE },
    { en: ["So much beauty in one person?", "Share it around. Tell a friend what you do for your skin."], te: ["ఒక్కరికే ఇంత అందమా?", "కొంచెం పంచండి. మీ స్కిన్‌కేర్ ఏంటో ఒక ఫ్రెండ్‌కి చెప్పండి."], link: ROUTINE },
    { en: ["Just looking? You are welcome", "No crowd, no queue, and nobody following you around the shop."], te: ["ఊరికే చూసినా పర్లేదు", "రద్దీ లేదు, ఏం కావాలి అని ఎవరూ వెంటపడరు. హాయిగా చూడండి."], link: SHOP },
    { en: ["Water, shade, a little cream", "Three small things for the middle of a long day."], te: ["నీళ్లు, నీడ, కొంచెం క్రీమ్", "ఇంత పెద్ద రోజు మధ్యలో ఈ మూడు చిన్నవి చాలు."], link: find("gel moisturizer") },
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
    { en: ["The moon or you? We are confused", "One of you is looking lovely tonight. Maybe both."], te: ["చందమామా, మీరా?", "ఈ రాత్రి ఎవరు ఎక్కువ అందంగా ఉన్నారో తేలడం లేదు."], link: ROUTINE },
    { en: ["Home already? Look at you", "A whole day out and still charming. Now wash it off."], te: ["ఇంటికి వచ్చేశారా?", "రోజంతా తిరిగినా అందం తగ్గలేదు. ఇక ముఖం కడిగేయండి."], link: find("cleanser") },
    { en: ["Tonight is a date with yourself", "A song, a serum, and very good company."], te: ["ఈ రాత్రి మీతో మీకే డేట్", "మంచి పాట, కొంచెం సీరమ్. మీకంటే మంచి తోడు ఎవరు?"], link: find("serum") },
    { en: ["Your pillow is waiting", "It likes you best with a clean face."], te: ["దిండు మీ కోసం ఎదురుచూస్తోంది", "శుభ్రమైన ముఖంతో వస్తే దానికి ఇంకా ఇష్టం."], link: find("cleanser") },
    { en: ["Do not send that text. Cleanse", "Some things from today belong down the drain."], te: ["ఆ మెసేజ్ పంపకండి, ముఖం కడగండి", "ఈరోజు కొన్ని విషయాలు నీళ్లతోనే పోనివ్వండి."], link: find("cleanser") },
    { en: ["A little love for your cheeks", "We mean moisturiser. What were you thinking?"], te: ["బుగ్గలకి కొంచెం ప్రేమ", "మాయిశ్చరైజర్ గురించి చెప్తున్నాం. మీరేమనుకున్నారు?"], link: find("moisturizer") },
    { en: ["Cream first, dreams next", "Soft skin, soft pillow, sweet dreams."], te: ["ముందు క్రీమ్, తర్వాత కలలు", "మెత్తని చర్మం, మెత్తని దిండు, తియ్యని కలలు."], link: find("moisturizer") },
    { en: ["This lovely even when tired?", "We do not know how you do it. Rest well tonight."], te: ["అలసిపోయినా ఇంత అందమా?", "ఎలా సాధ్యమో మాకు తెలియదు. ఈ రాత్రి హాయిగా పడుకోండి."], link: ROUTINE },
    { en: ["One last episode?", "Fine. Cream on before the title song ends."], te: ["ఇంకో ఎపిసోడ్ చూస్తారా?", "సరే, టైటిల్ సాంగ్ అయ్యేలోపు క్రీమ్ రాసేయండి."], link: find("moisturizer") },
    { en: ["Dinner done? Now dessert", "Two drops of serum for your skin. No calories."], te: ["భోజనం అయిందా? ఇక స్వీట్", "మీ చర్మానికి రెండు చుక్కల సీరమ్. కాలరీలు లేవు."], link: find("serum") },
    { en: ["Tell us about your day", "We are listening. So is your face wash."], te: ["ఈరోజు ఎలా గడిచింది?", "మేము వింటున్నాం. మీ ఫేస్ వాష్ కూడా వింటోంది."], link: find("face wash") },
    { en: ["Tomorrow you will say thank you", "For the two minutes you gave your skin tonight."], te: ["రేపు మీరే థ్యాంక్స్ చెప్తారు", "ఈ రాత్రి మీ చర్మానికి ఇచ్చిన రెండు నిమిషాలకి."], link: ROUTINE },
    { en: ["The stars are on duty now", "You have shone enough today. Rest, and let them work."], te: ["ఇక మెరవడం నక్షత్రాల డ్యూటీ", "మీరు ఈరోజు చాలినంత మెరిశారు. ఇప్పుడు హాయిగా రెస్ట్ తీసుకోండి."], link: ROUTINE },
    { en: ["What does your heart want?", "Have a slow look tonight. Pretty things do not mind waiting."], te: ["మీ మనసులో ఏముంది?", "ఈ రాత్రి తీరిగ్గా చూడండి. అందమైనవి ఎదురుచూస్తాయి."], link: SHOP },
    { en: ["Did you miss us?", "We missed you all day. Come and say hello."], te: ["మేము గుర్తొచ్చామా?", "మాకైతే రోజంతా మీరే గుర్తొచ్చారు. ఒకసారి వచ్చి వెళ్లండి."], link: SHOP },
    { en: ["Our heart is missing", "The suspect is charming, and is reading this right now."], te: ["మా మనసు పోయింది", "దొంగ చాలా అందంగా ఉంటారట. ఇప్పుడు ఈ మెసేజ్ చదువుతున్నారట."], link: SHOP },
    { en: ["House rule: no dry elbows", "Body lotion now, compliments later."], te: ["మోచేతులు పొడిగా ఉండకూడదు", "ఇది ఇంటి రూల్. ఇప్పుడు లోషన్, తర్వాత పొగడ్తలు."], link: find("body lotion") },
    { en: ["Same face, one long day later", "See how your skin is doing this evening."], te: ["పొద్దున ముఖం, సాయంత్రం ముఖం", "ఒక రోజంతా గడిచింది. ఇప్పుడు మీ చర్మం ఎలా ఉందో చూడండి."], link: SCAN },
    { en: ["Every amma says the same thing", "Eat well, and wash your face before bed. She is right."], te: ["ప్రతి అమ్మ చెప్పేది ఇదే", "బాగా తినండి, పడుకునే ముందు ముఖం కడగండి. అమ్మ మాటే కరెక్ట్."], link: find("cleanser") },
    { en: ["Enough beauty for one day", "Save the rest for tomorrow. Sleep well, gorgeous."], te: ["ఈరోజుకి ఇంత అందం చాలు", "మిగతాది రేపటికి దాచండి. హాయిగా పడుకోండి."], link: ROUTINE },
  ],
};

// One more a day, in the late afternoon, for customers who opened a message in the last days (rules.ts, extraFor).
export const AFTER_OPENING: readonly Line[] = [
  { en: ["You tapped. We blushed", "Come back in. We kept your place warm."], te: ["మీరు నొక్కారు, మేము సిగ్గుపడ్డాం", "మళ్లీ రండి. మీ చోటు అలాగే ఉంచాం."], link: SHOP },
  { en: ["Is this becoming a thing?", "You open, we smile. We like how this is going."], te: ["ఇది ఎక్కడికి దారి తీస్తుందో?", "మీరు ఓపెన్ చేస్తారు, మేము నవ్వుకుంటాం. బాగుంది కదా."], link: SHOP },
  { en: ["Okay, one more, just for you", "Not everybody gets this one. Have a lovely evening."], te: ["సరే, మీ కోసం ఇంకొకటి", "ఇది అందరికీ వెళ్లదు. మీ సాయంత్రం బాగుండాలి."], link: ROUTINE },
  { en: ["You read our messages. We noticed", "So here is a small hello before the evening."], te: ["మీరు మా మెసేజ్‌లు చదువుతున్నారు కదా", "గమనించాం. అందుకే సాయంత్రానికి ముందు ఒక చిన్న హలో."], link: SHOP },
  { en: ["Tea time. Sit with us?", "You bring the tea. We bring the beauty talk."], te: ["టీ టైమ్, మాతో కూర్చుంటారా?", "టీ మీది, బ్యూటీ కబుర్లు మావి."], link: ROUTINE },
  { en: ["We told the serums about you", "They have been standing straighter since."], te: ["సీరమ్‌లకి మీ గురించి చెప్పాం", "అప్పటి నుంచి నీట్‌గా నిలబడుతున్నాయి."], link: find("serum") },
  { en: ["Our favourite reader", "Do not tell the others."], te: ["మా ఫేవరెట్ మీరే", "మిగతా వాళ్లకి చెప్పకండి."], link: SHOP },
  { en: ["Same time tomorrow?", "We will bring something nice to look at."], te: ["రేపు కూడా ఇదే టైమ్‌కి కలుద్దామా?", "చూడ్డానికి ఏదైనా మంచిది తెస్తాం."], link: SHOP },
  { en: ["You have good taste", "You opened us, after all."], te: ["మీ టేస్ట్ చాలా బాగుంది", "మమ్మల్ని ఓపెన్ చేశారంటేనే తెలుస్తోంది."], link: SHOP },
  { en: ["Four o'clock face is real", "A splash of water and you are back in the game."], te: ["సాయంత్రం అయ్యేసరికి అలసటా?", "ముఖం మీద కొంచెం నీళ్లు చల్లండి. మళ్లీ ఫ్రెష్."], link: find("cleanser") },
  { en: ["We practised this message twice", "You make us a little nervous."], te: ["ఈ మెసేజ్ రెండుసార్లు ప్రాక్టీస్ చేశాం", "మీతో మాట్లాడాలంటే కొంచెం టెన్షన్ మరి."], link: SHOP },
  { en: ["Samosa or skincare?", "Both. Life is short. Wash your hands in between."], te: ["సమోసానా, స్కిన్‌కేరా?", "రెండూ. మధ్యలో చేతులు మాత్రం కడగండి."], link: ROUTINE },
  { en: ["How is our star doing?", "A quick skin check, and back to your evening."], te: ["మా స్టార్ ఎలా ఉన్నారు?", "ఒక చిన్న స్కిన్ చెక్, తర్వాత మీ సాయంత్రం మీది."], link: SCAN },
  { en: ["Your cream says you two are close", "We are happy for you both."], te: ["మీ క్రీమ్ మీ గురించే చెప్తోంది", "మీ ఇద్దరి ఫ్రెండ్‌షిప్ మాకు నచ్చింది."], link: find("moisturizer") },
  { en: ["Almost evening, still you", "Some things get better through the day."], te: ["సాయంత్రం అవుతోంది, మీరు మాత్రం అదే ఫ్రెష్", "కొన్ని రోజంతా బాగుంటాయి. మీలాగా."], link: ROUTINE },
  { en: ["Knock knock. It is us again", "You opened last time, so we thought we would try."], te: ["టక్ టక్, మళ్లీ మేమే", "పోయినసారి తలుపు తీశారు కదా, అందుకే వచ్చాం."], link: SHOP },
  { en: ["A tiny break for a nice person", "Shoulders down, face soft, phone away for a minute."], te: ["మంచి మనిషికి చిన్న బ్రేక్", "భుజాలు వదులు చేసి, ఒక్క నిమిషం కళ్లు మూసుకోండి."], link: ROUTINE },
];

// Sent only when the forecast for the reader's town says so (weather.ts). A few lines each, by day.
export const WEATHER: Readonly<Record<WeatherKind, readonly Line[]>> = {
  rain: [
    { en: ["Rain on the way", "Carry an umbrella, and keep your moisturiser light today."], te: ["వాన వచ్చేలా ఉంది", "గొడుగు పెట్టుకోండి. ఈరోజు లైట్ మాయిశ్చరైజర్ చాలు."], link: find("gel moisturizer") },
    { en: ["Clouds are gathering", "Damp day, light routine. Cleanse well when you get home."], te: ["మబ్బులు పట్టాయి", "తేమ రోజు, లైట్ స్కిన్‌కేర్ చాలు. ఇంటికి రాగానే ముఖం బాగా కడగండి."], link: find("cleanser") },
    { en: ["Rain and you. Perfect weather", "Hot bajji, clean face, light cream. Enjoy it."], te: ["వాన, వేడి బజ్జీ, మీరు", "ఇంకేం కావాలి? లైట్‌గా క్రీమ్ రాసి ఎంజాయ్ చేయండి."], link: find("gel moisturizer") },
    { en: ["Dance in the rain if you like", "Just wash your face when you come back in."], te: ["వానలో తడవాలనిపిస్తోందా?", "సరే. ఇంట్లోకి రాగానే ముఖం మాత్రం కడగండి."], link: find("cleanser") },
  ],
  hot: [
    { en: ["It is a hot one today", "Sunscreen on, water bottle full. Then step out."], te: ["ఈరోజు ఎండ ఎక్కువే", "సన్‌స్క్రీన్ రాసి, నీళ్ల బాటిల్ తీసుకుని బయటికి వెళ్లండి."], link: find("sunscreen") },
    { en: ["The sun is showing off", "Top up your sunscreen and keep the rest of your routine light."], te: ["సూర్యుడు ఈరోజు ఫుల్ ఫామ్‌లో ఉన్నాడు", "సన్‌స్క్రీన్ ఇంకోసారి రాయండి. మిగతా స్కిన్‌కేర్ లైట్‌గా ఉంచండి."], link: find("sunscreen") },
    { en: ["It is hot. Is it because of you?", "Whoever it is, wear sunscreen before you step out."], te: ["ఈ వేడి ఎండదా, మీదా?", "ఎవరిదైనా సరే, బయటికి వెళ్లే ముందు సన్‌స్క్రీన్ రాయండి."], link: find("sunscreen") },
    { en: ["The sun is jealous of you", "It is out in full force today. Sunscreen is your answer."], te: ["సూర్యుడికి మీ మీద అసూయ", "అందుకే ఇవాళ ఇంత ఎండ. సన్‌స్క్రీన్‌తో సమాధానం చెప్పండి."], link: find("sunscreen") },
  ],
  cold: [
    { en: ["Chilly outside", "Cold air can leave skin dry. A richer moisturiser feels good today."], te: ["బయట చలిగా ఉంది", "చలికి చర్మం పొడిబారుతుంది. మంచి మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["Cold wind, soft skin", "Put your moisturiser on before you step out today."], te: ["చలి గాలి, మెత్తటి చర్మం", "ఈరోజు బయటికి వెళ్లే ముందు మాయిశ్చరైజర్ రాయండి."], link: find("moisturizer") },
    { en: ["Cold outside, warm you", "Keep it that way with a cosy layer of moisturiser."], te: ["బయట చలి, మీరు మాత్రం వెచ్చగా", "దుప్పటి మీకు, మాయిశ్చరైజర్ మీ చర్మానికి."], link: find("moisturizer") },
    { en: ["Sweater weather, cream weather", "You get the sweater. Your skin gets the cream."], te: ["స్వెట్టర్ మీకు, క్రీమ్ చర్మానికి", "ఇవాళ చలిగా ఉంది. ఇద్దరూ వెచ్చగా ఉండండి."], link: find("moisturizer") },
  ],
  humid: [
    { en: ["Sticky weather today", "A gel moisturiser and a gentle face wash keep things light."], te: ["ఈరోజు ఉక్కపోతగా ఉంది", "జెల్ మాయిశ్చరైజర్, మంచి ఫేస్ వాష్ ఉంటే హాయిగా ఉంటుంది."], link: find("face wash") },
    { en: ["Feeling the humidity?", "Keep it simple. Cleanse, light moisturiser, sunscreen."], te: ["ఉక్కపోత ఎక్కువగా ఉందా?", "సింపుల్‌గా ఉంచండి. క్లెన్సర్, లైట్ మాయిశ్చరైజర్, సన్‌స్క్రీన్."], link: ROUTINE },
    { en: ["Sticky day? You still look fresh", "A quick face wash keeps it that way."], te: ["ఇంత ఉక్కపోతలోనూ ఫ్రెష్‌గానా?", "ఒకసారి ఫేస్ వాష్ చేస్తే ఇంకా హాయిగా ఉంటుంది."], link: find("face wash") },
    { en: ["The air is heavy. Keep cream light", "A gel moisturiser is the easy friend today."], te: ["గాలి బరువుగా ఉంది, క్రీమ్ లైట్‌గా", "ఇవాళ జెల్ మాయిశ్చరైజర్ చాలు, హాయిగా ఉంటుంది."], link: find("gel moisturizer") },
  ],
};

export const TITLE_MAX = 45;
export const BODY_MAX = 110;

// For a product that came in the last days.
export const NEW_PRODUCT: ProductWords = {
  en: ["Just landed on GlowVai", "{p}. Come and have a look."],
  te: ["GlowVai లో కొత్తగా వచ్చింది", "{p}. వచ్చి ఒకసారి చూడండి."],
};

// About one product that a store near the reader has. {p} is its name; the photo and the product page go with the message.
// A shelf without stock is never asked, so the lipstick lines start by themselves when a store puts lipsticks in.
export type Shelf = "moisturiser" | "serum" | "cleanser" | "sunscreen" | "lipstick" | "eyes" | "hair" | "body" | "perfume";
export type ProductWords = Pick<Line, "en" | "te">;
export const PRODUCT_LINES: Readonly<Record<Shelf | "any", readonly ProductWords[]>> = {
  any: [
    { en: ["This one asked for your number", "{p}. Shall we introduce you two?"], te: ["ఇది మీ నంబర్ అడిగింది", "{p}. ఒకసారి పరిచయం చేయమంటారా?"] },
    { en: ["Someone has a crush on you", "It is {p}. Come and say hi."], te: ["మీ మీద ఒకరికి క్రష్", "ఎవరంటే, {p}. వచ్చి హాయ్ చెప్పండి."] },
    { en: ["We saw this and thought of you", "{p}. Tell us we are wrong."], te: ["ఇది చూడగానే మీరే గుర్తొచ్చారు", "{p}. కాదంటారా?"] },
    { en: ["Your shelf has an empty seat", "{p} would sit there nicely."], te: ["మీ షెల్ఫ్‌లో ఒక సీటు ఖాళీ", "{p} అక్కడ బాగా సెట్ అవుతుంది."] },
    { en: ["Look who is in a store near you", "{p}. Practically neighbours."], te: ["మీ దగ్గరి స్టోర్‌లో ఎవరున్నారో చూడండి", "{p}. ఇక పక్కింటి వాళ్లే."] },
    { en: ["Swipe right on this one", "{p}. Good looks, no late replies."], te: ["దీనికి రైట్ స్వైప్ చేస్తారా?", "{p}. చూడ్డానికి బాగుంటుంది, లేట్ రిప్లై ఇవ్వదు."] },
    { en: ["You two would look good together", "You and {p}. Just saying."], te: ["మీ జోడీ బాగుంటుంది", "మీరు, {p}. ఊరికే చెప్తున్నాం."] },
    { en: ["A small gift, from you to you", "{p}. You do not need a reason."], te: ["మీకు మీరే ఇచ్చుకునే గిఫ్ట్", "{p}. కారణం అక్కర్లేదు."] },
    { en: ["Picture of the day", "{p}. Lovely, but you are lovelier."], te: ["ఈరోజు ఫోటో చూశారా?", "{p}. బాగుంది, కానీ మీ అంత కాదు."] },
    { en: ["Do not open this", "Unless you want to meet {p}. We did warn you."], te: ["ఇది ఓపెన్ చేయకండి", "చేస్తే {p} నచ్చేయొచ్చు. ముందే చెప్పాం."] },
    { en: ["Blind date tonight?", "No need. Here is the photo: {p}."], te: ["పెళ్లిచూపులు కాదు, ఫోటో మాత్రమే", "{p}. నచ్చిందో లేదో చూసి చెప్పండి."] },
    { en: ["It keeps looking at you", "{p}. Look back once."], te: ["ఇది మిమ్మల్నే చూస్తోంది", "{p}. మీరూ ఒకసారి చూడండి."] },
    { en: ["One photo, zero pressure", "{p}. Have a look and tell us what you think."], te: ["ఒక్క ఫోటో చూడండి, చాలు", "{p}. ఎలా ఉందో మీరే చెప్పండి."] },
    { en: ["Your bathroom shelf called", "It is feeling lonely. {p} can help."], te: ["మీ షెల్ఫ్‌కి ఒంటరిగా ఉందట", "{p} తోడుగా ఉంటే బాగుంటుంది."] },
    { en: ["Too pretty to keep to ourselves", "{p}. So we are showing you."], te: ["దాచుకోలేక చూపిస్తున్నాం", "{p}. మీరూ చూడండి."] },
  ],
  moisturiser: [
    { en: ["Hugs come in a jar too", "{p}. For days when skin wants some comfort."], te: ["హగ్స్ డబ్బాలో కూడా దొరుకుతాయి", "{p}. మీ చర్మానికి కొంచెం హాయి."] },
    { en: ["Your cheeks have a request", "{p}, please. They asked nicely."], te: ["మీ బుగ్గలు ఒకటి అడుగుతున్నాయి", "{p} కావాలట. ముద్దుగా అడిగాయి మరి."] },
    { en: ["Soft is a full-time job", "{p} is ready to start today."], te: ["మెత్తదనానికి కూడా డ్యూటీ ఉంటుంది", "{p} ఈరోజే జాయిన్ అవుతానంటోంది."] },
    { en: ["Dry skin? Not on our watch", "Have a look at {p}."], te: ["చర్మం పొడిగా ఉందా? మేమున్నాం", "ఒకసారి {p} చూడండి."] },
    { en: ["Butter on toast, cream on you", "{p}. Breakfast is optional."], te: ["దోశకి వెన్న, మీకు క్రీమ్", "{p}. దోశ మాత్రం మీరే చూసుకోండి."] },
    { en: ["The blanket your face wanted", "{p}. Cosy looks good on you."], te: ["మీ ముఖానికి ఒక దుప్పటి", "{p}. వెచ్చగా ఉండండి."] },
  ],
  serum: [
    { en: ["Two drops of drama", "{p}. The good kind."], te: ["రెండు చుక్కల మ్యాజిక్ ఫీల్", "{p}. రాసి చూస్తే మీకే తెలుస్తుంది."] },
    { en: ["Small bottle, big personality", "{p}. A bit like you."], te: ["చిన్న బాటిల్, పెద్ద పర్సనాలిటీ", "{p}. కొంచెం మీలాగే."] },
    { en: ["The dropper is ready", "{p}. Waiting only for your yes."], te: ["డ్రాపర్ రెడీగా ఉంది", "{p}. మీరు సరే అనడమే ఆలస్యం."] },
    { en: ["Serum tonight, stories tomorrow", "{p}. Meet it slowly, patch test first."], te: ["ఈ సీరమ్‌ని కలిశారా?", "{p}. మెల్లగా పరిచయం చేసుకోండి, ముందు ప్యాచ్ టెస్ట్."] },
    { en: ["Read the label, fall in love", "{p}. Take your time."], te: ["లేబుల్ చదివి ప్రేమలో పడండి", "{p}. తొందరేం లేదు."] },
    { en: ["This one is a slow romance", "{p}. A few drops, every day."], te: ["ఇది మెల్లగా మొదలయ్యే ప్రేమ", "{p}. రోజూ కొన్ని చుక్కలు."] },
  ],
  cleanser: [
    { en: ["Come clean with us", "{p} already knows about yesterday's makeup."], te: ["నిజం చెప్పండి, ముఖం కడిగారా?", "{p} అన్నీ గమనిస్తోంది."] },
    { en: ["Bubbles would like a word", "{p}. One minute of your time."], te: ["నురగ మిమ్మల్ని కలవాలట", "{p}. ఒక్క నిమిషం చాలు."] },
    { en: ["Wash the day away gently", "{p}. The day will not mind."], te: ["రోజంతటినీ మెల్లగా కడిగేయండి", "{p} సాయం చేస్తుంది."] },
    { en: ["Fresh face, who is this?", "Oh, it is you after {p}."], te: ["ఇంత ఫ్రెష్‌గా ఎవరబ్బా?", "ఓ, మీరేనా! {p} చూశారా?"] },
    { en: ["Dust has left the chat", "{p} asked it to go."], te: ["దుమ్ముకి గుడ్ బై", "{p} చెప్పింది వెళ్లిపొమ్మని."] },
    { en: ["Splash, smile, repeat", "{p}. That is the plan."], te: ["నీళ్లు, నవ్వు, మళ్లీ నీళ్లు", "{p}. ఇదే మన ప్లాన్."] },
  ],
  sunscreen: [
    { en: ["Your bodyguard has arrived", "{p}. It stands between you and the sun."], te: ["మీ బాడీగార్డ్ వచ్చేశాడు", "{p}. మీకూ ఎండకూ మధ్య నిలబడుతుంది."] },
    { en: ["Never go out without this one", "{p}. The sun is not that good a friend."], te: ["ఇది లేకుండా బయటికి వెళ్లకండి", "{p}. సూర్యుడు అంత మంచి ఫ్రెండ్ కాదు."] },
    { en: ["Shade in a tube", "{p}. Easier to carry than a tree."], te: ["ట్యూబ్‌లో దొరికే నీడ", "{p}. చెట్టుని మోసుకెళ్లడం కష్టం కదా."] },
    { en: ["Someone wants to protect you", "{p}. Very old-school, very sweet."], te: ["మిమ్మల్ని కాపాడతానంటోంది", "{p}. ఎంత మంచి మనసో."] },
  ],
  lipstick: [
    { en: ["Your lips deserve a headline", "{p}. Say something bold today."], te: ["మీ పెదాలకి ఒక కొత్త రంగు", "{p}. ఈరోజు కొంచెం బోల్డ్‌గా?"] },
    { en: ["Smile. Now imagine it in colour", "{p}. See the shade."], te: ["నవ్వండి. ఇప్పుడు రంగుతో ఊహించండి", "{p}. షేడ్ చూడండి."] },
    { en: ["Coffee cups are getting nervous", "{p} is about to leave its mark."], te: ["కాఫీ కప్పుకి టెన్షన్ మొదలైంది", "{p} గుర్తు వదిలేలా ఉంది."] },
    { en: ["One swipe and they forget their lines", "{p}. Handle with care."], te: ["ఒక్క స్వైప్, అందరూ మాట మర్చిపోతారు", "{p}. జాగ్రత్తగా వాడండి."] },
    { en: ["This shade knows your name", "{p}. Come and check."], te: ["ఈ షేడ్‌కి మీ పేరు తెలుసు", "{p}. వచ్చి చూడండి."] },
    { en: ["Who needs words?", "{p} does the talking."], te: ["మాటలెందుకు?", "{p} అన్నీ చెప్పేస్తుంది."] },
  ],
  eyes: [
    { en: ["Those eyes should come with a warning", "{p}. Now they will."], te: ["ఆ కళ్లకి ఒక వార్నింగ్ బోర్డ్ పెట్టాలి", "{p} తోడైతే ఇంకా కష్టం."] },
    { en: ["Say it with your eyes", "{p} helps with the spelling."], te: ["కళ్లతోనే చెప్పేయండి", "{p} ఉంటే మాటలు అక్కర్లేదు."] },
    { en: ["Eye contact, but dangerous", "{p}. Use your powers kindly."], te: ["ఆ చూపు కొంచెం డేంజర్", "{p}. జాగ్రత్తగా చూడండి."] },
    { en: ["One line changes the story", "{p}. Draw it your way."], te: ["ఒక్క గీత, కథే మారిపోతుంది", "{p}. మీ స్టైల్‌లో గీయండి."] },
  ],
  hair: [
    { en: ["Your hair just asked for a holiday", "{p}. No tickets needed."], te: ["మీ జుట్టు సెలవు అడుగుతోంది", "{p}. టికెట్లు అక్కర్లేదు."] },
    { en: ["Flip it like the ads", "{p}. The slow motion is up to you."], te: ["యాడ్‌లో లాగా జుట్టు ఊపాలా?", "{p}. స్లో మోషన్ మీ ఇష్టం."] },
    { en: ["Good hair, dangerous confidence", "{p}. Ready when you are."], te: ["జుట్టు బాగుంటే ఆ ధీమానే వేరు", "{p}. మీరు రెడీ అంటే చాలు."] },
    { en: ["Your comb is telling stories", "It wants {p} to join in."], te: ["మీ దువ్వెన కథలు చెప్తోంది", "{p} కూడా కావాలంటోంది."] },
  ],
  body: [
    { en: ["The rest of you is jealous", "Your face gets everything. {p} is for the others."], te: ["ముఖానికేనా అన్నీ?", "చేతులు, కాళ్లు అలిగాయి. {p} చూడండి."] },
    { en: ["Elbows sent a petition", "They want {p}. All two of them signed."], te: ["మోచేతులు కంప్లైంట్ ఇచ్చాయి", "{p} కావాలట. రెండూ సంతకం పెట్టాయి."] },
    { en: ["Shower, lotion, superstar", "{p}. In that order."], te: ["స్నానం, లోషన్, సూపర్‌స్టార్", "{p}. ఇదే వరుస."] },
  ],
  perfume: [
    { en: ["Leave the room, stay in the mind", "{p}. Smell the idea."], te: ["మీరు వెళ్లినా పరిమళం ఉండాలి", "{p}. ఒకసారి చూడండి."] },
    { en: ["Who smells this nice?", "Could be you with {p}."], te: ["ఎవరబ్బా ఇంత మంచి వాసన?", "{p} ఉంటే మీరే కావచ్చు."] },
    { en: ["A hello before you say hello", "{p}. It arrives first."], te: ["మీ కంటే ముందే హలో చెప్తుంది", "{p}. ఎంట్రీ దానిదే."] },
  ],
};

// First match wins: a hair serum is for hair, a lip balm has no lines of its own and gets the general ones.
const SHELVES: readonly (readonly [Shelf | null, RegExp])[] = [
  [null, /lip ?(balm|care|butter|mask)|nail|razor|brush|sponge|sanitary|tool/i],
  ["hair", /hair|shampoo|conditioner|scalp/i],
  ["lipstick", /lipstick|lip ?(colou?r|gloss|tint|liner|crayon)/i],
  ["eyes", /kajal|eye ?liner|mascara|kohl|eye ?shadow/i],
  ["sunscreen", /sun ?(screen|block)|\bspf\b/i],
  ["perfume", /perfume|fragrance|body mist|deodorant|eau de|attar/i],
  ["body", /body|hand cream|foot cream/i],
  ["serum", /serum/i],
  ["cleanser", /cleans|face ?wash/i],
  ["moisturiser", /moisturi[sz]|face cream/i],
];

/** Which shelf a product stands on, from its category first and its name second. Null: only the general lines fit. */
export function shelfOf(category: string, name: string): Shelf | null {
  for (const words of [category, name]) {
    const found = SHELVES.find(([, pattern]) => pattern.test(words));
    if (found) return found[0];
  }
  return null;
}

/** The words with the product's name in them. A long name is cut so that the whole text still fits. */
export function withName([title, body]: readonly [string, string], name: string): [title: string, body: string] {
  const room = BODY_MAX - (body.length - "{p}".length);
  return [title, body.replace("{p}", () => (name.length > room ? `${name.slice(0, room - 3).trimEnd()}...` : name))];
}
