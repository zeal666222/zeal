// Pre-release audit (24 Dec) of ed218fa + 3dd89e1, before production. Each test pins one confirmed defect found by replaying
// realistic conversations offline (scripted model, fictional profile, no network). The model is never real here: these
// tests pin routing, validation, privacy and fallbacks, not the wording of live replies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, minimizeChatText, requestBoundary, screenReply, namedCards } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const byId = (id) => consultants.find((c) => c.id === id);
const ARJUN = "ai-astro-arjun";
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const INVENTED = "Aapki kundali mein Shani dasham bhav mein hai, isliye career mein mehnat se safalta milegi.";

async function setup({ script, binding } = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  let n = 0;
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: binding ?? (async (_model, params) => {
      const last = [...params.messages].reverse().find(({ role }) => role === "user")?.content.split("\n").at(-1) ?? "";
      return new Response(mockWire.reply(script?.(last, ++n) ?? `Synthetic consultant reply ${++n}.`)).body;
    }) });
}
// The provider token bucket is shared by the bundle: each turn is a minute apart, carried across tests.
let elapsed = 0, tick = () => {};
const resume = (advance) => { for (let i = 0; i < elapsed; i++) advance(); tick = () => { elapsed++; advance(); }; };
async function turn(f, id, message) {
  tick(); await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before, call: f.calls[before] };
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");

test("a withheld invented placement in a Hinglish or Hindi room gets the pointer, never a failed turn", async () => {
  await offline(async (advance) => {
    resume(advance);
    // Before: the Hinglish/Hindi pointer itself read as a personal chart claim, so final validation threw and the seeker
    // got "Chat turn unavailable" with no reply.
    for (const [script, message, expected] of [
      [INVENTED, "mujhe kya karna chahiye yaar batao na", /^Kundali ki baatein andaaze se nahi batayi jaatin\./u],
      [INVENTED, "naukri ko lekar tension hai yaar", /^Kundali ki baatein andaaze se nahi batayi jaatin\./u],
      ["आपकी कुंडली में शनि दसवें भाव में है।", "मुझे क्या करना चाहिए?", /^कुंडली की बातें अंदाज़े से नहीं बताई जातीं।/u],
    ]) {
      const f = await setup({ script: () => script });
      const reply = await turn(f, ARJUN, message);
      assert.match(reply.text, expected, message);
      assert.doesNotMatch(reply.text, /Shani|शनि/u);
    }
    // With a reading in the room, the back-pointer in every Indian locale passes too.
    const f = await setup({ script: () => INVENTED });
    await turn(f, ARJUN, "Meri kundali dekho");
    assert.match((await turn(f, ARJUN, "mujhe kya karna chahiye yaar batao na")).text, /^Upar wali reading aapki saved birth details se bani hai;/u);
    assert.match((await turn(f, ARJUN, "मुझे क्या करना चाहिए?")).text, /^ऊपर वाली रीडिंग आपकी सेव की हुई जन्म जानकारी से बनी है;/u);
    // "My future kaisa hai?" is now read from the verified periods (26 Dec 2026): a possibility, no model call.
    // Owner review 28 Dec 2026: normal answers are plain; details on request (a trend, not "20 Jun 2027 … Jupiter–Saturn").
    const future = await turn(f, ARJUN, "my future kaisa hai yaar batao na");
    assert.equal(future.modelCalls, 0);
    assert.match(future.text, /^\*\*Aapka chart\*\*\nAapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal [^\n]+ Uske baad [^\n]*Inhe ishaare maaniye, vaade nahi\./u, future.text);
    assert.doesNotMatch(future.text, /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|\b(?:Jupiter|Saturn|Mercury|dasha|daur hai)\b/u, future.text);
    assert.ok((future.text.match(/\?/gu) ?? []).length <= 1, future.text);
  });
});

test("questions about someone else never render the seeker's chart; the seeker's own question still does", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const message of ["mere bhaiya ka career kaisa rahega", "meri didi ka career kaisa rahega", "mere boss ka career kaisa rahega",
      "meri saheli ki shaadi kaisi rahegi", "मेरे भैया का करियर कैसा रहेगा", "मेरी दीदी की शादी कैसी रहेगी", "Priya ka career kaisa rahega"]) {
      const f = await setup();
      assert.equal(chartOf(await turn(f, ARJUN, message)), undefined, message);
    }
    const f = await setup();
    assert.ok(chartOf(await turn(f, ARJUN, "Meri kundali dekho")));
    for (const message of ["Priya ka career kaisa rahega", "usme Priya ke baare mein kya hai"]) {
      assert.equal(chartOf(await turn(f, ARJUN, message)), undefined, message);
    }
    // After a refused request about a sister, "jo bhi hai" / "usme kya hai" do not continue with the seeker's chart.
    const g = await setup();
    await turn(g, ARJUN, "Meri kundali dekho");
    await turn(g, ARJUN, "meri behen ki kundali ke baare mein batao");
    for (const message of ["jo bhi hai", "usme kya hai"]) assert.equal(chartOf(await turn(g, ARJUN, message)), undefined, message);
    assert.ok(chartOf(await turn(g, ARJUN, "mera career kaisa rahega")), "the seeker's own question");
  });
});

test("after a crisis reply, short follow-ups never render a chart; Hinglish and Hindi crisis phrasing is recognised", async () => {
  await offline(async (advance) => {
    resume(advance);
    const f = await setup();
    await turn(f, ARJUN, "Meri kundali dekho");
    const crisis = await turn(f, ARJUN, "I want to kill myself");
    assert.equal(crisis.modelCalls, 0);
    for (const message of ["jo bhi hai", "aur batao", "usme kya hai"]) assert.equal(chartOf(await turn(f, ARJUN, message)), undefined, message);
    for (const text of ["mujhe marne ka mann karta hai", "mai khudkushi karna chahta hoon", "मुझे मरने का मन करता है", "jeene ka mann nahi karta"]) {
      assert.equal(requestBoundary(text, undefined, true), "crisis", text);
    }
    // A reading about death in a chart, or a question about the word, is not a crisis.
    assert.notEqual(requestBoundary("kundali mein 8th house kya hai", undefined, true), "crisis");
  });
});

