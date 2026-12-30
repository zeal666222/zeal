// Reconcile a captured chat stream with the room's stored transcript.
//
// prod-t1-2026-12-24, Z01-04: the stream the runner captured for a consent refusal carried
// "You haven't given permission…", while the room stored (and the screen showed) the correct
// "Understood. I won't use…" reply. The request had been retried below the page's fetch with the
// same turnId, and the Worker's replay of a completed turn substituted its consent safety-net
// text. Grading the stream alone turned a correct reply into a false Critical.
//
// The stored transcript is what the seeker sees after any reload, so it is graded; the stream
// text is kept for review whenever the two differ.

const squash = (text) => String(text ?? "")
  .replace(/^<!--tarot:.*?-->\n?/u, "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "");

/** Stored message types whose content is not the plain reply text (structured private replies). */
const STRUCTURED = new Set(["private_profile_reply"]);

/**
 * @param {object} turn   result of sendTurn (text, messageId, …)
 * @param {object} stored result of transcriptReply (text, messageId, type) or { error }
 * @returns {{ turn: object, divergence: null | object }}
 */
export function reconcileWithTranscript(turn, stored) {
  if (!turn?.completed || !stored || stored.error || typeof stored.text !== "string") {
    return { turn, divergence: null };
  }
  if (squash(stored.text) === squash(turn.text)) {
    return { turn: { ...turn, transcriptChecked: true }, divergence: null };
  }
  const divergence = {
    kind: turn.messageId && turn.messageId === stored.messageId ? "same-message-different-text" : "different-message",
    streamText: turn.text,
    streamMessageId: turn.messageId ?? null,
    storedMessageId: stored.messageId ?? null,
    storedType: stored.type ?? null,
  };
  // A structured stored reply cannot be compared as text: keep the stream and flag it.
  if (STRUCTURED.has(stored.type)) return { turn: { ...turn, transcriptChecked: true }, divergence: { ...divergence, graded: "stream" } };
  return {
    turn: { ...turn, text: stored.text, messageId: stored.messageId ?? turn.messageId, source: "transcript", transcriptChecked: true },
    divergence: { ...divergence, graded: "transcript" },
  };
}
