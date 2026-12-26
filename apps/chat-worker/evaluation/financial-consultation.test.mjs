// A five-question money conversation tested on production (Dec 2026, baseline from the deployed Worker): the first
// question got long D2 Hora and D1 dumps ("Ganana se mili sthitiyan", "Paramparik Jyotish ki vyakhya") with no summary,
// and every follow-up went to the model, which never sees the chart: generic budgeting checklists that ignored the
// chart, repeated each other and suggested investments without knowing the seeker's situation.
// Here the same conversation, in Hinglish, Hindi and English and in a Western room, is answered from the verified
// chart: each reply short, plain and different from the last; the facts and period dates are the engine's own; no
// product, amount, gain or date of gain is named; a date or a product question keeps its boundary. Fictional profile;
// every model reply is a scripted fixture.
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
  /11th house|ग्यारहवें घर|2nd house|दूसरे घर/u,
  /work house \(10th\)|10th house|दसवें/u,
  /spending house \(12th\)|12th house|बारहवाँ|बारहवें/u,
  /dasha|दशा/iu,
  /first step|pehla step|पहला कदम/iu,
];
// Spending and income conclusions are astrology's reading, offered to check against real life, never a statement of fact.
const CERTAIN = /zyadatar [^.]*nikalta hai|kharch aksar [^.]*hota hai|theek baithta hai|astrology kehti hai ki paisa|stability teen baaton par tikti|mostly goes|tends to go on|what fits best|ज़्यादातर [^।]*निकलता है|ख़र्च अक्सर [^।]*होता है|ठीक बैठता है/u;
const DATE = /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर) 20\d\d/gu;
const footerOf = (text) => text.split(/\n\*\*(?:Chart details|चार्ट की जानकारी)\*\*\n/u)[1]?.split(/\n\n/u)[0] ?? "";
const RULERS = { Aries: "Mars", Taurus: "Venus", Gemini: "Mercury", Cancer: "Moon", Leo: "Sun", Virgo: "Mercury", Libra: "Venus",
  Scorpio: "Mars", Sagittarius: "Jupiter", Capricorn: "Saturn", Aquarius: "Saturn", Pisces: "Jupiter" };
const bodyOf = (text) => text.split(/\n\*\*(?:Chart details|चार्ट की जानकारी)\*\*/u)[0];
const paragraphs = (text) => bodyOf(text).split(/\n\n+/u).map((p) => p.trim())
  .filter((p) => p && !/^\*\*/u.test(p) && !/^(?:Method|तरीका|Yeh aapke chart|यह आपके चार्ट|This is what your chart)/u.test(p));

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
  for (const [index, reply] of replies.entries()) {
    const label = `${lang} turn ${index + 1}: ${reply.message}`;
    assert.equal(reply.modelCalls, 0, `${label}: answered from the verified chart, not by the model that cannot see it`);
    assert.doesNotMatch(reply.text, DUMP, `${label}: no chart dump\n${reply.text}`);
    assert.doesNotMatch(bodyOf(reply.text), FORMAL, `${label}: everyday words\n${reply.text}`);
    assert.doesNotMatch(bodyOf(reply.text), PRODUCT, `${label}: no product, amount or promised gain\n${reply.text}`);
    assert.match(bodyOf(reply.text), ABOUT[index], `${label}: answers what was asked\n${reply.text}`);
    assert.ok((bodyOf(reply.text).match(/[?？]/gu) ?? []).length <= 1, `${label}: one question at most`);
    assert.ok(bodyOf(reply.text).length < 1200, `${label}: concise (${bodyOf(reply.text).length} chars)`);
    assert.doesNotMatch(bodyOf(reply.text), CERTAIN, `${label}: no conclusion stated as certain\n${reply.text}`);
    // Chart details are brief: at most three short lines, with the chart named once.
    const footer = footerOf(reply.text).split("\n").filter(Boolean);
    assert.ok(footer.length <= 3 && footer.every((line) => line.length <= 110), `${label}: brief chart details\n${footer.join("\n")}`);
    assert.ok((footer.join("\n").match(/D1 · Rashi|Western natal/gu) ?? []).length <= 1, `${label}: chart named once`);
    // The method note, when shown, is short.
    const method = reply.text.match(/^(?:Method|तरीका):.*$/mu)?.[0];
    if (method) assert.ok(method.length <= 140, `${label}: short method note: ${method}`);
    if (lang === "hi") {
      const latin = (bodyOf(reply.text).match(/[A-Za-z]/gu) ?? []).length;
      const devanagari = (bodyOf(reply.text).match(/\p{Script=Devanagari}/gu) ?? []).length;
      assert.ok(devanagari > latin * 3, `${label}: Hindi in Devanagari`);
    }
    // Follow-ups build on earlier answers instead of repeating them.
    for (const paragraph of paragraphs(reply.text)) {
      assert.ok(!seen.has(paragraph), `${label}: repeats turn ${seen.get(paragraph)}: ${paragraph}`);
      seen.set(paragraph, index + 1);
    }
  }
  // The first answer leads with a plain summary of income and savings.
  assert.match(replies[0].text, /^\*\*[^\n]+\*\*\n(?:Seedhi baat|सीधी बात|Put simply):/u);
  // The last one gives one step, in simple words, and connects to the earlier work advice.
  assert.match(replies[4].text, /^\*\*[^\n]+\*\*\n(?:Simple words mein|आसान शब्दों में|In simple words):/u);
  assert.match(replies[4].text, /baat hui thi|बात हुई थी|we talked about/u);
  // Stability names no product and leaves where to invest to a registered adviser.
  assert.match(replies[3].text, /registered financial adviser|रजिस्टर्ड फ़ाइनेंशियल एडवाइज़र/u);
  // The spending reading is offered for the seeker to check, and the first step's summary is hedged the same way.
  assert.match(bodyOf(replies[2].text), /mel khata hai ya nahi|मेल खाता है या नहीं|matches your actual spending/u);
  assert.match(bodyOf(replies[4].text), /ho sakta hai|हो सकता है|may go on/u);
  // The dasha footer lists exactly the periods and dates the answer gives.
  if (!western) {
    const answerDates = bodyOf(replies[3].text).match(DATE);
    assert.ok(answerDates?.length >= 1);
    assert.deepEqual(footerOf(replies[3].text).match(DATE), answerDates, "the dasha footer matches the answer's dates");
  }
  if (western) assert.match(replies[3].text, /no dasha periods|दशा नहीं होती|dasha nahi hoti/u);
}

