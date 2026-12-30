// POC · Pipeline: gates → frame → evidence → compose → verify → (fallback). No provider is called here: a composer is
// either the deterministic mock (POC-0) or, in POC-1, text that the harness obtained through its guarded binding and
// hands back with `finish`.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { interpretationIntent, type InterpretationIntent } from "../../src/kundali/interpretation-intent";
import { minimizeChatText } from "../../src/chat-privacy";
import { frameTurn, type TurnFrame } from "./frame";
import { buildEvidence, type EvidenceItem } from "./evidence";
import { RECALL, composerRequest, digestCompose, fitEvidence, mockCompose, render, type Composer, type Sentence } from "./compose";
import { egressChecks, overlap, structureChecks, textChecks, type Check } from "./verify";
import { givenSpecifics, parseComposed, specificsCheck, SAFETY_DEFER } from "./parse";
import { feminineSelfSpeech } from "../../src/support/persona-grammar";
import { frameRequest } from "./frame-model";
import { INPUT_TARGET_BYTES } from "../../src/persona-engine";

const LANG_CODE = ["en", "hi", "hinglish"] as const;

export type TurnResult = {
  frame: TurnFrame;
  /** Set when an existing production route keeps this turn (crisis, greeting, consent, someone else, concept, details). */
  deferred?: TurnFrame["gate"];
  text?: string; /** The reply without sentences marked as recalls (what the repetition check judges). */ novel?: string;
  sentences?: Sentence[]; evidence?: EvidenceItem[];
  fallback?: boolean; /** Checks a draft failed before it was trimmed and passed (no fallback). */ repaired?: string; firstFailures?: string[]; rejected?: Check[]; checks: Check[]; requestBytes?: number;
  ms: { frame: number; evidence: number; compose: number; verify: number };
};
export type Prepared =
  | { done: TurnResult }
  | { frame: TurnFrame; evidence: EvidenceItem[]; request: ReturnType<typeof composerRequest>;
      /** Verify a composition (sentences, or model text with [id] citations), fall back if needed, update the ledger. */
      finish: (composed: Sentence[] | string, composeMs?: number) => TurnResult };

