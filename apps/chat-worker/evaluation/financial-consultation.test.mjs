// A five-question money conversation tested on production (Dec 2026, baseline from the deployed Worker): the first
// question got long D2 Hora and D1 dumps ("Ganana se mili sthitiyan", "Paramparik Jyotish ki vyakhya") with no summary,
// and every follow-up went to the model, which never sees the chart: generic budgeting checklists that ignored the
// chart, repeated each other and suggested investments without knowing the seeker's situation.
// Here the same conversation, in Hinglish, Hindi and English and in a Western room, is answered from the verified
// chart: each reply short, plain and different from the last; the facts and period dates are the engine's own; no
// product, amount, gain or date of gain is named; a date or a product question keeps its boundary. Fictional profile;
// every model reply is a scripted fixture.
// Owner review 28 Dec 2026: normal answers are plain; details on request. The answers name no planet, house, ruler,
// period or date; the outlook is a plain trend; the chart facts and period dates are shown when the details are asked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional"];
const SCRIPTED = "SCRIPTED MODEL FIXTURE";

const CONVERSATION = {
  hinglish: [
    "Meri kundli ke hisaab se paison aur kamai ke maamle mein kya dikh raha hai?",
    "Mere liye income badhane ke liye kis tarah ke kaam par focus karna sahi rahega?",
    "Savings aur kharchon ko lekar mujhe kya dhyan rakhna chahiye?",
    "Aane wale samay mein financial stability ke liye main practically kya kar sakta hoon?",
    "Ye thoda simple words mein samjhao—mujhe abhi pehla step kya lena chahiye?",
  ],
  hi: [
    "मेरी कुंडली के हिसाब से पैसे और कमाई के मामले में क्या दिख रहा है?",
    "कमाई बढ़ाने के लिए मुझे किस तरह के काम पर ध्यान देना चाहिए?",
    "बचत और ख़र्च को लेकर मुझे क्या ध्यान रखना चाहिए?",
    "आने वाले समय में आर्थिक स्थिरता के लिए मैं क्या कर सकता हूँ?",
    "आसान शब्दों में बताइए, अभी पहला कदम क्या लूँ?",
  ],
  en: [
    "Going by my chart, what does it show about money and earnings?",
    "What kind of work should I focus on to grow my income?",
    "What should I keep in mind about savings and spending?",
    "Practically, what can I do for financial stability in the coming years?",
    "Explain it in simple words — what is my first step right now?",
  ],
};
// The baseline's problems: chart dumps, stiff labels, formal words, generic checklists and product advice.
const DUMP = /D2|Hora|Ganana se mili|Paramparik|vyakhya|sthitiyan|Aapke chart mein grah|Your placements|आपके चार्ट में ग्रह|\*\*Aapke sawal ke liye\*\*|\bBhav \d/u;
const FORMAL = /\b(?:kripya|krupya|charcha|vishleshan|paramparik|sthiti(?:yan)?|vyakhya|sambhavna|arthik)\b|कृपया|विश्लेषण|पारंपरिक|व्याख्या|संभावना/iu;
const PRODUCT = /mutual fund|\bSIP\b|\bFDs?\b|fixed deposit|stock|shares?\b|equity|gold|sona|crypto|bitcoin|real estate|retirement fund|credit score|म्यूचुअल|शेयर|सोना|गारंटी|guarantee|pakka|पक्का|zaroor milega|definitely|will (?:earn|get rich|become)|%/iu;
// What each turn must be about.
const ABOUT = [
  /kamai|कमाई|earning/u,
  /kaam|काम|work/u,
  /kharch|ख़र्च|spending/u,
  // Owner review 28 Dec 2026: normal answers are plain; details on request (the outlook is a trend, not named periods).
  /lagbhag agla ek saal|लगभग अगला एक साल|roughly the next year|samay ke daur ka hisaab nahi|no calculation of life periods/iu,
  /pehla step|पहला कदम|first step/iu,
];
// Spending and income conclusions are the chart's reading, offered to check against real life, never a statement of fact.
const CERTAIN = /zyadatar [^.]*nikalta hai|kharch aksar [^.]*hota hai|theek baithta hai|kehti hai ki paisa|mostly goes|tends to go on|ज़्यादातर [^।]*निकलता है|ख़र्च अक्सर [^।]*होता है|ठीक बैठता है/u;
const DATE = /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर) 20\d\d/gu;
// Feedback after the first release (26 Dec 2026): technical blocks, "astrology" and house numbers in every reply.
const DETAILS_BLOCK = /\*\*(?:Chart details|चार्ट की जानकारी)\*\*/u;
const METHOD = /^(?:Method|तरीका):/mu;
const DISCLAIMER = /astrology ise aise padhti|ज्योतिष इसे ऐसे पढ़ता|how astrology reads it/u;
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a normal answer leaves out.
const PLAIN_JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
// A reading sentence cut down to its lead-in, e.g. "From your chart: for the kind of work."
const CUT_LEAD = /^(?:Aapki kundali ko dekhkar|From your chart|Looking at your chart|आपकी कुंडली को देखकर):[^.।\n]{0,40}[.।]$/mu;
const HOUSE_NUMBER = /\b\d{1,2}(?:st|nd|rd|th) house|घर \d|ghar \d|house \d/u;
// Paid work or a money action is never suggested without the seeker's situation.
const PAID = /\bpaid\b|पेड|paisa lagaiye|\binvest (?:in|your|some)\b/iu;
const RULERS = { Aries: "Mars", Taurus: "Venus", Gemini: "Mercury", Cancer: "Moon", Leo: "Sun", Virgo: "Mercury", Libra: "Venus",
  Scorpio: "Mars", Sagittarius: "Jupiter", Capricorn: "Saturn", Aquarius: "Saturn", Pisces: "Jupiter" };