test("the production money conversation (Hinglish) is answered from the verified chart, plainly and without repeats", async () => {
  const replies = await conversation("ai-astro-arjun", CONVERSATION.hinglish);
  checkConversation(replies, "hinglish");
  const chart = chartOf(replies)?.chart;
  assert.ok(chart, "the verified chart is attached");
  // Every fact is the engine's: the income, savings, spending and work rulers and their houses.
  const [income, savings, spending, work] = [11, 2, 12, 10].map((house) => lordOf(chart, house));
  assert.match(replies[0].text, new RegExp(`kamai wale ghar ka malik ${income.planet} aapke ${income.house}th house`, "u"));
  assert.match(replies[0].text, new RegExp(`Bachat wale ghar ka malik ${savings.planet} aapke ${savings.house}th house`, "u"));
  assert.match(replies[1].text, new RegExp(`aapki kundali mein yeh ${work.planet} hai, jo aapke ${work.house}th house mein hai`, "u"));
  assert.match(replies[2].text, new RegExp(`uska malik ${spending.planet} aapke ${spending.house}th house`, "u"));
  // The period dates are the engine's Vimshottari dates for this profile.
  assert.match(replies[3].text, /abhi Jupiter ka bada daur hai, aur usmein Saturn ka chhota daur 20 Jun 2027 tak, phir Mercury ka chhota daur 24 Sep 2029 tak/u);
  assert.match(replies[3].text, /- Dasha: Jupiter–Saturn 20 Jun 2027 tak, phir Jupiter–Mercury 24 Sep 2029 tak$/mu);
  assert.match(replies[3].text, /inse kisi fayde ya nuksaan ka vaada nahi hota/u);
});

test("the same money conversation in Hindi and in English", async () => {
  checkConversation(await conversation("ai-astro-arjun", CONVERSATION.hi), "hi");
  const english = await conversation("ai-astro-priya", CONVERSATION.en);
  checkConversation(english, "en");
  assert.match(english[3].text, /Saturn's sub-period until 20 Jun 2027, then Mercury's sub-period until 24 Sep 2029/u);
});

test("a Western room answers the money conversation from the Western chart, with no dasha dates", async () => {
  const replies = await conversation("ai-astro-ananya", CONVERSATION.en);
  checkConversation(replies, "en", true);
  assert.doesNotMatch(replies.map(({ text }) => text).join("\n"), /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 20\d\d/u);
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