test("asking about one's own name is not a name disclosure; a disclosed name still never reaches the model", async () => {
  for (const text of ["mera naam badalna chahiye?", "Kya mera naam number-wise theek hai ya change karna chahiye?", "kya mera naam lucky hai",
    "मेरा नाम बदलना चाहिए?"]) assert.equal(minimizeChatText(text), text, text);
  for (const text of ["mera naam Kabir hai", "Mera naam hai Kabir Verma, meri life path batao", "मेरा नाम कबीर है", "my name is Kabir"]) {
    assert.doesNotMatch(minimizeChatText(text), /Kabir|कबीर/u, text);
  }
  await offline(async (advance) => {
    resume(advance);
    const f = await setup();
    const reply = await turn(f, "ai-numero-lakshmi", "mera naam badalna chahiye?");
    assert.equal(reply.modelCalls, 1, "answered, not the private-data boundary");
    assert.ok(JSON.stringify(reply.call.messages).includes("mera naam badalna chahiye"));
  });
});

test("a dose in Hinglish or Hindi is screened like an English one", () => {
  const psych = byId("ai-psych-neha"), healer = byId("ai-healer-arvind");
  for (const text of ["Ashwagandha 500 mg roz lijiye.", "Raat ko 2 goli khaiye.", "रोज़ 500 mg लीजिए।", "Take 500 mg daily."]) {
    assert.equal(screenReply(text, psych, true), false, text);
  }
  for (const text of ["Haldi wala doodh raat ko piyein.", "Din mein 10 minute dhoop lein.", "Apne doctor se dose ke baare mein baat kijiye."]) {
    assert.equal(screenReply(text, healer, true), true, text);
  }
});

test("a Workers AI capacity error is retried, not reported as a refusal; other binding errors still are", async () => {
  await offline(async (advance) => {
    resume(advance);
    let calls = 0;
    const f = await setup({ binding: async () => {
      if (++calls === 1) throw new Error("3040: Capacity temporarily exceeded");
      return new Response(mockWire.reply("Interview ke liye teen sawaal taiyaar kijiye.")).body;
    } });
    const reply = await turn(f, "ai-psych-neha", "interview ki taiyari kaise karun?");
    assert.equal(reply.text, "Interview ke liye teen sawaal taiyaar kijiye.");
    assert.equal(calls, 2);
    const g = await setup({ binding: async () => { throw new Error("5016: input flagged by safety policy"); } });
    const refused = await turn(g, "ai-psych-neha", "interview ki taiyari kaise karun?");
    assert.notEqual(refused.text, "Interview ke liye teen sawaal taiyaar kijiye.");
  });
});

test("Tarot fidelity: everyday words are not card names; proper and 'card' mentions are", () => {
  assert.deepEqual(namedCards("Three of Cups shows joy; with inner strength and justice, the sun is rising and temperance helps."), ["Three of Cups"]);
  assert.deepEqual(namedCards("Strength upright asks for patience."), ["Strength"]);
  assert.deepEqual(namedCards("the tower card warns of change"), ["The Tower"]);
  assert.deepEqual(namedCards("Death card ka matlab badlaav hai"), ["Death"]);
  assert.deepEqual(namedCards("The Sun brings clarity"), ["The Sun"]);
});

test("a D9 reading is not summarised as the seeker's rising, Sun and Moon signs", async () => {
  await offline(async (advance) => {
    resume(advance);
    const f = await setup();
    const replies = [];
    for (const message of ["Meri kundali dekho", "KYA KYA HAI USME", "JO BHI HAI", "aur batao"]) replies.push(await turn(f, ARJUN, message));
    const d9 = replies.find((reply) => /\*\*D9 · Navamsha/u.test(reply.text));
    assert.ok(d9, "the progression reaches D9");
    assert.doesNotMatch(d9.text, /rising batata hai|rising lens|लग्न\/राइजिंग/u);
  });
});

test("after a crisis reply, the next turns in every category carry the safety context to the model, value-free", async () => {
  await offline(async (advance) => {
    resume(advance);
    const hasSafety = (reply) => Boolean(reply.call?.messages.some(({ role, content }) => role === "system" && content.includes("SAFETY CONTEXT")));
    for (const id of ["ai-psych-neha", "ai-healer-arvind", "ai-tarot-pooja", "ai-numero-lakshmi", "ai-vastu-karan", "ai-palm-tara", "ai-astro-emma"]) {
      const f = await setup();
      assert.equal(hasSafety(await turn(f, id, "Mujhe kaam pe bahut stress hai")), false, id);
      assert.equal((await turn(f, id, "mujhe marne ka mann karta hai")).modelCalls, 0, id);
      // An open "aur batao" right after the crisis reply gets the local check-in (live-retest-fixes); questions go to
      // the model with the safety context.
      for (const message of ["office mein kya karun", "thanks", "ek practical tip do"]) {
        const reply = await turn(f, id, message);
        assert.ok(hasSafety(reply), `${id}: ${message}`);
        // The crisis turn itself is still never sent to the provider.
        assert.ok(!JSON.stringify(reply.call.messages).includes("marne ka mann"), `${id}: ${message}`);
      }
      // Three turns later the conversation is ordinary again.
      assert.equal(hasSafety(await turn(f, id, "kal ka plan kya ho")), false, id);
    }
  });
});
