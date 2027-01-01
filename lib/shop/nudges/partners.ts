// The one message a day for stores and for riders who are online: the words and the rules. Pure; run.ts sends them.
// Every line says something the store or rider app really does (their training guides). No emoji, no amounts, no promise of
// orders or money. Thirty lines each, dealt so that a month brings no line twice.
import { dayNumber, dealt, istMinutes, numberFrom } from "./rules";
import type { Lang, Line } from "./copy";

export type Partner = "stores" | "riders";
export const PARTNERS: readonly Partner[] = ["stores", "riders"];
export type PartnerLine = Omit<Line, "link">;

export const PARTNER_LINES: Readonly<Record<Partner, readonly PartnerLine[]>> = {
  stores: [
    { en: ["Good morning, store open?", "Check that Home says Online. Orders come only to stores that are on."], te: ["శుభోదయం! స్టోర్ ఓపెనేనా?", "Home లో Online అని ఉందా చూడండి. ఆన్‌లో ఉన్న స్టోర్లకే ఆర్డర్లు వస్తాయి."] },
    { en: ["Two minutes with your shelf", "Count the products that moved and correct the numbers in Count stock."], te: ["షెల్ఫ్‌కి రెండు నిమిషాలు", "అమ్ముడైనవి లెక్కపెట్టి, Count stock లో సంఖ్యలు సరిచేయండి."] },
    { en: ["Sold one at the counter?", "Lower its number in the app too, so nobody orders what is gone."], te: ["కౌంటర్‌లో ఒకటి అమ్మారా?", "యాప్‌లో కూడా సంఖ్య తగ్గించండి. లేనిది ఎవరూ ఆర్డర్ చేయకుండా ఉంటుంది."] },
    { en: ["Is the phone on silent?", "The new-order ring needs volume. Turn it up before the shop gets busy."], te: ["ఫోన్ సైలెంట్‌లో ఉందా?", "కొత్త ఆర్డర్ రింగ్ వినపడాలి కదా. బిజీ అయ్యేలోపు వాల్యూమ్ పెంచండి."] },
    { en: ["What is running low?", "Low stock on Home shows what to buy next."], te: ["ఏది అయిపోతోంది?", "తర్వాత ఏం కొనాలో Home లోని Low stock చూపిస్తుంది."] },
    { en: ["Quick hands win", "The first store to accept gets the order. Keep the app close."], te: ["ముందు నొక్కినవారిదే ఆర్డర్", "మొదట Accept చేసిన స్టోర్‌కే ఆర్డర్. యాప్ దగ్గరే ఉంచుకోండి."] },
    { en: ["Which one expires first?", "Batches and expiry shows what to sell before the rest."], te: ["ముందు ఎక్స్‌పైర్ అయ్యేది ఏది?", "ముందు ఏది అమ్మాలో Batches and expiry లో కనిపిస్తుంది."] },
    { en: ["A neat parcel says a lot", "Seal it well and write the order id on it."], te: ["నీట్ పార్సిల్, హ్యాపీ కస్టమర్", "బాగా సీల్ చేసి, ఆర్డర్ ఐడీ రాయండి."] },
    { en: ["Shade 02 or shade 03?", "They look like twins. Check the shade and size before you pack."], te: ["షేడ్ 02 నా, 03 నా?", "రెండూ కవలల్లా ఉంటాయి. ప్యాక్ చేసే ముందు షేడ్, సైజ్ చూడండి."] },
    { en: ["New arrivals in your shop?", "Add them in Inventory, so customers near you can see them."], te: ["షాపులో కొత్త స్టాక్ వచ్చిందా?", "Inventory లో చేర్చండి. దగ్గర్లోని కస్టమర్లకు కనిపిస్తాయి."] },
    { en: ["Cannot find a product to add?", "Use Request a product. We add it and answer you there."], te: ["లిస్ట్‌లో ప్రొడక్ట్ దొరకలేదా?", "Request a product వాడండి. మేము చేర్చి అక్కడే చెప్తాం."] },
    { en: ["The code is for the rider only", "Show the six-digit pickup code when the rider is at your counter, not on the phone."], te: ["కోడ్ రైడర్‌కి మాత్రమే", "రైడర్ మీ కౌంటర్ దగ్గరికి వచ్చాకే 6 అంకెల కోడ్ చూపించండి, ఫోన్‌లో చెప్పకండి."] },
    { en: ["Packed? Tell the rider", "Tap Ready for pickup, and we start looking for a rider."], te: ["ప్యాకింగ్ అయిందా? రైడర్‌కి చెప్పండి", "Ready for pickup నొక్కగానే రైడర్‌ని వెతకడం మొదలుపెడతాం."] },
    { en: ["How was your week?", "Earnings shows your delivered orders by day and by week."], te: ["ఈ వారం ఎలా గడిచింది?", "రోజు వారీగా, వారం వారీగా డెలివరీ అయినవి Earnings లో చూడండి."] },
    { en: ["Is your bank account in the app?", "Look in Earnings, Bank account. That is where your payouts go."], te: ["బ్యాంక్ ఖాతా ఇచ్చారా?", "Earnings లో Bank account చూడండి. మీ డబ్బు అక్కడికే వస్తుంది."] },
    { en: ["Going out for lunch?", "Switch the store Offline and back on when you return."], te: ["లంచ్‌కి బయటికి వెళ్తున్నారా?", "స్టోర్‌ని Offline చేసి, తిరిగి రాగానే ఆన్ చేయండి."] },
    { en: ["Closing the app is not closing the shop", "Your store stays on until closing time, or until you switch it Offline on Home."], te: ["యాప్ మూస్తే షాపు మూసినట్టు కాదు", "మూసే సమయం వరకు, లేదా Home లో Offline చేసే వరకు స్టోర్ ఆన్‌లోనే ఉంటుంది."] },
    { en: ["Customers talk about you", "Read what they say in Profile, Ratings and reviews."], te: ["కస్టమర్లు మీ గురించి ఏమంటున్నారు?", "Profile లో Ratings and reviews చదవండి."] },
    { en: ["Do you serve the next street too?", "Check your list in Profile, Delivery pincodes."], te: ["పక్క ఏరియాకి కూడా ఇస్తారా?", "Profile లో Delivery pincodes లిస్ట్ ఒకసారి చూడండి."] },
    { en: ["Is the pin on your shop door?", "A right pin helps the rider find you. Check it in Profile."], te: ["పిన్ మీ షాపు తలుపు మీదే ఉందా?", "పిన్ సరిగ్గా ఉంటే రైడర్ త్వరగా వస్తారు. Profile లో చూడండి."] },
    { en: ["What sells the most?", "Store activity in Earnings shows it, and how fast you accept."], te: ["ఏది ఎక్కువ అమ్ముడవుతోంది?", "Earnings లో Store activity చూపిస్తుంది. మీరు ఎంత త్వరగా తీసుకుంటున్నారో కూడా."] },
    { en: ["Out of one product for now?", "Turn off Sell this product. Turn it on again when it is back."], te: ["ఒక ప్రొడక్ట్ ప్రస్తుతం లేదా?", "Sell this product ఆఫ్ చేయండి. మళ్లీ రాగానే ఆన్ చేయండి."] },
    { en: ["Orders sleep at night, then ring at nine", "Be Online by 9 am. Night orders give you one hour to accept."], te: ["రాత్రి ఆర్డర్లు 9 గంటలకు రింగ్ అవుతాయి", "ఉదయం 9 కల్లా Online లో ఉండండి. వాటికి ఒక గంట టైమ్ ఉంటుంది."] },
    { en: ["No internet, no ring", "A quick look at the Wi-Fi or data keeps the orders coming through."], te: ["నెట్ లేకపోతే రింగ్ రాదు", "Wi-Fi లేదా డేటా ఆన్‌లో ఉందా ఒకసారి చూడండి."] },
    { en: ["Read the date before you pack", "One look at the expiry date saves a return."], te: ["ప్యాక్ చేసే ముందు డేట్ చూడండి", "ఎక్స్‌పైరీ డేట్ ఒక్కసారి చూస్తే రిటర్న్ రాదు."] },
    { en: ["Need help with anything?", "Help and support in your app reaches the GlowVai team."], te: ["ఏదైనా సహాయం కావాలా?", "యాప్‌లో Help and support నుంచి రాయండి. GlowVai టీమ్ చూస్తుంది."] },
    { en: ["New person at the counter?", "The guide in your app teaches packing and pickup step by step."], te: ["కౌంటర్‌లో కొత్తవారు ఉన్నారా?", "ప్యాకింగ్, పికప్ అన్నీ యాప్‌లోని గైడ్ స్టెప్ బై స్టెప్ నేర్పుతుంది."] },
    { en: ["Two orders at once?", "Open Offers. All the orders that wait for you are in one list."], te: ["ఒకేసారి రెండు ఆర్డర్లా?", "Offers తెరవండి. మీ కోసం ఉన్నవన్నీ ఒకే లిస్ట్‌లో ఉంటాయి."] },
    { en: ["A tidy shelf packs faster", "Keep the products that sell often close to the counter."], te: ["నీట్ షెల్ఫ్, ఫాస్ట్ ప్యాకింగ్", "ఎక్కువ అమ్ముడయ్యేవి కౌంటర్ దగ్గరే ఉంచండి."] },
    { en: ["Thank you for being with us", "Your shop makes someone in your town look forward to a parcel."], te: ["మాతో ఉన్నందుకు థాంక్స్", "మీ షాపు వల్లే మీ ఊరిలో ఎవరో పార్సిల్ కోసం ఎదురుచూస్తున్నారు."] },
  ],
  riders: [
    { en: ["You are online. Ride safe", "Helmet on, phone charged, and off you go."], te: ["Online లో ఉన్నారు. జాగ్రత్తగా వెళ్లండి", "హెల్మెట్ పెట్టుకోండి, ఫోన్ చార్జ్ చూసుకోండి."] },
    { en: ["Offers are quick", "You usually have about 45 seconds. Keep the phone where you can hear it."], te: ["ఆఫర్ టైమ్ తక్కువ", "సాధారణంగా సుమారు 45 సెకన్లే. ఫోన్ వినపడేలా ఉంచండి."] },
    { en: ["Is the volume up?", "A new delivery rings only as loud as your phone allows."], te: ["ఫోన్ వాల్యూమ్ పెంచారా?", "కొత్త డెలివరీ రింగ్ వినపడాలంటే వాల్యూమ్ ఉండాలి."] },
    { en: ["Wait near the stores", "A short ride to the pickup makes the whole trip easier."], te: ["స్టోర్లకు దగ్గర్లో ఉండండి", "పికప్ దగ్గరైతే ట్రిప్ అంతా ఈజీ."] },
    { en: ["Drink some water", "The road can wait two minutes. So can we."], te: ["కొంచెం నీళ్లు తాగండి", "రోడ్డు రెండు నిమిషాలు ఆగుతుంది. మేము కూడా."] },
    { en: ["Count, then collect", "Check the items against the bag before you confirm the pickup."], te: ["ముందు లెక్క, తర్వాత పికప్", "Confirm చేసే ముందు బ్యాగ్‌లో వస్తువులు సరిచూడండి."] },
    { en: ["No code, no parcel", "Ask the store for the six-digit pickup code before you leave."], te: ["కోడ్ లేకుండా బయలుదేరకండి", "స్టోర్ దగ్గర 6 అంకెల పికప్ కోడ్ అడిగి తీసుకోండి."] },
    { en: ["Call before you start", "Ask for a landmark. It saves you a round of the colony."], te: ["బయలుదేరే ముందు కాల్ చేయండి", "ల్యాండ్‌మార్క్ అడగండి. కాలనీ అంతా తిరగక్కర్లేదు."] },
    { en: ["Payment first, parcel next", "For cash on delivery, take the payment before you hand it over."], te: ["ముందు డబ్బు, తర్వాత పార్సిల్", "క్యాష్ ఆన్ డెలివరీ అయితే ముందు పేమెంట్ తీసుకోండి."] },
    { en: ["No change in your pocket?", "Show the payment QR. The customer scans it, and you are done."], te: ["చిల్లర లేదా?", "Show payment QR నొక్కండి. కస్టమర్ స్కాన్ చేస్తే చాలు."] },
    { en: ["Four digits finish the job", "Ask the customer for the delivery code, then tap Complete delivery."], te: ["నాలుగు అంకెలతో పని పూర్తి", "కస్టమర్‌ని డెలివరీ కోడ్ అడిగి, Complete delivery నొక్కండి."] },
    { en: ["A smile at the door", "It costs nothing, and people remember it."], te: ["తలుపు దగ్గర ఒక చిన్న నవ్వు", "ఖర్చు లేదు, కస్టమర్‌కి మాత్రం గుర్తుంటుంది."] },
    { en: ["How much battery is left?", "Maps and tracking drink a lot. Charge when you can."], te: ["బ్యాటరీ ఎంత ఉంది?", "మ్యాప్స్ చార్జ్ త్వరగా తాగేస్తాయి. వీలైనప్పుడు చార్జ్ పెట్టండి."] },
    { en: ["No phone while riding", "Stop at the side first, then look at the app."], te: ["నడుపుతూ ఫోన్ చూడకండి", "ముందు పక్కకి ఆపండి, తర్వాత యాప్ చూడండి."] },
    { en: ["Is Location set to all the time?", "Then tracking works even when the screen is off."], te: ["Location ఎప్పుడూ ఆన్‌లో ఉందా?", "Allow all the time ఎంచుకుంటే స్క్రీన్ ఆఫ్ ఉన్నా ట్రాకింగ్ పనిచేస్తుంది."] },
    { en: ["What did this week bring?", "Earnings shows today, this week and what is due to you."], te: ["ఈ వారం సంపాదన ఎంత?", "ఈరోజు, ఈ వారం, మీకు రావాల్సింది అన్నీ Earnings లో ఉన్నాయి."] },
    { en: ["Cash in your bag?", "Home, Cash shows how much to hand in to GlowVai."], te: ["దగ్గర క్యాష్ ఉందా?", "GlowVai కి ఎంత ఇవ్వాలో Home లోని Cash చూపిస్తుంది."] },
    { en: ["Is your payout account right?", "Check it in Profile. That is where your pay goes."], te: ["మీ పేఔట్ ఖాతా సరిగ్గా ఉందా?", "Profile లో ఒకసారి చూడండి. మీ డబ్బు అక్కడికే వస్తుంది."] },
    { en: ["Handle with care", "There may be glass in that bag. Someone is waiting for it in one piece."], te: ["జాగ్రత్తగా పట్టుకోండి", "బ్యాగ్‌లో గాజు సీసా ఉండొచ్చు. పగలకుండా చేరాలి కదా."] },
    { en: ["Rain on the way?", "Slow down and keep the parcel dry. A safe ride comes first."], te: ["దారిలో వర్షమా?", "నెమ్మదిగా వెళ్లండి, పార్సిల్ తడవకుండా చూడండి. ముందు మీరు క్షేమం."] },
    { en: ["Weak signal?", "Move to an open place before you confirm a pickup or a payment."], te: ["సిగ్నల్ సరిగ్గా లేదా?", "పికప్ లేదా పేమెంట్ కన్ఫర్మ్ చేసే ముందు ఓపెన్ ప్లేస్‌కి రండి."] },
    { en: ["Customer does not answer?", "Call again, send a chat message and wait a few minutes."], te: ["కస్టమర్ ఫోన్ ఎత్తట్లేదా?", "మళ్లీ కాల్ చేయండి, చాట్‌లో మెసేజ్ పెట్టి కొన్ని నిమిషాలు ఆగండి."] },
    { en: ["Something is not right?", "Call support from the app. You are not alone on the road."], te: ["ఏదైనా సమస్యా?", "యాప్ నుంచి సపోర్ట్‌కి కాల్ చేయండి. రోడ్డు మీద మీరు ఒంటరి కాదు."] },
    { en: ["Going home?", "Finish the delivery in hand, then tap Go offline."], te: ["ఇంటికి వెళ్తున్నారా?", "చేతిలో ఉన్న డెలివరీ పూర్తి చేసి, Go offline నొక్కండి."] },
    { en: ["Quiet right now?", "Good time for tea. We ring when a delivery comes."], te: ["ఇప్పుడు ఆర్డర్లు లేవా?", "టీ తాగడానికి మంచి టైమ్. డెలివరీ రాగానే రింగ్ ఇస్తాం."] },
    { en: ["Do you know your areas?", "Profile shows the pincodes you deliver in. Offers come from there."], te: ["మీ ఏరియాలు ఏవో తెలుసా?", "Profile లో Delivers in చూడండి. ఆఫర్లు ఆ పిన్‌కోడ్ల నుంచే వస్తాయి."] },
    { en: ["Air in the tyres?", "One look now is better than a puncture later."], te: ["టైర్లలో గాలి చూసుకున్నారా?", "ఇప్పుడు ఒక్కసారి చూస్తే, తర్వాత పంక్చర్ తిప్పలు ఉండవు."] },
    { en: ["Papers with you?", "Keep your licence, RC and insurance close when you ride."], te: ["పేపర్లు దగ్గర ఉన్నాయా?", "బండి నడిపేటప్పుడు లైసెన్స్, RC, ఇన్సూరెన్స్ వెంట ఉంచుకోండి."] },
    { en: ["Forgot a step?", "The guide in your app shows the whole delivery from start to finish."], te: ["ఏదైనా స్టెప్ మర్చిపోయారా?", "డెలివరీ మొత్తం ఎలా చేయాలో యాప్‌లోని గైడ్‌లో ఉంది."] },
    { en: ["Thank you for riding with us", "Someone smiles at the door because you came."], te: ["మాతో ఉన్నందుకు థాంక్స్", "మీరు వచ్చినందుకే తలుపు దగ్గర ఎవరో నవ్వుతారు."] },
  ],
};