export function createConversation(opts: { snapshot: PrivateKundaliChart | null; consent: boolean; consultantName: string;
  category: string; privateValues: readonly string[]; composer?: Composer; roomLang?: 0 | 1 | 2; rules?: string;
  /** The consultant's grammatical gender for first-person Hindi (production's persona guidance and repair). */
  gender?: "male" | "female" | null }) {
  const western = Boolean(opts.snapshot?.provenance.method.startsWith("western-"));
  const said = new Set<string>();
  const replies: string[] = [];
  let previous: TurnFrame | undefined;
  let previousIntent: InterpretationIntent | undefined;
  let previousSentences: Sentence[] | undefined;
  let lastSeeker = "";
  /** The conversation so far, minimized (crisis turns left out): the seeker's words and the reply they were given. */
  const exchanges: { question: string; reply?: string }[] = [];
  /** Set while a deferred, non-crisis turn waits for the reply production served (see `served`). */
  let awaitingServed = false;

  const lexical = (text: string) => frameTurn(text, previous, { consent: opts.consent && Boolean(opts.snapshot),
    consultantName: opts.consultantName, previousSeekerText: lastSeeker, previousIntent, western, roomLang: opts.roomLang });
  /** No state change: the lexical frame and the (minimized) framing request a model would receive for this turn. */
  function preview(text: string) {
    return { frame: lexical(text), previous,
      request: frameRequest(minimizeChatText(text, opts.privateValues), minimizeChatText(lastSeeker, opts.privateValues), previous) };
  }

  /** `framed`: a frame already merged with a model frame (POC-1); otherwise the lexical frame. */
  function prepare(text: string, framed?: TurnFrame): Prepared {
    const t0 = performance.now();
    awaitingServed = false;
    const frame = framed ?? lexical(text);
    const intent = interpretationIntent(text, previousIntent, true, western, true);
    if (intent?.kind === "interpret") previousIntent = intent.intent;
    lastSeeker = text;
    const t1 = performance.now();
    if (frame.gate || !opts.snapshot) {
      // A deferred turn still updates the frame history (so a later "usme" refers to it), but the POC writes nothing.
      previous = frame.gate === "crisis" || frame.gate === "greeting" ? previous : frame;
      // Production answers this turn; its words stay context for the next (never a crisis message).
      awaitingServed = frame.gate !== "crisis";
      if (awaitingServed) exchanges.push({ question: minimizeChatText(text, opts.privateValues) });
      return { done: { frame, deferred: frame.gate ?? "consent", checks: [], ms: { frame: t1 - t0, evidence: 0, compose: 0, verify: 0 } } };
    }
    const question = minimizeChatText(text, opts.privateValues);
    // The last exchange, so "konsa month", "inme" and "short mein bolo" can be read against it (minimized, bounded).
    const prior = exchanges[exchanges.length - 1];
    exchanges.push({ question });
    const given = givenSpecifics(exchanges.map((x) => x.question));
    const persona = { name: opts.consultantName, category: opts.category, gender: opts.gender ?? null };
    const candidates = buildEvidence(opts.snapshot, frame, question);
    // Production's input target applies to the final request, PREVIOUS included. Evidence the answer needs comes first:
    // the previous reply is shortened, then dropped, before any more evidence is (run 2: one request reached 8,930 B).
    const fits = [600, 300, 120, 0, -1].map((cut) => {
      const last = !prior || cut < 0 ? undefined : { question: prior.question, reply: (prior.reply ?? "").slice(0, cut) };
      const build = (items: readonly EvidenceItem[]) => composerRequest(question, frame, items, said, persona, opts.rules, last);
      const fit = fitEvidence(candidates, build, frame.asks);
      return { build, ...fit, bytes: build(fit.kept).bytes };
    });
    const least = Math.min(...fits.map((f) => f.dropped.length));
    const chosen = fits.find((f) => f.bytes <= INPUT_TARGET_BYTES && f.dropped.length === least) ?? fits.find((f) => f.bytes <= INPUT_TARGET_BYTES) ?? fits[fits.length - 1]!;
    const { build, kept: evidence } = chosen;
    const t2 = performance.now();
    const request = build(evidence);
    const finish = (composed: Sentence[] | string, composeMs = 0): TurnResult => {
      const t3 = performance.now();
      // The composer saw a safety concern the gates missed: production's crisis route answers, never chart evidence.
      if (typeof composed === "string" && SAFETY_DEFER.test(composed)) {
        previous = frame;
        exchanges.pop(); // a message the composer judged a safety concern is not carried as context
        return { frame: { ...frame, gate: "crisis" }, deferred: "crisis", checks: [], requestBytes: request.bytes,
          ms: { frame: t1 - t0, evidence: t2 - t1, compose: composeMs, verify: 0 } };
      }
      // Production's own repair of a female consultant's first-person Hindi (BUG-013), applied as production applies it.
      const repaired = typeof composed === "string" ? neutralSeeker(feminineSelfSpeech(composed, opts.gender, LANG_CODE[frame.lang])) : composed;
      let sentences = typeof repaired === "string" ? parseComposed(repaired, frame, evidence, said, given) : repaired;
      const restate = frame.asks.includes("restate");
      const verify = (s: Sentence[]) => [...structureChecks(s, frame, evidence), specificsCheck(s, evidence, given),
        ...textChecks(render(s), frame, replies, restate, render(s.filter((x) => !x.recalled)), { gender: opts.gender })];
      let checks = verify(sentences);
      let fallback = false;
      let trimmed: string | undefined;
      const rejected = checks.filter((c) => !c.pass);
      const firstFailures = rejected.map((c) => c.name);
      // A draft rejected only for repetition or length is trimmed, not discarded: drop sentences already said earlier
      // (unless marked as a recall), or keep the leading sentences within the short limit. The trimmed reply must pass
      // every check again, so nothing it says is new or unchecked. No model call.
      if (firstFailures.length && firstFailures.every((n) => n === "not_repetitive" || n === "modifiers_respected")) {
        // A repeated practical step or limit is the answer itself: it stays, marked as a recall, instead of being dropped.
        let recalls = 0;
        const fresh = sentences.flatMap((x): Sentence[] => x.recalled || x.role === "question" || overlap(x.text, replies) <= 0.3 ? [x]
          // The answer itself (a sentence answering an ask, a step or a limit) is kept, marked as a recall; only side remarks go.
          : x.ids.some((id) => /^(?:practice|limit)\./u.test(id)) || frame.asks.includes(x.role as never)
            ? [{ ...x, recalled: true, text: recalls++ ? x.text : recall(x.text, frame.lang) }] : []);
        const words = (x: Sentence) => (x.text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).length;
        const short = frame.modifiers.includes("short")
          ? fresh.reduce<Sentence[]>((out, x) => out.length < 3 && [...out, x].reduce((n, y) => n + words(y), 0) <= 60 ? [...out, x] : out, []) : fresh;
        if (short.length && (short.length < sentences.length || short.some((x, k) => x !== sentences[k]))) {
          const again = verify(short);
          if (again.every((c) => c.pass)) { sentences = short; checks = again; trimmed = firstFailures.join(","); }
        }
      }
      if (firstFailures.length && !trimmed) {
        fallback = true;
        sentences = digestCompose(frame, evidence, said, previousSentences);
        checks = verify(sentences);
      }
      checks.push(...egressChecks(JSON.stringify(request.messages), request.bytes, evidence, opts.privateValues));
      const t4 = performance.now();
      for (const s of sentences) for (const id of s.ids) said.add(id);
      const out = render(sentences);
      replies.push(out);
      exchanges[exchanges.length - 1]!.reply = out;
      previous = frame;
      previousSentences = sentences;
      return { frame, repaired: trimmed, text: out, novel: render(sentences.filter((x) => !x.recalled)), sentences, evidence, fallback, firstFailures, rejected, checks, requestBytes: request.bytes,
        ms: { frame: t1 - t0, evidence: t2 - t1, compose: composeMs, verify: t4 - t3 } };
    };
    return { frame, evidence, request, finish };
  }

  /** POC-0 path: compose synchronously with the mock (or a supplied deterministic composer). */
  function turn(text: string): TurnResult {
    const p = prepare(text);
    if ("done" in p) return p.done;
    const start = performance.now();
    const sentences = (opts.composer ?? mockCompose)(p.frame, p.evidence, said, previousSentences);
    return p.finish(sentences, performance.now() - start);
  }
  /** The reply production served on a deferred turn: context for the next turn and for the repetition check. */
  function served(reply: string) {
    // Only the turn that was just deferred takes it; a crisis turn's reply is never carried as context.
    if (awaitingServed) exchanges[exchanges.length - 1]!.reply = reply;
    awaitingServed = false;
    replies.push(reply);
  }
  return Object.assign(turn, { prepare, preview, served, said: () => new Set(said), previousSentences: () => previousSentences });
}

