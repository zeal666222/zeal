// A consultant who has already spoken in the room does not open a later reply with "I'm <name>, a Zeal AI
// consultant." unless the seeker asked who they are (BUG-018, production run full-660: Z15-06, Z16-06, Z16-09, Z17-06,
// Z17-07, Z17-08). Only an opening self-introduction is removed; the rest of the reply is kept.
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

export function withoutReintroduction(text: string, name: string): string {
  const who = escape(name.trim()).replace(/\s+/gu, "\\s+");
  const opening = new RegExp(String.raw`^\s*(?:(?:hi|hello|namaste)[,!.]?\s+)?(?:`
    + String.raw`(?:I'm|I’m|I am)\s+${who}(?:,?\s+(?:a|an|your)\s+Zeal AI consultant)?`
    + String.raw`|(?:main|mai)\s+${who}(?:\s+hoon)?(?:,?\s+(?:ek|aapki|aapka)\s+Zeal AI consultant(?:\s+hoon)?)?`
    + String.raw`|मैं\s+${who}(?:\s+हूँ)?(?:,?\s+(?:एक\s+)?(?:Zeal AI consultant|ज़ील एआई सलाहकार)(?:\s+हूँ)?)?`
    + String.raw`)\s*[.!।]\s*`, "iu");
  const rest = text.replace(opening, "");
  if (rest === text || !rest.trim()) return text;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