// Minutes after midnight, India time. A store reads it in the morning; a rider gets it once, when first seen online.
const HOURS: Readonly<Record<Partner, readonly [number, number]>> = { stores: [10 * 60, 12 * 60], riders: [10 * 60, 20 * 60] };

export const partnerTime = (who: Partner, nowMs: number): boolean => istMinutes(nowMs) >= HOURS[who][0] && istMinutes(nowMs) < HOURS[who][1];

export interface PartnerMessage {
  key: string;
  title: string;
  body: string;
}

/** One line a day in each person's own order, Telugu one day and English the next. */
export function partnerLine(who: Partner, uid: string, date: string): PartnerMessage {
  const day = dayNumber(date);
  const lang: Lang = (day + numberFrom(`lang:${uid}`)) % 2 === 1 ? "te" : "en";
  const i = dealt(`${who}:${uid}`, day, PARTNER_LINES[who].length);
  const [title, body] = PARTNER_LINES[who][i][lang];
  return { key: `${who}-${i}:${lang}`, title, body };
}

/** Who did not get today's message yet. */
export const untold = (ids: readonly string[], told: unknown): string[] => {
  const had = new Set(Array.isArray(told) ? told.map(String) : []);
  return [...new Set(ids)].filter((id) => !had.has(id));
};