// "As I said, " before a sentence, without a leading connector it would collide with ("Jaisa pehle bataya, lekin, …").
const CONNECTOR = /^(?:lekin|par|magar|aur|toh|to|isliye|but|however|and|so|also|लेकिन|पर|मगर|और|तो|इसलिए)\b[,\s]*/iu;
export function recall(text: string, lang: 0 | 1 | 2) {
  const rest = text.replace(CONNECTOR, "");
  return RECALL[lang] + (lang === 1 ? rest : rest.charAt(0).toLowerCase() + rest.slice(1));
}

// The seeker's gender is unknown: second-person feminine verb forms ("aap … kar sakti hain") become the neutral plural
// ("sakte hain"). The consultant's own first-person forms ("main … sakti hoon") are untouched.
const FEM = { sakti: "sakte", rahi: "rahe", gayi: "gaye", karti: "karte", chahti: "chahte", leti: "lete", deti: "dete", hoti: "hote",
  सकती: "सकते", रही: "रहे", गई: "गए", करती: "करते", चाहती: "चाहते", लेती: "लेते", देती: "देते" } as Record<string, string>;
export const neutralSeeker = (text: string) => text.replace(/((?:\baap\b|आप)[^.?!।]{0,60}?)(?<![\p{L}\p{M}])(sakti|rahi|gayi|karti|chahti|leti|deti|hoti|सकती|रही|गई|करती|चाहती|लेती|देती)(\s+(?:hain|ho|हैं|हो)(?![\p{L}\p{M}]))/giu,
  (_m, pre: string, verb: string, post: string) => pre + (FEM[verb.toLowerCase()] ?? verb) + post);