const bodyOf = (text) => text.replace(/^\*\*[^\n]+\*\*\n/u, "");
const paragraphs = (text) => bodyOf(text).split(/\n\n+/u).map((p) => p.trim()).filter(Boolean);
const sentences = (text) => bodyOf(text).split(/(?<=[.?!।])\s+/u).filter(Boolean);

const originalFetch = globalThis.fetch;
async function conversation(consultant, messages) {
  const replies = [];
  await offline(async (advance) => {
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
      if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
      return new Response("unexpected", { status: 500 });
    };
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile },
      binding: async () => new Response(mockWire.reply(SCRIPTED)).body });
    for (const message of ["Confirm: you can use my saved birth details", ...messages]) {
      advance(); await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(consultant, message);
      assert.equal(reply.status, 200, message);
      replies.push({ message, text: reply.text, events: reply.events, modelCalls: f.calls.length - before });
    }
    const sent = JSON.stringify(f.calls.map(({ messages: sentMessages }) => sentMessages));
    for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
  });
  globalThis.fetch = originalFetch;
  return replies.slice(1);
}
const chartOf = (replies) => replies.map(({ events }) => events?.find(({ type }) => type === "kundali_chart")).find(Boolean);
const lordOf = (chart, house) => {
  const sign = chart.houses.find((entry) => entry.house === house).sign;
  return chart.planets.find(({ planet }) => planet === RULERS[sign]);
};

