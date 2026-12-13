import { pickSpread, drawCards, FULL_DECK, SPREADS, type WorkerDrawnCard, type SpreadKey } from "./tarot-deck";

type Card = WorkerDrawnCard["card"] & { isReversed: boolean; position: string };
export interface TarotSpreadPayload {
  spread: SpreadKey;
  spreadName: string;
  cards: Card[];
  userMessage: string;
}

export function buildTarotSSEEvent(payload: TarotSpreadPayload) {
  return { type: "tarot_spread", ...payload };
}

export function tarotFacts(payload: TarotSpreadPayload) {
  return {
    deck: "Rider–Waite–Smith",
    spread: payload.spreadName,
    cards: payload.cards.map(({ id, name, isReversed, position, upright, reversed }) =>
      ({ id, name, orientation: isReversed ? "reversed" : "upright", position,
        editorialMeaning: isReversed ? reversed : upright })),
  };
}

export function drawTarot(userMessage: string, consultantId?: string): TarotSpreadPayload {
  const spread = pickSpread(userMessage, consultantId);
  const definition = SPREADS[spread];
  return {
    spread,
    spreadName: definition.name,
    cards: drawCards(definition.count, [...definition.positions])
      .map(({ card, isReversed, position }) => ({ ...card, isReversed, position })),
    userMessage,
  };
}

// Only called for assistant-owned tarot_spread rows from this room. Rebuild
// canonical names and positions from the deck rather than trusting stored text.
export function restoreTarot(content: string): TarotSpreadPayload | undefined {
  const match = /^<!--tarot:([^\n]{1,12000}?)-->\n/.exec(content);
  if (!match) return;
  try {
    const value = JSON.parse(match[1]!);
    if (!value || !Object.hasOwn(SPREADS, value.spread)) return;
    const spread = value.spread as SpreadKey;
    const definition = spread === "celtic" && value.cards?.length === 5
      ? { count: 5, name: "Five-card cross (earlier draw)",
          positions: ["Present", "Challenge", "Subconscious", "Recent Past", "Possible Future"] }
      : SPREADS[spread];
    if (!Array.isArray(value.cards) || value.cards.length !== definition.count) return;
    const cards: Card[] = [];
    for (const [index, item] of value.cards.entries()) {
      const card = FULL_DECK.find(({ id }) => id === item?.id);
      if (!card || typeof item.isReversed !== "boolean" || item.position !== definition.positions[index]
        || cards.some(({ id }) => id === card.id)) return;
      cards.push({ ...card, isReversed: item.isReversed, position: definition.positions[index]! });
    }
    return { spread, spreadName: definition.name, cards, userMessage: "" };
  } catch {
    return;
  }
}
