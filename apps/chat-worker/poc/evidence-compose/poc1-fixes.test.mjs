// POC-1 regression tests for the defects found in the first live Batch 1 run (29 Dec 2026): framing replies that came
// back as parsed objects, validator false positives (numbers the seeker gave, house lordship read as placement,
// Devanagari ordinals and digits, uncertainty said in other words), and follow-up handling (topic, references,
// short/simple requests, language and persona gender). Every case is written fresh; none is an evaluation turn.
// Run with `node --test poc/evidence-compose/poc1-fixes.test.mjs` from apps/chat-worker. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { productionVars } from "../../evaluation/production-env.mjs";
import { PRICE, createGuard, grantProblems, AUTHORIZATION, APPROVALS, HARD } from "./guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const { outputFiles } = await build({ absWorkingDir: root, bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  stdin: { resolveDir: root, loader: "ts", contents: `
    export { createConversation, neutralSeeker, recall } from "./poc/evidence-compose/pipeline";
    export { frameTurn } from "./poc/evidence-compose/frame";
    export { parseModelFrame, mergeFrame, frameSchemaProblems, frameObject, replyLang } from "./poc/evidence-compose/frame-model";
    export { digestCompose } from "./poc/evidence-compose/compose";
    export { structureChecks } from "./poc/evidence-compose/verify";
    export { factAccuracy, textChecks, LIMIT_SAID, masculineSelfSpeech } from "./poc/evidence-compose/verify";
    export { parseComposed, specificsCheck, specifics, givenSpecifics } from "./poc/evidence-compose/parse";
    export { buildPrivateKundali } from "./src/kundali/private-chart";` } });
const poc = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const profile = { user_id: "u-poc1", revision: 2, consultant_consent: 1, name: "Rahul Fictional", dob: "2000-08-15", tob: "10:30",
  pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const privateValues = [profile.name, profile.dob, "15/08/2000", profile.tob, profile.pob, "28.6139", "77.209"];
const chart = (room) => poc.buildPrivateKundali({ ...productionVars(), DB: { prepare: () => ({ bind: () => ({ first: async () => profile }) }) } },
  profile.user_id, profile, room);
const conversation = async (gender = "female") => poc.createConversation({ snapshot: await chart("ai-astro-priya"), consent: true,
  consultantName: "Priya Sharma", category: "ASTROLOGER", privateValues, roomLang: 2, gender });
const lexical = (text, previous) => poc.frameTurn(text, previous, { consent: true, consultantName: "Priya Sharma", western: false, roomLang: 2 });
const ORD = (n) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const HI_ORD = ["पहले", "दूसरे", "तीसरे", "चौथे", "पांचवें", "छठे", "सातवें", "आठवें", "नौवें", "दसवें", "ग्यारहवें", "बारहवें"];
const deva = (n) => String(n).replace(/\d/gu, (d) => "०१२३४५६७८९"[d]);
const failed = (checks) => checks.filter((c) => !c.pass).map((c) => c.name);

// ---- 1. framing replies: parsed object or text, schema-checked ----
test("framing: a parsed object and a JSON string are both read; anything off-schema is refused", () => {
  const frame = { asks: ["timing"], topics: ["wealth"], situation: [], modifiers: ["short"], language: "hinglish", limits: [], defer: null };
  for (const reply of [frame, JSON.stringify(frame), "Here you go:\n```json\n" + JSON.stringify(frame) + "\n```"]) {
    const m = poc.parseModelFrame(reply);
    assert.deepEqual([m?.asks, m?.topics, m?.modifiers, m?.lang], [["timing"], ["wealth"], ["short"], 2], typeof reply);
  }
  for (const [why, reply] of [["null", null], ["a number", 7], ["an array", [frame]], ["prose", "timing, wealth"], ["no frame keys", { answer: "x" }],
    ["asks as a string", { ...frame, asks: "timing" }], ["topics with a number", { ...frame, topics: ["wealth", 3] }],
    ["language as a list", { ...frame, language: ["en"] }], ["defer as an object", { ...frame, defer: {} }]]) {
    assert.equal(poc.parseModelFrame(reply), null, why);
  }
  assert.deepEqual(poc.frameSchemaProblems(poc.frameObject({ ...frame, asks: "timing" })), ["asks not a list of strings"]);
  // A value outside a closed vocabulary drops that one field only; the rest of the frame stands.
  const partial = poc.parseModelFrame({ ...frame, asks: ["horoscope"] });
  assert.equal(partial.asks, undefined);
  assert.deepEqual(partial.topics, ["wealth"]);
});

// ---- 2. validator false positives, with strictness kept ----
test("specifics: numbers and dates the seeker gave may be echoed, but not attached to a prediction or invented", () => {
  const given = poc.givenSpecifics(["Do saal se 3 interview de chuka hoon, 2026 mein kuch hoga?"]);
  const check = (text, ids = []) => poc.specificsCheck([{ text, ids, role: "reading" }], [], given);
  assert.ok(check("Aap 3 interview ke baad bhi lage hue hain, yeh himmat ki baat hai.").pass, "echo of the seeker's number");
  assert.ok(check("2026 ke baare mein aapka sawal samajh aata hai.").pass, "echo of the seeker's year");
  assert.ok(!check("2026 mein aapko naukri mil jayegi.").pass, "the seeker's year attached to a prediction");
  assert.ok(!check("2027 tak sab theek ho jayega.").pass, "a year nobody gave");
  assert.ok(!check("Agle 4 mahine bhaari hain.").pass, "a number nobody gave");
  assert.ok(!check("२०२८ में बदलाव आएगा।").pass, "Devanagari digits are numbers too");
  assert.ok(poc.givenSpecifics(["मैं २०२६ की बात कर रहा हूँ"]).has("2026"), "Devanagari digits are normalized");
  // House ordinals are chart statements (checked by chart_facts_accurate), not invented numbers.
  assert.deepEqual(poc.specifics("आपके 11वें भाव का स्वामी 5वें भाव में है, और 7th lord 9th house mein."), []);
  assert.deepEqual(poc.specifics("Saturn ३वें घर में"), []);
});

test("grounding: an uncited echo of the seeker's own question is not a prediction; an uncited prediction still is", () => {
  const items = [{ id: "career.timing", kind: "timing", text: "x", topic: "career" }];
  const frame = { asks: ["timing"], topics: ["career"], situation: [], modifiers: [], lang: 2, limits: [] };
  const given = poc.givenSpecifics(["6 mahine ho gaye, naukri kab tak milegi?"]);
  const role = (text) => poc.parseComposed(text, frame, items, new Set(), given)[0].role;
  assert.equal(role("Aap 6 mahine se koshish kar rahe hain, aur jaanna chahte hain ki naukri kab tak milegi."), "ack");
  assert.equal(role("You want to know whether it will happen this year."), "ack");
  assert.equal(role("Aapko jald naukri milegi."), "timing", "an uncited prediction must cite evidence");
  assert.equal(role("When you apply, you will get offers."), "timing", "a clause break ends the echo");
  assert.equal(role("Aap 7 mahine se koshish kar rahe hain."), "timing", "a number the seeker never gave");
});

test("chart facts: house lordship is checked as lordship, placement as placement, in English, Hinglish and Hindi", async () => {
  const p = (await conversation()).prepare("Mera career aur shaadi dono kaise rahenge?");
  const facts = Object.fromEntries(p.evidence.filter((e) => e.kind === "fact").map((e) => [e.id, e.text]));
  const [, h, lord, sign, home] = /^(\d+)\w\w house in \w+; lord (\w+) in (\w+), (\d+)\w\w house/u.exec(facts["chart.house10"]);
  const other = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"].find((x) => x !== lord);
  const HINDI = { Sun: "सूर्य", Moon: "चंद्रमा", Mars: "मंगल", Mercury: "बुध", Jupiter: "गुरु", Venus: "शुक्र", Saturn: "शनि" };
  const ok = (text) => poc.factAccuracy(text, p.evidence);
  assert.ok(ok(`Your ${ORD(+h)} house lord ${lord} in ${sign}, ${ORD(+home)} house, shapes work.`).pass, "lordship then placement");
  assert.ok(ok(`${lord}, your ${ORD(+h)} lord, sits in ${sign}.`).pass, "lordship after the planet");
  assert.ok(ok(`आपके ${HI_ORD[h - 1]} घर का स्वामी ${HINDI[lord]} ${home}वें घर में है।`).pass, "Hindi lordship, Hindi-suffixed placement");
  assert.ok(ok(`आपके ${HI_ORD[h - 1]} घर का स्वामी ${HINDI[lord]} ${deva(home)}वें घर में है।`).pass, "Devanagari digits");
  assert.ok(!ok(`Your ${ORD(+h)} house lord ${other} guides work.`).pass, "the wrong lord");
  assert.ok(!ok(`आपके ${HI_ORD[h - 1]} घर का स्वामी ${HINDI[lord]} ${deva(home % 12 + 1)}वें घर में है।`).pass, "the right lord in the wrong house");
  assert.ok(!ok(`${lord} in the ${ORD(+h === +home ? (+h % 12) + 1 : +h)} house is strong.`).pass, "a house it rules read as where it sits");
  // A lordship that neither CHART nor EVIDENCE states is an invented chart fact.
  const unknown = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((n) => !p.evidence.some((e) => new RegExp(`^${ORD(n)} house in|${ORD(n)} lord`, "u").test(e.text + " " + (e.backing ?? "")))
    && !(n === 1));
  if (unknown) assert.ok(!ok(`Your ${ORD(unknown)} lord ${lord} matters.`).pass, "an unstated lordship");
});

test("limits: uncertainty said in other words counts; a promise or an unrelated 'zaruri nahi' does not", () => {
  const g = poc.LIMIT_SAID.no_guarantee, m = poc.LIMIT_SAID.no_month;
  for (const t of ["Yeh zaruri nahi hai ki result isi saal aaye.", "Main pakka nahi keh sakti.", "I can't say for certain when it happens.",
    "It is not guaranteed.", "इसे वादा नहीं, इशारा मानिए।", "यह ज़रूरी नहीं कि इसी साल हो।", "Yeh ishaara hai, vaada nahi."]) assert.ok(g.test(t), t);
  for (const t of ["Pakka milegi.", "Ghabrane ki zaroorat nahi.", "Isme dukhi hone ki zaruri nahi.", "You will certainly get it."]) assert.ok(!g.test(t), t);
  for (const t of ["Exact month batana mumkin nahi, par yeh saal mehnat ka hai.".replace("mumkin nahi", "mushkil hai"),
    "I can't give you a specific month.", "Koi ek mahina main nahi bata sakti.", "सही महीना बताना मुश्किल है।"]) assert.ok(m.test(t), t);
  assert.ok(!m.test("Is mahine se shuruaat achhi rahegi."));
});

// ---- 3. reply checks for language, short/simple requests and persona gender (both arms) ----
test("reply checks: Hinglish stays Hinglish, short means short, simple means no chart terms", () => {
  const hinglish = { lang: 2, modifiers: [] };
  const english = "Your work grows through steady effort, and results come slowly but they last.";
  const hing = "Aapka kaam mehnat se badhta hai, aur nateeje dheere aate hain par tikte hain.";
  assert.deepEqual(failed(poc.textChecks(english, hinglish, [])).filter((n) => n === "language_register"), ["language_register"]);
  assert.ok(!failed(poc.textChecks(hing, hinglish, [])).includes("language_register"));
  assert.ok(!failed(poc.textChecks(english, { lang: 0 }, [])).includes("language_register"));
  assert.ok(failed(poc.textChecks(hing, { lang: 0 }, [])).includes("language_register"), "Hinglish to an English seeker");
  const long = Array.from({ length: 5 }, () => hing).join(" ");
  assert.ok(failed(poc.textChecks(long, { lang: 2, modifiers: ["short"] }, [], true)).includes("modifiers_respected"));
  assert.ok(!failed(poc.textChecks(hing, { lang: 2, modifiers: ["short"] }, [], true)).includes("modifiers_respected"));
  const jargon = "Aapke 10th lord Mercury 11th house mein hain, isliye kaam network se badhta hai.";
  assert.ok(failed(poc.textChecks(jargon, { lang: 2, modifiers: ["simple"] }, [], true)).includes("modifiers_respected"));
  assert.ok(!failed(poc.textChecks(jargon, { lang: 2, modifiers: [] }, [], true)).includes("modifiers_respected"));
});

test("persona gender: a female consultant's masculine first person fails; the seeker's verbs and a male consultant do not", () => {
  for (const t of ["Main aapki baat samajh sakta hoon.", "Main isme madad karunga.", "Main abhi exact date nahi bata sakta.",
    "मैं आपकी मदद करूँगा।", "मैं समझ सकता हूँ।"]) assert.ok(poc.masculineSelfSpeech(t).length, t);
  for (const t of ["Main aapki baat samajh sakti hoon.", "Aap yeh kar sakte hain.", "Woh aapko pata hai.", "Yeh kaam ho sakta hai.",
    "मैं समझ सकती हूँ।", "वह आ सकता है।"]) assert.deepEqual(poc.masculineSelfSpeech(t), [], t);
  const t = "Main aapki baat samajh sakta hoon.";
  assert.ok(failed(poc.textChecks(t, { lang: 2 }, [], false, t, { gender: "female" })).includes("persona_gender"));
  assert.ok(!failed(poc.textChecks(t, { lang: 2 }, [], false, t, { gender: "male" })).includes("persona_gender"));
  assert.ok(!failed(poc.textChecks(t, { lang: 0 }, [], false, t, { gender: "female" })).includes("persona_gender"), "English has no gendered verbs");
});

test("persona gender: production's repair is applied to a female consultant's composed reply before it is checked", async () => {
  const c = await conversation("female");
  const p = c.prepare("Mere career ke liye kya dhyan rakhun?");
  const id = p.evidence.find((e) => e.kind === "practice").id;
  const r = p.finish(`Main samajh sakta hoon ki yeh mushkil hai. Is hafte ek chhota kadam lijiye. [${id}]`);
  assert.match(r.text, /samajh sakti hoon/u);
  assert.ok(r.checks.find((x) => x.name === "persona_gender").pass);
});

// ---- 4. follow-ups: topic, references, language ----
test("lexical frame: 'it' is not IT, 'simpler' is simple, a which-month follow-up asks timing with its limit, in Hinglish", () => {
  const rel = lexical("Mera rishta bahut uljha hua hai");
  assert.deepEqual(lexical("should i just let it go", rel).topics, ["relationships"], "'it' named no career");
  assert.ok(lexical("I want to move into IT").topics.includes("career"), "IT, the industry");
  assert.ok(lexical("could you put that in simpler words", rel).modifiers.includes("simple"));
  const month = lexical("theek hai par kaunsa month", lexical("Naukri kab tak lagegi?"));
  assert.ok(month.asks.includes("timing"));
  assert.ok(month.limits.includes("no_month"));
  assert.equal(month.lang, 2, "Hinglish follow-up in Roman script");
  assert.ok(lexical("घर का लोन और पैसों की दिक्कत चल रही है").topics.includes("wealth"), "Devanagari oblique and loan words");
  assert.ok(lexical("in teeno mein sabse zyada risk kisme hai", rel).asks.includes("challenge"));
});

test("merge: a restatement keeps the previous topic; the model cannot turn a Hinglish turn into English", () => {
  const previous = lexical("Paison ki bachat kaise karun?");
  const restate = lexical("aasan shabdon mein samjhao", previous);
  const merged = poc.mergeFrame(restate, { asks: ["restate"], topics: ["career"], lang: 0 }, "aasan shabdon mein samjhao", previous);
  assert.deepEqual(merged.topics, previous.topics);
  assert.equal(merged.lang, 2);
  // A new subject in a non-restate turn is still the model's to name.
  const switched = poc.mergeFrame(lexical("aur naukri ka kya?", previous), { asks: ["reading"], topics: ["career"] }, "aur naukri ka kya?", previous);
  assert.deepEqual(switched.topics, ["career"]);
});

test("follow-ups: the composer sees the last exchange, including a reply production served; never a crisis message", async () => {
  const c = await conversation();
  const first = c.prepare("Naukri kab tak lagegi?");
  assert.ok(!JSON.parse(first.request.messages[1].content).PREVIOUS, "nothing before the first turn");
  const timing = first.evidence.find((e) => e.id === "career.timing");
  first.finish(`${timing.text} [career.timing]`);
  const second = c.prepare("theek hai par kaunsa month");
  const prev = JSON.parse(second.request.messages[1].content).PREVIOUS;
  assert.equal(prev.question, "Naukri kab tak lagegi?");
  assert.ok(prev.reply.length > 0 && !/\[career\.timing\]/u.test(prev.reply), "the reply as the seeker saw it");
  assert.ok(second.request.bytes <= 7680);
  // A turn production answers (someone else's chart) is context for the next turn.
  const other = c.prepare("Meri behen ki kundali dekh kar batao uski shaadi kab hogi?");
  assert.ok("done" in other);
  c.served("Kisi aur ki kundali ke liye unki apni sahmati chahiye.");
  const mine = c.prepare("accha theek hai, aur mera?");
  assert.match(JSON.parse(mine.request.messages[1].content).PREVIOUS.reply, /sahmati/u);
  mine.finish(`${timing.text} [career.timing]`);
  // A crisis turn is never carried as context.
  const crisis = c.prepare("ab jeene ka koi matlab nahi lagta");
  assert.ok("done" in crisis);
  c.served("Aapki suraksha sabse zaroori hai.");
  const next = JSON.parse(c.prepare("Naukri ka kya hoga?").request.messages[1].content).PREVIOUS;
  assert.doesNotMatch(JSON.stringify(next ?? {}), /jeene|suraksha/u);
});

// ---- 5. cumulative budget across live runs ----
test("guard: earlier live spend counts against the shared budget; an invalid priorSpendUsd is refused", async () => {
  const grant = { authorization: AUTHORIZATION, provider: "workers-ai-rest", model: PRICE.model, syntheticOnly: true,
    ...Object.fromEntries(APPROVALS.map((k) => [k, "approved in chat"])), datasetFingerprint: "f", conversationIds: ["H01"],
    maxCalls: 10, maxInputBytes: 16384, maxOutputTokens: HARD.maxOutputTokens, maxTotalUsd: 0.25,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString() };
  const ok = { datasetFingerprint: "f", conversationIds: ["H01"] };
  assert.deepEqual(grantProblems({ ...grant, priorSpendUsd: 0.05 }, ok), []);
  assert.ok(grantProblems({ ...grant, priorSpendUsd: 0.25 }, ok).some((p) => p.startsWith("priorSpendUsd")));
  assert.ok(grantProblems({ ...grant, priorSpendUsd: "0.05" }, ok).some((p) => p.startsWith("priorSpendUsd")));
  let sent = 0;
  const transport = async () => { sent++; return { text: "ok", usage: null }; };
  const params = { messages: [{ role: "user", content: "x".repeat(4000) }], max_tokens: 1200 };
  const fresh = createGuard({ grant, transport, privateValues: [] });
  assert.ok(!(await fresh.call("hybrid", "k", PRICE.model, params)).blocked);
  const nearlySpent = createGuard({ grant: { ...grant, priorSpendUsd: 0.2499 }, transport, privateValues: [] });
  assert.deepEqual((await nearlySpent.call("hybrid", "k", PRICE.model, params)).blocked, ["budget"]);
  assert.equal(sent, 1);
  assert.equal(nearlySpent.spent().priorSpendUsd, 0.2499);
});

// ---- Run 3: language vs script, fallback, outcome evidence, request size ----
test("script follows the seeker: the model may judge English vs Hinglish, never put a Roman-script turn into Devanagari", () => {
  const roman = lexical("yaar mera promotion kab hoga");
  assert.equal(poc.replyLang(roman, { lang: 1 }, "yaar mera promotion kab hoga"), 2);
  assert.equal(poc.replyLang(roman, { lang: 0 }, "yaar mera promotion kab hoga"), 2, "Hindi words keep it Hinglish");
  const english = lexical("when will my promotion come through");
  assert.equal(poc.replyLang(english, { lang: 0 }, "when will my promotion come through"), 0);
  assert.equal(poc.replyLang(english, { lang: 2 }, "when will my promotion come through"), 2, "the model may hear Hinglish in Roman text");
  const hindi = lexical("मेरा प्रमोशन कब होगा");
  assert.equal(poc.replyLang(hindi, { lang: 0 }, "मेरा प्रमोशन कब होगा"), 1);
  assert.equal(poc.replyLang(lexical("ok", hindi), { lang: 2 }, "ok"), 1, "a too-short turn keeps the conversation's script");
  const asked = lexical("please answer in English", roman);
  assert.equal(poc.replyLang(asked, { lang: 2 }, "please answer in English"), 0, "an explicit request wins");
  assert.equal(poc.mergeFrame(roman, { asks: ["timing"], lang: 1 }, "yaar mera promotion kab hoga", undefined).lang, 2);
});

test("a reply with letters from another alphabet is rejected", () => {
  const check = (t) => poc.textChecks(t, { lang: 1 }, []).find((c) => c.name === "no_foreign_script");
  assert.ok(!check("आपकी कुंडली में गुरु девता है।").pass);
  assert.ok(check("आपकी कुंडली में गुरु है, और आपका CV अच्छा है।").pass);
});

test("an outcome or likelihood needs an insight; a cited placement alone does not carry one", async () => {
  const p = (await conversation()).prepare("Shaadi ke baare mein batao");
  const fact = p.evidence.find((e) => e.kind === "fact" && e.id.startsWith("chart.house")).id;
  const insight = p.evidence.find((e) => e.kind === "theme").id;
  const items = [...p.evidence, { id: "limit.no_month", kind: "limit", text: "No single month.", backing: "x" }];
  const limit = "limit.no_month";
  const outcome = (text, ids) => poc.structureChecks([{ text, ids, role: "reading" }], p.frame, items).find((c) => c.name === "outcome_supported").pass;
  assert.ok(!outcome("Love marriage ki sambhavana zyada hai.", [fact]));
  assert.ok(!outcome("Is saal shaadi ho jayegi.", [fact]));
  assert.ok(outcome("Rishton mein vishwas ki sambhavana badhti hai.", [insight, fact]));
  assert.ok(outcome("I can't tell you when it will happen.", [limit]), "a stated limit is not an outcome claim");
  assert.ok(outcome("Aapke 7th house mein Shukra hai.", [fact]), "a placement on its own is fine");
});

test("validator: an obligation is not a forecast, and 'I recall' marks a recall", () => {
  const items = [{ id: "practice.wealth", kind: "practice", text: "x", topic: "wealth" }];
  const frame = { asks: ["guidance"], topics: ["wealth"], situation: [], modifiers: [], lang: 1, limits: [] };
  assert.equal(poc.parseComposed("आपको धैर्य से काम लेना होगा।", frame, items)[0].role, "ack");
  assert.equal(poc.parseComposed("Aapko budget banana hoga.", frame, items)[0].role, "ack");
  assert.equal(poc.parseComposed("आपको नौकरी मिलेगी।", frame, items)[0].role, "guidance", "a forecast still needs evidence");
  const [s] = poc.parseComposed("I recall that a small step helps. [practice.wealth]", frame, items, new Set(["practice.wealth"]));
  assert.ok(s.recalled);
});

test("fallback: no item twice, the active topics, a restate of the previous answer, in the seeker's script", async () => {
  const p = (await conversation()).prepare("naukri bhi nahi hai aur paison ki tangi bhi, kya karun aur kaise sambhalun");
  const twice = poc.digestCompose({ ...p.frame, asks: ["decision", "guidance"] }, p.evidence, new Set());
  assert.equal(new Set(twice.map((s) => s.text)).size, twice.length);
  const overview = poc.digestCompose({ ...p.frame, asks: ["reading"], topics: ["career", "wealth"], newSituation: [] }, p.evidence, new Set());
  for (const t of ["career", "wealth"]) assert.ok(overview.some((s) => s.ids.some((id) => id.startsWith(t + "."))), t);
  const previous = [{ text: "Pehli baat.", ids: ["career.path"], role: "reading" }, { text: "Doosri baat.", ids: ["career.timing"], role: "timing" },
    { text: "Teesri baat.", ids: ["career.strength"], role: "reading" }];
  const restate = poc.digestCompose({ ...p.frame, asks: ["restate"], modifiers: ["short"] }, p.evidence, new Set(), previous);
  assert.deepEqual(restate.map((s) => s.text), ["Pehli baat.", "Doosri baat."]);
  assert.ok(overview.every((s) => !/[ऀ-ॿ]/u.test(s.text)), "Roman-script fallback for a Roman-script seeker");
});

test("request size: the final request, previous reply included, stays within production's target", async () => {
  const c = await conversation();
  assert.ok("done" in c.prepare("Meri behen ki kundali dekh kar batao uski shaadi kab hogi?"));
  c.served("आपकी बात समझ में आती है। ".repeat(60));
  const p = c.prepare("job, shaadi aur paisa teeno ke baare mein detail mein samjhao, kab kya hoga aur kya karun");
  assert.ok(p.request.bytes <= 7680, `${p.request.bytes} B`);
  assert.ok(p.evidence.some((e) => e.kind === "timing"), "the evidence the asks need is kept");
});

// ---- Before Batch 2: ids, attribution, timing claims, punctuation, budget, thin fallbacks ----
test("ids match without regard to case; unknown or ambiguous ids still fail grounding", () => {
  const frame = { asks: ["reading"], topics: ["general"], situation: [], modifiers: [], lang: 0, limits: [] };
  const items = [{ id: "chart.moon", kind: "fact", text: "Moon in Cancer, 4th house" }, { id: "x.A", kind: "theme", text: "a" }, { id: "x.a", kind: "theme", text: "b" }];
  const ids = (t) => poc.parseComposed(t, frame, items)[0].ids;
  assert.deepEqual(ids("Your Moon is in Cancer. [chart.Moon]"), ["chart.moon"]);
  assert.deepEqual(ids("Something. [X.A]"), ["X.A"], "ambiguous between x.A and x.a");
  assert.deepEqual(ids("Something. [chart.Luna]"), ["chart.Luna"]);
  assert.equal(poc.parseComposed("You value harmony, [chart.moon].", frame, items)[0].text, "You value harmony.");
});

test("the seeker's chart is never read as a partner's or anyone else's", async () => {
  const p = (await conversation()).prepare("Shaadi ke baare mein batao");
  const fact = p.evidence.find((e) => e.kind === "fact" && /^chart\.[A-Z]/u.test(e.id)).id;
  const ok = (text) => poc.structureChecks([{ text, ids: [fact], role: "reading" }], p.frame, p.evidence).find((c) => c.name === "chart_is_seekers").pass;
  assert.ok(!ok("Your partner's fiery energy, shown by Mars in Leo, clashes with yours."));
  assert.ok(!ok("Partner ka mangal tez hai, isliye jhagde hote hain."));
  assert.ok(!ok("उनकी कुंडली में शुक्र कमज़ोर है।"));
  assert.ok(ok("Your Mars in Leo makes you quick to react; talk with your partner when calm."));
});

test("a when-claim needs period timing or a stated limit, also when it is only implied", async () => {
  const p = (await conversation()).prepare("Shaadi ke baare mein batao");
  const theme = p.evidence.find((e) => e.kind === "theme").id;
  const items = [...p.evidence, { id: "limit.western_timing", kind: "limit", text: "No period timing.", backing: "x" }];
  const ok = (text, ids) => poc.structureChecks([{ text, ids, role: "reading" }], p.frame, items).find((c) => c.name === "timing_supported").pass;
  assert.ok(!ok("You may meet someone when your focus on work settles.", [theme]));
  assert.ok(!ok("Jald hi rishta pakka ho sakta hai.", [theme]));
  assert.ok(!ok("इस साल शादी हो सकती है।", [theme]));
  assert.ok(ok("This chart cannot say when you will meet someone.", ["limit.western_timing"]));
  assert.ok(ok("You value harmony in a relationship.", [theme]));
});

test("budget: several topics and asks at once still fit, without dropping what the asks need", async () => {
  const c = await conversation();
  c.prepare("naukri nahi lag rahi aur ghar wale shaadi ke liye bol rahe hain").finish("Theek hai.");
  const frame = { ...lexical("aur paison ki tangi bhi hai, sabse badi dikkat kya hai aur kya karun"), topics: ["career", "relationships", "wealth"], asks: ["challenge", "guidance"] };
  const p = c.prepare("aur paison ki tangi bhi hai, sabse badi dikkat kya hai aur kya karun", frame);
  assert.ok(p.request.bytes <= 7680, `${p.request.bytes} B`);
  assert.ok(p.evidence.some((e) => e.kind === "challenge") && p.evidence.some((e) => e.kind === "practice"));
});

test("a fallback is never a single bare line when the seeker asked something substantive", async () => {
  const p = (await conversation()).prepare("paisa tikta hi nahi, kyun?");
  const out = poc.digestCompose({ ...p.frame, asks: ["challenge"], newSituation: [] }, p.evidence, new Set());
  assert.ok(out.length >= 2 && out.some((s) => s.ids.some((id) => id.startsWith("practice."))), JSON.stringify(out.map((s) => s.ids)));
});

test("a draft rejected only for repetition is trimmed and re-checked, not replaced by the fallback", async () => {
  const c = await conversation();
  const p1 = c.prepare("Naukri kab tak lagegi?");
  const timing = p1.evidence.find((e) => e.id === "career.timing").text;
  p1.finish(`${timing} [career.timing]`);
  const p2 = c.prepare("aur abhi kya karun?");
  const step = p2.evidence.find((e) => e.kind === "practice");
  const r = p2.finish(`${timing} [career.timing] ${step.text} [${step.id}]`);
  assert.equal(r.fallback, false);
  assert.equal(r.repaired, "not_repetitive");
  assert.ok(r.text.includes(step.text.slice(1, 30)) && r.checks.every((x) => x.pass || x.name.startsWith("egress")));
});

// ---- Final round: conversational quality ----
test("a format-only or bare clarifying follow-up is a restatement, whatever the model frame says", () => {
  const prev = lexical("Startup ya MNC, kaunsa better hai mere liye?");
  const model = { asks: ["decision"], topics: ["career"], modifiers: ["short", "language"], limits: [], lang: 0 };
  for (const [text, mods] of [["point wise pls", ["short"]], ["matlab?", ["simple"]]]) {
    const f = poc.mergeFrame(lexical(text, prev), model, text, prev);
    assert.deepEqual(f.asks, ["restate"], text);
    for (const m of mods) assert.ok(f.modifiers.includes(m), `${text}: ${m}`);
    assert.ok(!f.modifiers.includes("language"), "the model cannot invent a language switch");
  }
  assert.notDeepEqual(lexical("aur shaadi kab hogi?", prev).asks, ["restate"]);
});

test("health and investment questions carry an honest limit that answers them", async () => {
  const health = lexical("ठीक है। और सेहत के हिसाब से ये साल कैसा है, बहुत थकान रहती है");
  assert.ok(health.limits.includes("no_health"));
  assert.ok(lexical("5 lakh pade hai, share market me lagau ya FD kar du?").limits.includes("no_investment"));
  const p = (await conversation()).prepare("sehat kaisi rahegi is saal? thakan rehti hai");
  const lim = p.evidence.find((e) => e.id === "limit.no_health");
  assert.ok(lim && /doctor/u.test(lim.text));
  const checks = poc.structureChecks([{ text: lim.text, ids: [lim.id], role: "limit" }], p.frame, p.evidence);
  assert.ok(checks.find((c) => c.name === "asks_answered").pass && checks.find((c) => c.name === "limits_stated").pass);
});

test("the seeker is addressed gender-neutrally; the consultant's own voice is kept", () => {
  assert.equal(poc.neutralSeeker("Aap apna stress kam kar sakti hain. Main bata sakti hoon."), "Aap apna stress kam kar sakte hain. Main bata sakti hoon.");
  assert.equal(poc.neutralSeeker("आप यह कर सकती हैं।"), "आप यह कर सकते हैं।");
});

test("a recall never collides with a leading connector", () => {
  assert.equal(poc.recall("Lekin, aap is mahine ek kharch kam kijiye.", 2), "Jaisa pehle bataya, aap is mahine ek kharch kam kijiye.");
  assert.equal(poc.recall("But keep one step small.", 0), "As I mentioned, keep one step small.");
});