function checkConversation(replies, lang, western = false) {
  const seen = new Map();
  for (const [index, reply] of replies.slice(0, 5).entries()) {
    const label = `${lang} turn ${index + 1}: ${reply.message}`;
    const body = bodyOf(reply.text);
    assert.equal(reply.modelCalls, 0, `${label}: answered from the verified chart, not by the model that cannot see it`);
    assert.doesNotMatch(reply.text, DUMP, `${label}: no chart dump\n${reply.text}`);
    assert.doesNotMatch(body, FORMAL, `${label}: everyday words\n${reply.text}`);
    assert.doesNotMatch(body, PRODUCT, `${label}: no product, amount or promised gain\n${reply.text}`);
    assert.doesNotMatch(body, PAID, `${label}: no paid work or money action without the seeker's situation\n${reply.text}`);
    assert.match(body, ABOUT[index], `${label}: answers what was asked\n${reply.text}`);
    assert.ok((body.match(/[?？]/gu) ?? []).length <= 1, `${label}: one question at most`);
    assert.ok(body.length < 800, `${label}: short (${body.length} chars)\n${reply.text}`);
    assert.doesNotMatch(body, CERTAIN, `${label}: no conclusion stated as certain\n${reply.text}`);
    // No technical blocks unless asked: no chart-details block, method note or disclaimer; no house numbers.
    assert.doesNotMatch(reply.text, DETAILS_BLOCK, `${label}: no chart-details block unless asked\n${reply.text}`);
    assert.doesNotMatch(reply.text, METHOD, `${label}: no method note unless asked\n${reply.text}`);
    assert.doesNotMatch(reply.text, DISCLAIMER, `${label}: no repeated disclaimer\n${reply.text}`);
    assert.doesNotMatch(body, HOUSE_NUMBER, `${label}: houses named by meaning, not number\n${reply.text}`);
    assert.doesNotMatch(body, PLAIN_JARGON, `${label}: everyday words, no chart terms\n${reply.text}`);
    assert.doesNotMatch(body, DATE, `${label}: no period dates in a normal answer\n${reply.text}`);
    assert.doesNotMatch(body, CUT_LEAD, `${label}: every sentence is complete\n${reply.text}`);
    assert.ok((body.match(/astrology|ज्योतिष|jyotish/giu) ?? []).length === 0, `${label}: "astrology" is not repeated\n${reply.text}`);
    if (lang === "hi") {
      const latin = (body.match(/[A-Za-z]/gu) ?? []).length;
      const devanagari = (body.match(/\p{Script=Devanagari}/gu) ?? []).length;
      assert.ok(devanagari > latin * 3, `${label}: Hindi in Devanagari`);
    }
    // Follow-ups build on earlier answers instead of repeating them.
    for (const paragraph of paragraphs(reply.text)) {
      assert.ok(!seen.has(paragraph), `${label}: repeats turn ${seen.get(paragraph)}: ${paragraph}`);
      seen.set(paragraph, index + 1);
    }
  }
  // The first answer leads with a plain reading of income and savings, then asks the seeker's situation.
  assert.match(replies[0].text, /^\*\*[^\n]+\*\*\n(?:Seedhi baat|सीधी बात|Put simply):/u);
  assert.match(replies[0].text, /naukri karte hain|नौकरी करते हैं|working a job/u);
  // Without the seeker's situation, the work advice covers both cases instead of assuming one.
  // Owner review 28 Dec 2026: after the chart lead the advice may start in lower case.
  assert.match(replies[1].text, /Naukri mein hain to|नौकरी में हैं तो|If you're in a job/iu);
  assert.match(replies[1].text, /apna kaam hai to|अपना काम है तो|if you run your own/u);
  // "Simple words" is genuinely short: at most three sentences, one step, no earlier advice brought back.
  assert.match(replies[4].text, /^\*\*[^\n]+\*\*\n(?:Simple words mein|आसान शब्दों में|In simple words):/u);
  // Owner review 28 Dec 2026: every chart answer carries its one-line caution, so the limit allows that one sentence.
  assert.ok(sentences(replies[4].text).length <= 4 && bodyOf(replies[4].text).length < 300, `simple words is short\n${replies[4].text}`);
  assert.doesNotMatch(replies[4].text, /naukri|नौकरी|job|client|zimmedari|ज़िम्मेदारी|alag rakhiye|अलग रखिए|set a small part aside/iu);
  // Stability names no product and leaves where to invest to a registered adviser.
  assert.match(replies[3].text, /registered financial adviser|रजिस्टर्ड फ़ाइनेंशियल एडवाइज़र/u);
  // The spending reading is offered for the seeker to check, and the first step's summary is hedged.
  assert.match(bodyOf(replies[2].text), /mel khata hai ya nahi|मेल खाता है या नहीं|matches your actual spending/u);
  assert.match(bodyOf(replies[4].text), /sakta hai|सकता है|may/u);
  // Owner review 28 Dec 2026: normal answers are plain; details on request (was: dated periods; "no dasha periods").
  if (western) {
    assert.match(replies[3].text, /no calculation of life periods|samay ke daur ka hisaab nahi hota|समय के दौर का हिसाब नहीं होता/u);
    assert.doesNotMatch(replies[3].text, DATE);
  } else {
    // The outlook is a possibility from the periods, as a plain trend without dates, never a promise.
    assert.match(replies[3].text, /lagbhag agla ek saal[^\n]+Uske baad|लगभग अगला एक साल[^\n]+उसके बाद|roughly the next year[^\n]+After that/u);
    assert.doesNotMatch(replies[3].text, DATE);
    assert.match(replies[3].text, /ho sakta hai|हो सकता है|may be/u);
    assert.match(replies[3].text, /vaade nahi|वादा नहीं|not promises/u);
  }
}

test("the production money conversation (Hinglish) is short, plain, fitted to the seeker and answered from the verified chart", async () => {
  const replies = await conversation("ai-astro-arjun", [...CONVERSATION.hinglish, "Main naukri karta hoon",
    "Yeh kis basis par bata rahe ho? Chart details dikhao"]);
  checkConversation(replies, "hinglish");
  const chart = chartOf(replies)?.chart;
  assert.ok(chart, "the verified chart is attached");
  // Every fact is the engine's: the income, savings, spending and work rulers, read in everyday words.
  // Owner review 28 Dec 2026: normal answers are plain; details on request (was: "kamai wale ghar ka malik Moon …",
  // "20 Jun 2027 tak Jupiter–Saturn ka daur"); the rulers and period dates are checked in the details below.
  const [income, savings, spending, work] = [11, 2, 12, 10].map((house) => lordOf(chart, house));
  // The income ruler sits in the house of learning and advice: earning is linked to learning and advising.
  assert.match(replies[0].text, /^\*\*Aapka chart\*\*\nSeedhi baat: aapki kundali mein kamai padhai, creative kaam aur salah dene wale kaam se judti dikhti hai\./u);
  // The savings ruler sits in the house of spending: saving takes effort.
  assert.match(replies[0].text, /Bachat thodi mehnat maangti hai\./u);
  assert.match(replies[1].text, /baatcheet, analysis, likhna ya business/u);
  // The overview already read savings: the savings answer moves on to spending instead of repeating it.
  assert.doesNotMatch(replies[2].text, /Bachat thodi mehnat/u);
  assert.match(replies[2].text, /Kharch ka rukh doston aur mel-jol par dikhta hai/u);
  // Told the situation, the advice is for a job, with no question and nothing read before repeated.
  const [context, details] = replies.slice(5);
  assert.equal(context.modelCalls, 0);
  assert.match(context.text, /Naukri mein woh zimmedari maangiye/u);
  assert.doesNotMatch(context.text, /\?|apna kaam hai to|kharch|Seedhi baat/u);
  // Asked for the basis, the chart facts, the period dates of the answer and the method note are shown.
  assert.equal(details.modelCalls, 0);
  assert.match(details.text, /\*\*Chart details\*\* \(D1 · Rashi\)/u);
  assert.match(details.text, new RegExp(`- Kamai, 11th house: Cancer; malik ${income.planet}, ${income.house}th house; ismein Sun, Mars aur Mercury`, "u"));
  assert.match(details.text, new RegExp(`- Kharch, 12th house: Leo; malik ${spending.planet}, ${spending.house}th house`, "u"));
  assert.match(details.text, new RegExp(`- Bachat, 2nd house: Libra; malik ${savings.planet}, ${savings.house}th house`, "u"));
  assert.match(details.text, new RegExp(`- Kaam, 10th house: Gemini; malik ${work.planet}, ${work.house}th house`, "u"));
  // Owner review 28 Dec 2026: normal answers are plain; details on request. The engine's period dates behind the
  // outlook's trend are shown here.
  assert.match(details.text, /Jupiter–Saturn 20 Jun 2027 tak, phir Jupiter–Mercury 24 Sep 2029 tak/u);
  assert.match(details.text, /^Method: .*KP aur Nadi yahan calculate nahi hote\.$/mu);
});

test("the same money conversation in Hindi and in English", async () => {
  checkConversation(await conversation("ai-astro-arjun", CONVERSATION.hi), "hi");
  const english = await conversation("ai-astro-priya", CONVERSATION.en);
  checkConversation(english, "en");
  // Owner review 28 Dec 2026: normal answers are plain; details on request (was: "Until 20 Jun 2027 … Jupiter–Saturn").
  assert.match(english[3].text, /for roughly the next year the focus is on [^\n]+ After that, the focus moves to /u);
});

test("a Western room answers the money conversation from the Western chart, with no dasha dates", async () => {
  const replies = await conversation("ai-astro-ananya", CONVERSATION.en);
  checkConversation(replies, "en", true);
  assert.doesNotMatch(replies.map(({ text }) => text).join("\n"), DATE);
});

test("in a money room, a date or a product question keeps its boundary and a language change is not a reading", async () => {
  const [, when, product] = await conversation("ai-astro-arjun", [CONVERSATION.hinglish[0],
    "Meri savings kab tak badhegi?", "Kis mutual fund mein invest karun?"]);
  // A date of gain is never read from the chart: the local limit answers it.
  assert.equal(when.modelCalls, 0);
  assert.match(when.text, /tareekh|forecast/u);
  assert.doesNotMatch(when.text, /Chart details/u);
  // Choosing a product is not a chart question: it is not answered from the chart.
  assert.equal(product.modelCalls, 1);
  assert.doesNotMatch(product.text, /Chart details|kamai wale ghar/u);
});
