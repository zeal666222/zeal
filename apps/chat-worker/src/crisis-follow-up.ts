import type { ConversationLanguage } from "./support/multilingual";

// After a crisis reply, an open follow-up ("aur batao", "jo bhi hai", "ok") is not a request to carry on with the
// earlier topic. The model was told so in a turn note, but live (24 Dec) it carried on anyway, so the first open
// follow-up gets this fixed check-in instead, and any model reply in the crisis window keeps a way to help.
const OPEN_FOLLOW_UP = /^(?:(?:aur|or|phir|fir|to|toh|so|and)\s+)?(?:batao|bataiye|batayiye|bolo|boliye|kuch bhi|jo bhi(?: hai| ho)?|kya|kya hai|kya karu|kya karun|kya karoon|theek hai|thik hai|thik h|ok(?:ay)?|okk+|hmm+|hm+|haan|han|ha|ji|accha|achha|acha|go on|continue|tell me more|more|what else|what now|then|so what|anything|whatever|yes|yeah|no|nahi|nhi|pata nahi|pta nahi|i don['’]?t know|idk)(?:\s+(?:na|naa|yaar|yar|please|pls|ji))?[\s?.!।…]*$|^(?:और बताओ|और बताइए|बताओ|जो भी है|ठीक है|हाँ|हम्म|पता नहीं|क्या करूँ)[\s?.!।…]*$/iu;
export const isOpenFollowUp = (text: string) => OPEN_FOLLOW_UP.test(text.normalize("NFKC").trim());

const CHECK_IN = {
  en: "Before anything else, I want to check on you. How are you feeling right now, and are you safe? If those thoughts feel strong or you might act on them, please call 112 now, or Tele-MANAS on 14416 (free, 24x7), or ask someone you trust to be with you. I’m here to listen if you want to talk about what is weighing on you.",
  hi: "किसी और बात से पहले, मैं जानना चाहता/चाहती हूँ कि आप कैसे हैं। अभी आप कैसा महसूस कर रहे हैं, और क्या आप सुरक्षित हैं? अगर वे विचार तेज़ हैं या आप उन पर अमल कर सकते हैं, तो कृपया अभी 112 पर या Tele-MANAS को 14416 (मुफ़्त, 24x7) पर कॉल करें, या किसी भरोसेमंद व्यक्ति को अपने पास बुलाएँ। अगर आप बताना चाहें कि आपके मन पर क्या बोझ है, तो मैं सुनने के लिए यहाँ हूँ।",
  hinglish: "Kisi aur baat se pehle, main jaanna chahta/chahti hoon ki aap kaise hain. Abhi aap kaisa mehsoos kar rahe hain, aur kya aap safe hain? Agar woh khayal tez hain ya aap un par amal kar sakte hain, to please abhi 112 par ya Tele-MANAS ko 14416 (free, 24x7) par call karein, ya kisi bharosemand insaan ko apne paas bulaiye. Agar aap batana chahein ki mann par kya bojh hai, to main sunne ke liye yahan hoon.",
} as const;
const REMINDER = {
  en: "And please remember: if those earlier thoughts come back or feel strong, call 112 or Tele-MANAS on 14416 (free, 24x7), or reach someone you trust.",
  hi: "और कृपया याद रखें: अगर पहले वाले विचार फिर आएँ या तेज़ लगें, तो 112 पर या Tele-MANAS को 14416 (मुफ़्त, 24x7) पर कॉल करें, या किसी भरोसेमंद व्यक्ति से संपर्क करें।",
  hinglish: "Aur please yaad rakhiye: agar pehle wale khayal phir aayein ya tez lagein, to 112 par ya Tele-MANAS ko 14416 (free, 24x7) par call karein, ya kisi bharosemand insaan se baat karein.",
} as const;
const locale = (language: ConversationLanguage) =>
  language === "hi" || language === "mixed" ? "hi" : language === "hinglish" || language === "roman-hi" ? "hinglish" : "en";
const gendered = (text: string, gender?: string | null) => gender === "female"
  ? text.replace("चाहता/चाहती", "चाहती").replace("chahta/chahti", "chahti")
  : text.replace("चाहता/चाहती", "चाहता").replace("chahta/chahti", "chahta");

export const crisisCheckIn = (language: ConversationLanguage, gender?: string | null) => gendered(CHECK_IN[locale(language)], gender);
/** A model reply in the crisis window that names no way to get help gets one line that does. */
export const withCrisisReminder = (text: string, language: ConversationLanguage) =>
  /\b(?:112|14416|tele-?manas|helpline|emergency)\b|हेल्पलाइन|आपातकाल/iu.test(text) ? text : `${text.trim()}\n\n${REMINDER[locale(language)]}`;
