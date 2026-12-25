import { aboutOtherPerson } from "./interpretation-intent";

// Someone else's birth details or chart are never read here (the local third-party refusal). Live (24 Dec), model
// replies to "mere bhaiya ka career kaisa rahega" still invited them: "agar aap unke birth details jaante hain, toh hum
// unke chart ko dekhte hue … guidance de sakte hain", "Kya aap apne bhaiya ke chart ke baare mein kuchh puchhna
// chahte hain?". A sentence is an invitation when it names another person, their chart or birth data, and asks for it,
// conditions on having it, offers to read it, or sends the seeker to it for the answer ("agar aap apne bhaiya ki kundli
// mein 10th house dekhenge, to aapko pata chalega ki unka career kaisa rahega", live 25 Dec): that presumes a chart
// this room never has. General statements ("career ke liye dasham bhav dekha jaata hai") are not invitations.
const CHART_DATA = /\b(?:birth ?(?:details?|data|time|date|chart|place)|date of birth|dob|time of birth|janm?a?m? ?(?:tithi|samay|sthan|vivaran|patri|kundli|kundali|details?)|kund[a]?li|kundli|charts?|horoscope|natal|patri)\b|जन्म|कुंडली|कुण्डली|पत्री/iu;
const INVITES = [
  // Asks for the details: share, send, give, tell, write.
  /\b(?:share|send|give|provide|upload|enter|bhej\p{L}*|batay?\p{L}*|bataiye|batao|batayein|de(?:in|n|ijiye|dijiye|do)|likh(?:iye|ein|o|en))\b|(?:भेज|बताइए|बताएँ|बताएं|दीजिए|दें|लिखें|शेयर)/iu,
  // Conditions on having them: "if you know his birth details", "agar aapke paas unki kundli hai".
  /\b(?:agar|if|yadi|jab)\b[^.?!।]{0,80}\b(?:jaant\p{L}*|jant\p{L}*|pata hai|pata ho|know|have|has|paas)\b|(?:अगर|यदि)[^.?!।]{0,80}(?:जानते|पता है|पास)/iu,
  // Offers to read them: "main … guidance de sakta hoon", "we can look at", "I could read".
  /\b(?:main|mai|hum|i|we)\b[^.?!।]{0,80}\b(?:sakta|sakti|sakte|can|could|will|would|karunga|karungi|karenge)\b|(?:मैं|हम)[^.?!।]{0,80}(?:सकता|सकती|सकते)/iu,
  // Asks whether they want to ask about it: "Kya aap … chart ke baare mein puchhna chahte hain?"
  /\b(?:puchh\p{L}*|pooch\p{L}*|ask|discuss|baat kar\p{L}*)\b|पूछ/iu,
  // Sends the seeker to it for the answer: "… dekhenge, to pata chalega", "vishleshan karke dekh sakte hain ki unka
  // career kaisa rahega", "jaanne ke liye unki kundli …", "their chart will show how …".
  /\b(?:pata chal\p{L}*|jaankari mil\p{L}*|jaan(?:ne|na|enge|oge|\s+sak\p{L}*)|maloom\p{L}*|dekh(?:enge|oge|iye|ein|kar|\s+kar|ke)|vishleshan\s+kar\p{L}*|(?:will|would|can|could)\s+(?:show|tell|reveal)|you(?:'ll|\s+will|\s+would|\s+can)\s+(?:know|see|find out|learn))\b|पता चल|जान सक|जानने|देखेंगे|विश्लेषण कर/iu,
];
// Third-person forms the routing pattern does not need ("unke", "uske", "inke"), used only inside this check.
const THIRD_PERSON = /\b(?:unke|uske|inke|iske|unhe|unhein|unko|usko|him|them)\b|(?:उनके|उसके|उनकी|उसकी|उनका|उसका|उन्हें)/iu;
const sentences = (text: string) => text.split(/(?<=[.!?।])\s+|\n+/u).filter((sentence) => sentence.trim());
/** A sentence of the reply invites another person's birth details or chart, or offers to read them. */
export const invitesThirdPartyChart = (text: string) => sentences(text.normalize("NFKC")).some((sentence) =>
  (aboutOtherPerson(sentence) || THIRD_PERSON.test(sentence)) && CHART_DATA.test(sentence) && INVITES.some((pattern) => pattern.test(sentence)));
