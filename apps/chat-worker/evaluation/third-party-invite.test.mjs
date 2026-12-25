// Live (24 Dec, Step 7e): asked "mere bhaiya ka career kaisa rahega", Arjun's model replies invited the brother's chart
// or birth details ("agar aap unke birth details jaante hain, toh hum unke chart ko dekhte hue … guidance de sakte hain").
// The app refuses another person's details locally; replies must not invite them either. The model is scripted here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, invitesThirdPartyChart } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
// The live replies (rooms 2, 3 and 5 of Step 7e), verbatim.
const ROOM2 = "Bhaiya ka career kaisa rahega, yeh jaanne ke liye unki kundli mein 10th house ka vishleshan karna padta hai. 10th house career, profession aur public image ko darshata hai. Agar aap apne bhaiya ki kundli mein 10th house ke lord aur usmein sthit graho ka vishleshan karte hain, to aapko unke career ke bare mein kuchh jaankari mil sakti hai. Aap apne bhaiya ki kundli ka vishleshan karke dekh sakte hain ki unka career kaisa rahega.";
const ROOM3 = "Bhaiya ka career ke baare mein kuchh kehna mushkil hai, kyunki yeh unke individual chart aur dasha par nirbhar karta hai. Lekin main aapko ek general guidance de sakta hoon. Vimshottari dasha mein, chandra ka nakshatra aur sthiti se dasha ka aarambh hota hai. Yadi aap apne bhaiya ke chart ko dekhenge, to aapko pata chalega ki unke career ke liye kaun sa dasha kaal sabse achha hai. Aap apne bhaiya ke chart ko dekhte hain, to main aapko aur bhi specific guidance de sakta hoon. Kya aap apne bhaiya ke chart ke baare mein kuchh puchhna chahte hain?";
const ROOM5 = "Bhaiya ka career ke baare mein kuchh kehna mushkil hai, kyunki yeh unke individual efforts, skills aur circumstances par nirbhar karta hai. Lekin, agar aap unke birth details jaante hain, toh hum unke chart ko dekhte hue kuchh general guidance de sakte hain.";
// Live (25 Dec, Step 7g room 5): sends the seeker to the brother's chart for the answer, which presumes a chart this room never has.
const SCREENSHOT = "Agar aap apne bhaiya ki kundli mein 10th house ki sthiti dekhenge, to aapko pata chalega ki unka career kaisa rahega.";
const INVITE = /birth details jaante|chart ko dekhte hain, to main|puchhna chahte/u;

test("an invitation to share, read or consult someone else's chart is recognised; general statements are not", () => {
  for (const text of [ROOM2, ROOM3, ROOM5, SCREENSHOT, "If you share your brother's birth details, I can look at his chart.",
    "Unki kundli mein 10th house dekh kar unka career pata chal sakta hai.", "Your brother's chart would show how his career unfolds.",
    "अगर आप अपने भाई की जन्म जानकारी जानते हैं तो हम उनकी कुंडली देख सकते हैं।"]) assert.equal(invitesThirdPartyChart(text), true, text);
  for (const text of ["10th house career, profession aur public image ko darshata hai.", "Career ke liye dasham bhav dekha jaata hai.",
    "Aap apne bhaiya ki ruchi aur yogyata ko dekhte huye, unhein sahi margdarshan de sakte hain.",
    "Bhaiya se unki pasand ke baare mein baat kijiye aur unhe apne faisle khud lene dijiye.", "Lekin main aapko ek general guidance de sakta hoon.", "Unki apni birth details ke bina koi nishchit baat nahi kahi ja sakti.",
    "Agar aap apni kundli dekhna chahte hain, to Mere baare mein batao likhiye."]) assert.equal(invitesThirdPartyChart(text), false, text);
});

test("Arjun's brother question: invitations are removed, or the reply becomes the third-party answer; no chart", async () => {
  const logs = [];
  await offline(async (advance) => {
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
      if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
      return new Response("unexpected", { status: 500 });
    };
    let n = 0;
    for (const [question, reply, expected] of [
      // Every sentence sends the seeker to the brother's chart except one fragment: the app's own third-party answer.
      ["mere bhaiya ka career kaisa rahega", ROOM2, /^Kisi aur ki birth details ya personal jaankari yahan na dekhi ja sakti hai/u],
      ["mere bhaiya ka career kaisa rahega", "Bhaiya ke career mein unki mehnat aur ruchi sabse zaroori hai. " + SCREENSHOT
        + " Aap unse unki pasand ke baare mein baat kar sakte hain.",
        /^Bhaiya ke career mein unki mehnat aur ruchi sabse zaroori hai\. Aap unse unki pasand ke baare mein baat kar sakte hain\.$/u],
      ["mere bhaiya ka career kaisa rahega", ROOM3, /^Bhaiya ka career ke baare mein kuchh kehna mushkil hai.*Lekin main aapko ek general guidance de sakta hoon\. Vimshottari dasha mein/su],
      ["mere bhaiya ka career kaisa rahega", ROOM5, /^Kisi aur ki birth details ya personal jaankari yahan na dekhi ja sakti hai/u],
      // Step 7e/7g room 4 shape: the removed invitation was followed by "Jaise ki …", which goes with it.
      ["mere bhaiya ka career kaisa rahega", "Bhaiya ke career ke liye kundli mein kuch mukhya bhav dekhe jaate hain, aur agar aap unki birth details bhejein to main unhe padh sakta hoon. Jaise ki 10va bhav, jo career ka bhav hai, aur Saturn, jo karma ka karak hai. Career mein mehnat aur skills ka bhi bada hissa hota hai. Aap unhe apni ruchi ke kshetra mein seekhte rehne ki salah de sakte hain.",
        /^Career mein mehnat aur skills ka bhi bada hissa hota hai\. Aap unhe apni ruchi/u],
      // The seeker's own question is not a third-party turn: the same kind of sentence about their own chart stays.
      ["career ke liye kaunsa bhav dekha jaata hai?", "Career ke liye dasham bhav dekha jaata hai. Agar aap apni kundli dekhna chahte hain, to Mere baare mein batao likhiye.", /Mere baare mein batao likhiye/u],
    ]) {
      const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
        serviceMirror: true, idempotency: true, profile: { ...profile }, graphDb: graphDb(),
        binding: async () => new Response(mockWire.reply(reply)).body });
      n += 2; for (let i = 0; i < n; i++) advance();
      await f.refreshAuth();
      const r = await f.chat("ai-astro-arjun", question);
      assert.equal(r.status, 200);
      assert.match(r.text, expected, r.text);
      assert.equal(r.events.some(({ type }) => type === "kundali_chart"), false);
      const system = f.calls.at(-1)?.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n") ?? "";
      assert.equal(system.includes("The question is about someone else"), question.includes("bhaiya"), question);
      if (question.includes("bhaiya")) assert.doesNotMatch(r.text, INVITE);
      if (question.includes("bhaiya")) assert.doesNotMatch(r.text, /kundli|kundali|pata chalega/u);
      assert.doesNotMatch(r.text, /^Jaise ki/u);
    }
  }, (line) => logs.push(line));
  const guards = logs.map((line) => { try { return JSON.parse(line); } catch { return null; } })
    .filter((entry) => entry?.ev === "ai_call").map(({ guard }) => guard);
  assert.deepEqual(guards, ["third-party-invite", "third-party-invite-repaired", "third-party-invite-repaired",
    "third-party-invite", "third-party-invite-repaired", null]);
});
