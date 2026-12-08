import { astrologer } from "./astrologer";
import { healer } from "./healer";
import { numerologist } from "./numerologist";
import { palmist } from "./palmist";
import { psychologist } from "./psychologist";
import { tarot } from "./tarot";
import { vastu } from "./vastu";

export const personaDrafts = [...astrologer, ...tarot, ...numerologist, ...healer, ...palmist, ...psychologist, ...vastu];
const byId = new Map(personaDrafts.map((draft) => [draft.configuration.consultantId, draft]));

export const personaDraftFor = (id: string) => byId.get(id);
