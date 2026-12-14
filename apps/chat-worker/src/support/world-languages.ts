import { explicitLanguage, type ConversationLanguage } from "./multilingual";

export type WorldLanguage =
  | "Arabic" | "Spanish" | "Japanese" | "German" | "French" | "Mandarin"
  | "Portuguese" | "Italian" | "Russian" | "Thai" | "Urdu" | "Nepali"
  | "Tamil" | "Telugu" | "Kannada" | "Malayalam" | "Bengali" | "Gujarati"
  | "Marathi" | "Punjabi" | "Rajasthani" | "Garhwali" | "Bhojpuri" | "Sinhalese"
  | "Kikuyu" | "Xhosa" | "Twi";

export type MajorWorldLanguage =
  | "Arabic" | "Spanish" | "Japanese" | "German" | "French" | "Mandarin"
  | "Portuguese" | "Italian" | "Russian" | "Thai" | "Urdu";

const WORLD_NAMES: WorldLanguage[] = [
  "Arabic", "Spanish", "Japanese", "German", "French", "Mandarin",
  "Portuguese", "Italian", "Russian", "Thai", "Urdu", "Nepali",
  "Tamil", "Telugu", "Kannada", "Malayalam", "Bengali", "Gujarati",
  "Marathi", "Punjabi", "Rajasthani", "Garhwali", "Bhojpuri", "Sinhalese",
  "Kikuyu", "Xhosa", "Twi",
];

const QUOTED = (text: string) =>
  text.normalize("NFKC")
    .replace(/```[\s\S]*?(?:```|$)|`[^`]*`|“[^”]*”|"[^"]*"|‘[^’]*’|(?<!\p{L})'[^'\n]+'|^\s*>[^\n]*/gmu, " ");

const explicitPattern = (names: string, extra?: string) => new RegExp(
  String.raw`(?:(?:reply|answer|respond|write|speak|explain|continue|switch|use|prefer)\s+(?:to\s+)?(?:in\s+)?|^\s*(?:in\s+)?)(?:${names})\b(?!\s+(?:astrology|tarot|numerology|palmistry|vastu|healing|reiki|tradition|history|culture|terms?|names?|words?|system|grammar|literature))|\b(?:${names})\s+(?:mein|me|only|please)\b|\bin\s+(?:${names})(?=\s*(?:[.!?।]|$))${extra ? "|" + extra : ""}`,
  "iu",
);

const EXPLICIT_ALIASES: [RegExp, WorldLanguage | "en" | "hi"][] = [
  [explicitPattern("arabic", "بالعربية"), "Arabic"],
  [explicitPattern("spanish|español", String.raw`\ben español\b`), "Spanish"],
  [explicitPattern("japanese|nihongo", "日本語で"), "Japanese"],
  [explicitPattern("german|deutsch", String.raw`\bauf deutsch\b`), "German"],
  [explicitPattern("french|français", String.raw`\ben français\b`), "French"],
  [explicitPattern("mandarin|chinese", "用中文"), "Mandarin"],
  [explicitPattern("portuguese|português", String.raw`\bem português\b`), "Portuguese"],
  [explicitPattern("italian|italiano", String.raw`\bin italiano\b`), "Italian"],
  [explicitPattern("russian", "по-русски"), "Russian"],
  [explicitPattern("thai", "ภาษาไทย"), "Thai"],
  [explicitPattern("urdu", "اردو میں"), "Urdu"],
  [explicitPattern("nepali", "नेपालीमा"), "Nepali"],
  [explicitPattern("tamil", "தமிழில்"), "Tamil"],
  [explicitPattern("telugu", "తెలుగులో"), "Telugu"],
  [explicitPattern("kannada", "ಕನ್ನಡದಲ್ಲಿ"), "Kannada"],
  [explicitPattern("malayalam", "മലയാളത്തിൽ"), "Malayalam"],
  [explicitPattern("bengali|bangla", "বাংলায়"), "Bengali"],
  [explicitPattern("gujarati", "ગુજરાતીમાં"), "Gujarati"],
  [explicitPattern("marathi", "मराठीत"), "Marathi"],
  [explicitPattern("punjabi", "ਪੰਜਾਬੀ ਵਿੱਚ"), "Punjabi"],
  [explicitPattern("sinhala|sinhalese"), "Sinhalese"],
  [explicitPattern("hindi", "हिंदी में|हिन्दी में"), "hi"],
  [explicitPattern("english", "अंग्रेजी में"), "en"],
];

const LATIN_MARKERS: [WorldLanguage, RegExp][] = [
  ["Spanish", /\b(?:hola|qué|cómo|puedo|puedes|quiero|sobre|cuál|cuándo|gracias|por favor|según|carta|astrología|tarot)\b/giu],
  ["French", /\b(?:bonjour|salut|comment|puis-je|pouvez|je voudrais|merci|s'il vous plaît|quel|quelle|avec|pourquoi|tirage)\b/giu],
  ["German", /\b(?:hallo|guten|wie|kann ich|können sie|bitte|danke|über|welche|warum|horoskop|bedeutet)\b/giu],
  ["Portuguese", /\b(?:olá|oi|como|posso|pode|quero|obrigado|obrigada|por favor|qual|sobre|leitura|cartas)\b/giu],
  ["Italian", /\b(?:ciao|buongiorno|come|posso|vorrei|grazie|per favore|quale|cos'è|significa|numerologia)\b/giu],
];

export function detectExplicitWorldLanguage(text: string): WorldLanguage | "en" | "hi" | undefined {
  const clean = QUOTED(text);
  let best: { index: number; lang: WorldLanguage | "en" | "hi" } | undefined;
  for (const [pattern, lang] of EXPLICIT_ALIASES) {
    const m = pattern.exec(clean);
    if (m && (!best || m.index > best.index)) {
      best = { index: m.index, lang };
    }
  }
  return best?.lang;
}

export function inferWorldLanguage(text: string, supportedLanguages: string[]): WorldLanguage | undefined {
  const clean = QUOTED(text);
  const supports = (lang: string) => supportedLanguages.some((s) => s.toLowerCase() === lang.toLowerCase());
  if (/\p{Script=Arabic}/u.test(clean)) return supports("Urdu") && !supports("Arabic") ? "Urdu" : "Arabic";
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(clean)) return "Japanese";
  if (/\p{Script=Han}/u.test(clean)) return supports("Japanese") && !supports("Mandarin") ? "Japanese" : "Mandarin";
  if (/\p{Script=Cyrillic}/u.test(clean)) return "Russian";
  if (/\p{Script=Thai}/u.test(clean)) return "Thai";
  if (/\p{Script=Tamil}/u.test(clean)) return "Tamil";
  if (/\p{Script=Telugu}/u.test(clean)) return "Telugu";
  if (/\p{Script=Kannada}/u.test(clean)) return "Kannada";
  if (/\p{Script=Malayalam}/u.test(clean)) return "Malayalam";
  if (/\p{Script=Bengali}/u.test(clean)) return "Bengali";
  if (/\p{Script=Gujarati}/u.test(clean)) return "Gujarati";
  if (/\p{Script=Gurmukhi}/u.test(clean)) return "Punjabi";
  if (/\p{Script=Sinhala}/u.test(clean)) return "Sinhalese";

  // Require >= 2 Latin-script language markers so a single foreign name or loanword never flips English.
  for (const [lang, pattern] of LATIN_MARKERS) {
    const matches = clean.match(pattern);
    if (matches && matches.length >= 2) return lang;
  }
  return undefined;
}

export function resolveWorldLanguage(
  request: string,
  history: string[],
  supportedLanguages: string[],
  convSource: string,
): WorldLanguage | undefined {
  const explicit = detectExplicitWorldLanguage(request);
  if (explicit === "en" || explicit === "hi") return undefined;
  if (explicit) return explicit;
  if (convSource === "current-explicit") return undefined;

  // Explicit instructions survive connective follow-ups and consent confirmations.
  const recent = history.slice(-12).reverse();
  for (const turn of recent) {
    const choice = detectExplicitWorldLanguage(turn);
    if (choice === "en" || choice === "hi") return undefined;
    if (choice) return choice;
    if (explicitLanguage(turn)) return undefined;
  }
  const inferred = inferWorldLanguage(request, supportedLanguages);
  if (inferred) return inferred;
  if (convSource === "current-message") return undefined;

  for (const turn of recent) {
    const prevInferred = inferWorldLanguage(turn, supportedLanguages);
    if (prevInferred) return prevInferred;
  }
  return undefined;
}

export function defaultNativeWorldLanguage(nativeLanguage: string | null | undefined): WorldLanguage | undefined {
  if (!nativeLanguage) return undefined;
  const n = nativeLanguage.trim().toLowerCase();
  if (n === "chinese" || n === "mandarin") return "Mandarin";
  if (n === "sinhala" || n === "sinhalese") return "Sinhalese";
  return WORLD_NAMES.find((w) => w.toLowerCase() === n);
}

export function nativeOpenerText(params: {
  name: string;
  category: string;
  specialties: string[];
  nativeLanguage: string | null | undefined;
  isWestern: boolean;
  isVedic: boolean;
  language: ConversationLanguage;
  worldLang?: WorldLanguage;
  hasHistory: boolean;
}): string {
  const { name, category, specialties, nativeLanguage, isWestern, isVedic, language, worldLang, hasHistory } = params;
  const focus = specialties.slice(0, 2).join(" & ");
  const focusEn = focus ? ` focusing on ${focus}` : "";
  const focusHi = focus ? ` (${focus})` : "";

  const targetWorld = worldLang ?? (!hasHistory ? defaultNativeWorldLanguage(nativeLanguage) : undefined);
  if (targetWorld) {
    const focusTag = focus ? ` (${focus})` : "";
    const templates: Record<WorldLanguage, string> = {
      Arabic: `مرحباً، أنا ${name} من Zeal، أقدّم إرشاداً بالذكاء الاصطناعي${focusTag}. يسعدني الإجابة عن أسئلتك في هذا التخصص في أي وقت.`,
      Spanish: `Hola, soy ${name}, guía de IA en Zeal${focusTag}. Pregúntame lo que quieras explorar dentro de esta tradición cuando estés listo.`,
      Japanese: `こんにちは、ZealのAIガイドの${name}です${focusTag}。この伝統や専門分野について、いつでもお気軽にご質問ください。`,
      German: `Hallo, ich bin ${name}, ein KI-Guide auf Zeal${focusTag}. Stellen Sie mir jederzeit Ihre Fragen zu dieser Tradition.`,
      French: `Bonjour, je suis ${name}, guide IA sur Zeal${focusTag}. Posez-moi votre question quand vous le souhaitez.`,
      Mandarin: `你好，我是 Zeal 的 AI 顾问 ${name}${focusTag}。欢迎随时向我提问，一起探讨相关传统与视角。`,
      Portuguese: `Olá, sou ${name}, guia de IA no Zeal${focusTag}. Pode me perguntar quando quiser explorar esta tradição.`,
      Italian: `Ciao, sono ${name}, guida IA su Zeal${focusTag}. Chiedimi pure quando vuoi esplorare questa tradizione.`,
      Russian: `Здравствуйте, я ${name}, AI-гид на Zeal${focusTag}. Задайте свой вопрос, когда будете готовы.`,
      Thai: `สวัสดีค่ะ ดิฉัน ${name} ผู้ช่วย AI บน Zeal${focusTag} สอบถามเรื่องที่ต้องการได้เลยค่ะ`,
      Urdu: `السلام علیکم، میں ${name} ہوں — Zeal پر آپ کی AI رہنما${focusTag}۔ جب چاہیں اپنا سوال پوچھیں۔`,
      Nepali: `नमस्ते, म ${name} हुँ — Zeal मा तपाईंको AI मार्गदर्शक${focusTag}। जब चाहनुहुन्छ आफ्नो प्रश्न सोध्नुहोस्।`,
      Tamil: `வணக்கம், நான் ${name} — Zeal-இல் உங்கள் AI வழிகாட்டி${focusTag}. இந்த மரபு சார்ந்த உங்கள் கேள்விகளை எப்போது வேண்டுமானாலும் கேளுங்கள்.`,
      Telugu: `నమస్కారం, నేను ${name} — Zeal లో మీ AI మార్గదర్శిని${focusTag}. ఈ సంప్రదాయానికి సంబంధించిన మీ ప్రశ్నలను ఎప్పుడైనా అడగండి.`,
      Kannada: `ನಮಸ್ಕಾರ, ನಾನು ${name} — Zeal ನಲ್ಲಿ ನಿಮ್ಮ AI ಮಾರ್ಗದರ್ಶಿ${focusTag}. ಈ ಸಂಪ್ರದಾಯದ ಕುರಿತು ನಿಮ್ಮ ಪ್ರಶ್ನೆಗಳನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ.`,
      Malayalam: `നമസ്കാരം, ഞാൻ ${name} — Zeal-ലെ നിങ്ങളുടെ AI മാർഗ്ഗദർശി${focusTag}. ഈ പാരമ്പര്യത്തെക്കുറിച്ച് നിങ്ങളുടെ ചോദ്യങ്ങൾ എപ്പോൾ വേണമെങ്കിലും ചോദിക്കാം.`,
      Bengali: `নমস্কার, আমি ${name} — Zeal-এ আপনার AI গাইড${focusTag}। এই ঐতিহ্য ও আপনার প্রশ্ন নিয়ে যখন খুশি জিজ্ঞাসা করুন।`,
      Gujarati: `નમસ્તે, હું ${name} છું — Zeal પર તમારી AI માર્ગદર્શક${focusTag}. આ પરંપરા વિશે તમારો પ્રશ્ન ક્યારેય પણ પૂછી શકો છો.`,
      Marathi: `नमस्कार, मी ${name} आहे — Zeal वर तुमची AI मार्गदर्शक${focusTag}. या परंपरेविषयी तुमचा प्रश्न केव्हाही विचारा.`,
      Punjabi: `ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ${name} ਹਾਂ — Zeal 'ਤੇ ਤੁਹਾਡੀ AI ਗਾਈਡ${focusTag}। ਜਦੋਂ ਚਾਹੋ ਆਪਣਾ ਸਵਾਲ ਪੁੱਛੋ।`,
      Rajasthani: `खम्मा घणी, मैं ${name} हूँ — Zeal पर आपरी AI गाइड${focusTag}। जद चाओ आपणो सवाल पूछ सको हो।`,
      Garhwali: `नमस्कार, मैं ${name} छौं — Zeal पर तुमारो AI गाइड${focusTag}। जब भी चावा अपणो सवाल पूछ सकदा।`,
      Bhojpuri: `प्रणाम, हम ${name} हईं — Zeal पर राउर AI गाइड${focusTag}। जब मन करे तब आपन सवाल पूछीं।`,
      Sinhalese: `ආයුබෝවන්, මම ${name} — Zeal හි ඔබේ AI මාර්ගෝපදේශක${focusTag}. ඔබට අවශ්‍ය ඕනෑම විටක ප්‍රශ්නයක් අසන්න.`,
      Kikuyu: `Wĩ mwega, nĩ niĩ ${name} — mũtongoria waku wa AI thĩinĩ wa Zeal${focusTag}. Ũria kĩũria gĩaku rĩrĩa wenda.`,
      Xhosa: `Molo, ndingu-${name} — umkhokeli wakho we-AI kwi-Zeal${focusTag}. Buza umbuzo wakho nanini na xa ulungile.`,
      Twi: `Akwaaba, me din de ${name} — wo AI kyerɛkyerɛfo wɔ Zeal${focusTag}. Bisa w’asɛm bere biara a wopɛ.`,
    };
    return templates[targetWorld];
  }

  const openerByCategory: Record<string, [string, string, string]> = {
    ASTROLOGER: isWestern ? [
      `Hi, I'm ${name}, an AI Western astrology guide on Zeal${focusEn}. Share your birth details or ask about your natal chart, placements, or transits whenever you're ready.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI पाश्चात्य ज्योतिष गाइड${focusHi}। जब चाहें अपने जन्म विवरण या नेटल चार्ट के बारे में पूछें।`,
      `Hi, main ${name} hoon — Zeal par aapki AI Western astrology guide${focusHi}. Jab chahein apni birth details ya natal chart ke bare mein poochein.`,
    ] : isVedic ? [
      `Namaste, I'm ${name}, an AI Vedic astrology guide on Zeal${focusEn}. Ask a question or share your birth details whenever you'd like to explore your chart.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI वैदिक ज्योतिष गाइड${focusHi}। जब भी चाहें, अपना प्रश्न या जन्म विवरण साझा करें।`,
      `Namaste, main ${name} hoon — Zeal par aapki AI Vedic astrology guide${focusHi}. Jab chahein apna sawal ya birth details share karein.`,
    ] : [
      `Hi, I'm ${name}, an AI astrology guide on Zeal${focusEn}. Ask a question whenever you'd like to explore this tradition.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI ज्योतिष गाइड${focusHi}। जब चाहें इस परंपरा से जुड़ा अपना प्रश्न पूछें।`,
      `Hi, main ${name} hoon — Zeal par aapki AI astrology guide${focusHi}. Jab chahein is parampara se juda apna sawal poochein.`,
    ],
    TAROT: [
      `Hi, I'm ${name}, an AI tarot guide on Zeal${focusEn}. Ask a question or ask me to draw a Rider–Waite–Smith spread whenever you're ready.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI टैरो गाइड${focusHi}। जब तैयार हों, अपना सवाल पूछें या कार्ड निकालने को कहें।`,
      `Hi, main ${name} hoon — Zeal par aapki AI tarot guide${focusHi}. Jab ready hon, sawal poochein ya spread draw karne ko kahein.`,
    ],
    NUMEROLOGIST: [
      `Hi, I'm ${name}, an AI numerology guide on Zeal${focusEn}. Ask about Life Path, Expression, or Personal Year numbers whenever you're ready.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI अंकशास्त्र गाइड${focusHi}। जीवन पथ, नामांक या व्यक्तिगत वर्ष के बारे में पूछ सकते हैं।`,
      `Hi, main ${name} hoon — Zeal par aapki AI numerology guide${focusHi}. Life Path, Expression ya Personal Year ke bare mein pooch sakte hain.`,
    ],
    PALMIST: [
      `Hi, I'm ${name}, an AI palmistry guide on Zeal${focusEn}. Share the palm line or hand shape you'd like to reflect on.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI हस्तरेखा गाइड${focusHi}। जिस रेखा या हाथ के आकार पर विचार करना है, वह साझा करें।`,
      `Hi, main ${name} hoon — Zeal par aapki AI palmistry guide${focusHi}. Jis line ya hand shape par baat karni hai, woh batayein.`,
    ],
    VASTU: [
      `Namaste, I'm ${name}, an AI Vastu guide on Zeal${focusEn}. Share the room and direction you're considering.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI वास्तु गाइड${focusHi}। जिस कमरे और दिशा के बारे में सोचना है, वह बताएं।`,
      `Namaste, main ${name} hoon — Zeal par aapki AI Vastu guide${focusHi}. Jis room aur direction ke bare mein poochna hai, woh batayein.`,
    ],
    PSYCHOLOGIST: [
      `Hi, I'm ${name}, a nonclinical AI reflection guide on Zeal${focusEn}. Share what's on your mind or ask for a structured reflection exercise.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर गैर-चिकित्सीय AI चिंतन गाइड${focusHi}। जो मन में है साझा करें या कोई अभ्यास पूछें।`,
      `Hi, main ${name} hoon — Zeal par nonclinical AI reflection guide${focusHi}. Jo mann mein hai share karein ya koi exercise poochein.`,
    ],
    HEALER: [
      `Hi, I'm ${name}, an AI wellness and mindfulness guide on Zeal${focusEn}. Let me know what you'd like to focus on or ask for a grounding exercise.`,
      `नमस्ते, मैं ${name} हूँ — Zeal पर आपकी AI वेलनेस और माइंडफुलनेस गाइड${focusHi}। जिस विषय पर ध्यान देना है बताएं या ग्राउंडिंग अभ्यास पूछें।`,
      `Hi, main ${name} hoon — Zeal par aapki AI wellness aur mindfulness guide${focusHi}. Jis cheez par focus karna hai batayein ya grounding exercise poochein.`,
    ],
  };
  const row = openerByCategory[category] ?? openerByCategory.ASTROLOGER!;
  return row[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]!;
}

export type DeterministicKey =
  | "intake_consent"
  | "intake_ready_vedic"
  | "intake_ready_western"
  | "intake_other"
  | "intake_form"
  | "intake_pob_unresolved"
  | "intake_unknown"
  | "intake_start_offer"
  | "intake_saved"
  | "profile_unsupported"
  | "profile_saved"
  | "tool_unavailable"
  | "tradition_disclaimer"
  | "chart_unavailable"
  | "boundary_private"
  | "boundary_identity"
  | "boundary_blocked"
  | "boundary_reset";

const WORLD_PHRASES: Record<DeterministicKey, Partial<Record<MajorWorldLanguage, string>>> = {
  intake_consent: {
    Arabic: "يمكنك اختيار ما إذا كان يُسمح للمستشارين المؤهلين باستخدام بياناتك المحفوظة في نموذج الملف الشخصي الخاص.",
    Spanish: "Puedes elegir si los consultores elegibles pueden usar tus datos guardados en el formulario del perfil privado.",
    Japanese: "保存された生年月日情報を対象コンサルタントが使用できるかどうかは、プライベートプロフィール設定から選択できます。",
    German: "Sie können im privaten Profilformular festlegen, ob berechtigte Berater Ihre gespeicherten Daten verwenden dürfen.",
    French: "Vous pouvez choisir dans le formulaire de profil privé si les consultants éligibles peuvent utiliser vos informations enregistrées.",
    Mandarin: "你可以在私人资料表单中选择是否允许符合条件的顾问使用你保存的出生信息。",
    Portuguese: "Você pode escolher no formulário de perfil privado se os consultores elegíveis podem usar seus dados salvos.",
    Italian: "Puoi scegliere nel modulo del profilo privato se i consulenti idonei possono usare i tuoi dati salvati.",
    Russian: "Вы можете выбрать в форме приватного профиля, могут ли подходящие консультанты использовать ваши сохранённые данные.",
    Thai: "คุณสามารถเลือกได้ในแบบฟอร์มโปรไฟล์ส่วนตัวว่าจะอนุญาตให้ที่ปรึกษาที่มีสิทธิ์ใช้ข้อมูลที่บันทึกไว้หรือไม่",
    Urdu: "آپ پرائیویٹ پروفائل فارم میں منتخب کر سکتے ہیں کہ آیا اہل مشیر آپ کی محفوظ تفصیلات استعمال کر سکتے ہیں۔",
  },
  intake_ready_vedic: {
    Arabic: "مخططات D1 و D9 الخاصة بك جاهزة في لوحة الكوندالي الخاصة.",
    Spanish: "Tus cartas D1 y D9 están listas en tu panel privado.",
    Japanese: "D1およびD9チャートがプライベートチャートパネルに準備できました。",
    German: "Ihre D1- und D9-Diagramme stehen im privaten Chart-Bereich bereit.",
    French: "Vos thèmes D1 et D9 sont prêts dans votre panneau privé.",
    Mandarin: "你的 D1 与 D9 星盘已在私人星盘面板中生成。",
    Portuguese: "Seus mapas D1 e D9 estão prontos no painel privado.",
    Italian: "I tuoi temi D1 e D9 sono pronti nel pannello privato.",
    Russian: "Ваши карты D1 и D9 готовы в приватной панели.",
    Thai: "แผนภูมิ D1 และ D9 ของคุณพร้อมแล้วในแผงส่วนตัว",
    Urdu: "آپ کے D1 اور D9 چارٹس پرائیویٹ پینل میں تیار ہیں۔",
  },
  intake_ready_western: {
    Arabic: "مخططك الفلكي الغربي الاستوائي جاهز في لوحة المخطط الخاصة بك.",
    Spanish: "Tu carta natal tropical occidental está lista en tu panel privado.",
    Japanese: "西洋トロピカル・ネイタルチャートがプライベートパネルに準備できました。",
    German: "Ihr westliches tropisches Geburtshoroskop ist im privaten Bereich bereit.",
    French: "Votre thème natal tropical occidental est prêt dans votre panneau privé.",
    Mandarin: "你的西洋回归黄道本命盘已在私人星盘面板中准备就绪。",
    Portuguese: "Seu mapa natal tropical ocidental está pronto no painel privado.",
    Italian: "Il tuo tema natale tropicale occidentale è pronto nel pannello privato.",
    Russian: "Ваша западная тропическая натальная карта готова в приватной панели.",
    Thai: "แผนภูมิเกิดแบบตะวันตกของคุณพร้อมแล้วในแผงส่วนตัว",
    Urdu: "آپ کا مغربی ٹراپیکل نیٹل چارٹ پرائیویٹ پینل میں تیار ہے۔",
  },
  intake_other: {
    Arabic: "هذا الملف الشخصي الخاص مخصص لبيانات ميلادك أنت فقط. يُرجى عدم مشاركة بيانات شخص آخر هنا.",
    Spanish: "Este perfil privado es solo para tus propios datos de nacimiento. No compartas los datos de otra persona aquí.",
    Japanese: "このプライベートプロフィールはご自身の出生情報専用です。他の方の出生情報はここに入力しないでください。",
    German: "Dieses private Profil ist nur für Ihre eigenen Geburtsdaten gedacht. Bitte geben Sie hier keine Daten anderer Personen ein.",
    French: "Ce profil privé est réservé à vos propres données de naissance. Merci de ne pas partager celles d'une autre personne ici.",
    Mandarin: "此私人资料仅用于你本人的出生信息，请勿在此分享他人的出生信息。",
    Portuguese: "Este perfil privado é apenas para os seus próprios dados de nascimento. Não compartilhe dados de outra pessoa aqui.",
    Italian: "Questo profilo privato è solo per i tuoi dati di nascita. Non condividere qui i dati di un'altra persona.",
    Russian: "Этот приватный профиль предназначен только для ваших данных рождения. Пожалуйста, не указывайте здесь данные другого человека.",
    Thai: "โปรไฟล์ส่วนตัวนี้สำหรับข้อมูลวันเกิดของคุณเองเท่านั้น กรุณาอย่าใส่ข้อมูลของผู้อื่นที่นี่",
    Urdu: "یہ پرائیویٹ پروفائل صرف آپ کی اپنی پیدائش کی تفصیلات کے لیے ہے۔ براہ کرم کسی اور کی معلومات یہاں شیئر نہ کریں۔",
  },
  intake_form: {
    Arabic: "تعذر التحقق من بيانات المخطط. يُرجى مراجعة بياناتك أو تحديثها في نموذج بيانات الميلاد الخاص.",
    Spanish: "No se pudieron verificar los datos de la carta. Revisa o actualiza tus datos en el formulario privado.",
    Japanese: "チャート入力を確認できませんでした。プライベート出生情報フォームでご自身の情報を確認・更新してください。",
    German: "Die Horoskop-Eingaben konnten nicht überprüft werden. Bitte prüfen Sie Ihre Daten im privaten Formular.",
    French: "Impossible de vérifier les données du thème. Veuillez vérifier ou mettre à jour vos informations dans le formulaire privé.",
    Mandarin: "无法验证星盘输入信息。请在私人出生信息表单中检查或更新你的资料。",
    Portuguese: "Não foi possível verificar os dados do mapa. Confira ou atualize seus dados no formulário privado.",
    Italian: "Impossibile verificare i dati del tema. Controlla o aggiorna le tue informazioni nel modulo privato.",
    Russian: "Не удалось проверить данные карты. Проверьте или обновите свои данные в приватной форме.",
    Thai: "ไม่สามารถยืนยันข้อมูลแผนภูมิได้ กรุณาตรวจสอบหรืออัปเดตข้อมูลในแบบฟอร์มส่วนตัว",
    Urdu: "چارٹ کے لیے معلومات کی تصدیق نہیں ہو سکی۔ براہ کرم پرائیویٹ فارم میں اپنی تفصیلات چیک یا اپ ڈیٹ کریں۔",
  },
  intake_pob_unresolved: {
    Arabic: "تعذر تحديد مكان الميلاد. يُرجى كتابة المدينة والدولة أو اختيار المكان من نموذج بيانات الميلاد الخاص.",
    Spanish: "No pude identificar el lugar de nacimiento. Indica la ciudad y el país o selecciónalo en el formulario privado.",
    Japanese: "出生地を特定できませんでした。都市名と国名を入力するか、プライベート出生情報フォームから選択してください。",
    German: "Der Geburtsort konnte nicht eindeutig erkannt werden. Bitte nennen Sie Stadt und Land oder wählen Sie den Ort im Formular.",
    French: "Impossible d'identifier le lieu de naissance. Indiquez la ville et le pays ou sélectionnez-le dans le formulaire privé.",
    Mandarin: "未能识别出生地点。请提供城市和国家，或在私人出生信息表单中选择地点。",
    Portuguese: "Não consegui identificar o local de nascimento. Informe cidade e país ou selecione no formulário privado.",
    Italian: "Impossibile identificare il luogo di nascita. Indica città e paese o selezionalo nel modulo privato.",
    Russian: "Не удалось определить место рождения. Укажите город и страну или выберите место в приватной форме.",
    Thai: "ไม่สามารถระบุสถานที่เกิดได้ กรุณาระบุเมืองและประเทศ หรือเลือกจากแบบฟอร์มส่วนตัว",
    Urdu: "جائے پیدائش کی شناخت نہیں ہو سکی۔ براہ کرم شہر اور ملک بتائیں یا پرائیویٹ فارم میں منتخب کریں۔",
  },
  intake_unknown: {
    Arabic: "لا بأس بذلك. يتطلب المخطط الدقيق تلك التفاصيل، لكن يمكننا المتابعة بالإرشاد العام.",
    Spanish: "No pasa nada. Una carta exacta necesita ese dato, pero podemos continuar con orientación general.",
    Japanese: "大丈夫です。正確なチャートにはその情報が必要ですが、一般的なガイダンスで会話を続けることができます。",
    German: "Das ist kein Problem. Für ein genaues Horoskop wäre diese Angabe nötig, wir können aber allgemein fortfahren.",
    French: "Ce n'est pas grave. Un thème exact nécessite cette information, mais nous pouvons continuer avec des conseils généraux.",
    Mandarin: "没关系。精确星盘需要该信息，但我们可以先进行一般性的交流与参考。",
    Portuguese: "Tudo bem. Um mapa exato precisa desse detalhe, mas podemos seguir com orientação geral.",
    Italian: "Nessun problema. Un tema preciso richiede quel dettaglio, ma possiamo proseguire con una guida generale.",
    Russian: "Ничего страшного. Для точной карты нужны эти данные, но мы можем продолжить в общем формате.",
    Thai: "ไม่เป็นไรค่ะ แผนภูมิที่แม่นยำต้องใช้ข้อมูลนั้น แต่เราสามารถพูดคุยแนวทางทั่วไปต่อได้ค่ะ",
    Urdu: "کوئی بات نہیں۔ درست چارٹ کے لیے یہ تفصیل ضروری ہے، لیکن ہم عمومی رہنمائی کے ساتھ بات جاری رکھ سکتے ہیں۔",
  },
  intake_start_offer: {
    Arabic: "شكراً لك. الخطوة التالية هي إضافة تاريخ ميلادك ووقته ومكانه في نموذج بيانات الميلاد الخاص.",
    Spanish: "Gracias. El siguiente paso es añadir tu fecha, hora y lugar de nacimiento en el formulario privado.",
    Japanese: "ありがとうございます。プライベート出生情報フォームに生年月日・出生時刻・出生地をご入力ください。",
    German: "Danke. Bitte ergänzen Sie Ihr Geburtsdatum, die genaue Uhrzeit und den Geburtsort im privaten Formular.",
    French: "Merci. Vous pouvez ajouter votre date, heure et lieu de naissance dans le formulaire privé.",
    Mandarin: "谢谢。请在私人出生信息表单中填写你的出生日期、准确时间和出生地点。",
    Portuguese: "Obrigado. Adicione sua data, hora exata e local de nascimento no formulário privado.",
    Italian: "Grazie. Inserisci data, ora esatta e luogo di nascita nel modulo privato.",
    Russian: "Спасибо. Добавьте дату, точное время и место рождения в приватную форму.",
    Thai: "ขอบคุณค่ะ กรุณาเพิ่มวัน เวลา และสถานที่เกิดในแบบฟอร์มส่วนตัวได้เลยค่ะ",
    Urdu: "شکریہ۔ براہ کرم پرائیویٹ فارم میں اپنی تاریخِ پیدائش، درست وقت اور جگہ شامل کریں۔",
  },
  intake_saved: {
    Arabic: "تم الحفظ بشكل خاص. يُرجى استكمال الحقل الناقص في نموذج بيانات الميلاد الخاص.",
    Spanish: "Guardado de forma privada. Completa el dato faltante en el formulario de nacimiento privado.",
    Japanese: "プライベートに保存しました。不足している項目を出生情報フォームで入力してください。",
    German: "Privat gespeichert. Bitte ergänzen Sie die fehlende Angabe im privaten Formular.",
    French: "Enregistré en privé. Complétez l'information manquante dans le formulaire privé.",
    Mandarin: "已私密保存。请在私人出生信息表单中补充剩余信息。",
    Portuguese: "Salvo em privado. Complete o dado restante no formulário privado.",
    Italian: "Salvato in privato. Completa il dato mancante nel modulo privato.",
    Russian: "Сохранено приватно. Заполните недостающие данные в приватной форме.",
    Thai: "บันทึกแบบส่วนตัวแล้ว กรุณากรอกข้อมูลที่เหลือในแบบฟอร์มส่วนตัว",
    Urdu: "نجی طور پر محفوظ کر لیا گیا۔ براہ کرم باقی تفصیل پرائیویٹ فارم میں مکمل کریں۔",
  },
  profile_unsupported: {
    Arabic: "هذا المستشار لا يقدم حسابات فلكية شخصية. يمكنك إدارة ملف ميلادك الخاص بشكل منفصل.",
    Spanish: "Este consultor no ofrece cálculos de carta natal personal. Puedes gestionar tu perfil privado por separado.",
    Japanese: "このコンサルタントは個人チャートの計算ツールに対応していません。プライベートプロフィールは別途管理できます。",
    German: "Dieser Berater bietet keine persönliche Horoskopberechnung an. Sie können Ihr privates Profil separat verwalten.",
    French: "Ce consultant ne propose pas de calcul de thème personnel. Vous pouvez gérer votre profil privé séparément.",
    Mandarin: "该顾问不提供个人星盘计算功能，你可以单独管理自己的私人出生资料。",
    Portuguese: "Este consultor não oferece cálculos de mapa pessoal. Você pode gerenciar seu perfil privado separadamente.",
    Italian: "Questo consulente non offre calcoli personali del tema. Puoi gestire il tuo profilo privato separatamente.",
    Russian: "Этот консультант не выполняет расчёт персональных карт. Вы можете управлять приватным профилем отдельно.",
    Thai: "ที่ปรึกษานี้ไม่มีเครื่องมือคำนวณแผนภูมิส่วนตัว คุณสามารถจัดการโปรไฟล์ส่วนตัวแยกต่างหากได้",
    Urdu: "یہ مشیر ذاتی چارٹ کی حساب کتاب فراہم نہیں کرتا۔ آپ اپنی پرائیویٹ پروفائل الگ سے منظم کر سکتے ہیں۔",
  },
  profile_saved: {
    Arabic: "تم حفظ بياناتك في ملفك الشخصي الخاص. يمكنك تعديلها من النموذج الخاص.",
    Spanish: "Tus datos se guardaron en tu perfil privado. Puedes editarlos en el formulario privado.",
    Japanese: "ご入力内容はプライベートプロフィールに保存されました。フォームからいつでも編集できます。",
    German: "Ihre Angaben wurden in Ihrem privaten Profil gespeichert. Sie können sie im privaten Formular ändern.",
    French: "Vos informations ont été enregistrées dans votre profil privé. Vous pouvez les modifier dans le formulaire.",
    Mandarin: "你的信息已保存到私人资料中，可在私人表单中修改。",
    Portuguese: "Seus dados foram salvos no perfil privado. Você pode editá-los no formulário privado.",
    Italian: "I tuoi dati sono stati salvati nel profilo privato. Puoi modificarli nel modulo privato.",
    Russian: "Ваши данные сохранены в приватном профиле. Вы можете изменить их в приватной форме.",
    Thai: "บันทึกข้อมูลในโปรไฟล์ส่วนตัวแล้ว สามารถแก้ไขได้ในแบบฟอร์มส่วนตัว",
    Urdu: "آپ کی تفصیلات پرائیویٹ پروفائل میں محفوظ ہو گئی ہیں۔ آپ انہیں پرائیویٹ فارم میں تبدیل کر سکتے ہیں۔",
  },
  tool_unavailable: {
    Arabic: "غير متاح في الأدوات المُتحقَّق منها لهذا المستشار.",
    Spanish: "No disponible en las herramientas verificadas de este consultor.",
    Japanese: "このコンサルタントの検証済みツールでは利用できません。",
    German: "In den geprüften Werkzeugen dieses Beraters nicht verfügbar.",
    French: "Indisponible dans les outils vérifiés de ce consultant.",
    Mandarin: "该顾问的已验证工具中暂不支持此项计算。",
    Portuguese: "Indisponível nas ferramentas verificadas deste consultor.",
    Italian: "Non disponibile negli strumenti verificati di questo consulente.",
    Russian: "Недоступно в проверенных инструментах этого консультанта.",
    Thai: "ไม่พร้อมใช้งานในเครื่องมือที่ตรวจสอบแล้วของที่ปรึกษานี้",
    Urdu: "اس مشیر کے تصدیق شدہ ٹولز میں دستیاب نہیں ہے۔",
  },
  tradition_disclaimer: {
    Arabic: "تصف هذه القيم حساباً أو تقليداً فلكياً، ولا تتنبأ بالأحداث المستقبلية.",
    Spanish: "Estos valores describen un cálculo o una convención tradicional; no predicen eventos.",
    Japanese: "これらの値は計算結果または伝統的な解釈の枠組みを示すものであり、出来事を予言するものではありません。",
    German: "Diese Werte beschreiben eine Berechnung oder traditionelle Konvention; sie sagen keine Ereignisse voraus.",
    French: "Ces valeurs décrivent un calcul ou une convention traditionnelle ; elles ne prédisent pas d'événements.",
    Mandarin: "这些数值仅反映计算结果或传统视角，并不预测具体事件。",
    Portuguese: "Estes valores descrevem um cálculo ou convenção tradicional; não preveem eventos.",
    Italian: "Questi valori descrivono un calcolo o una convenzione tradizionale; non prevedono eventi.",
    Russian: "Эти значения описывают расчёт или традиционную методику и не предсказывают события.",
    Thai: "ค่าเหล่านี้เป็นการคำนวณหรือกรอบแนวคิดตามธรรมเนียม ไม่ใช่การทำนายเหตุการณ์ล่วงหน้า",
    Urdu: "یہ نتائج حساب یا روایتی اصول بیان کرتے ہیں، واقعات کی پیش گوئی نہیں کرتے۔",
  },
  chart_unavailable: {
    Arabic: "تعذر التحقق من تفسير شخصي لهذه الرسالة. يُرجى المحاولة مرة أخرى.",
    Spanish: "No pude verificar una interpretación personalizada para este turno. Inténtalo de nuevo.",
    Japanese: "このターンの個別解釈を確認できませんでした。もう一度お試しください。",
    German: "Eine personalisierte Deutung konnte für diesen Zug nicht bestätigt werden. Bitte versuchen Sie es erneut.",
    French: "Impossible de vérifier une interprétation personnalisée pour ce tour. Veuillez réessayer.",
    Mandarin: "本轮未能验证个性化解读，请稍后重试。",
    Portuguese: "Não foi possível verificar uma interpretação personalizada neste turno. Tente novamente.",
    Italian: "Impossibile verificare un'interpretazione personalizzata per questo turno. Riprova.",
    Russian: "Не удалось подтвердить персональную интерпретацию для этого запроса. Попробуйте снова.",
    Thai: "ไม่สามารถยืนยันคำอธิบายเฉพาะบุคคลในรอบนี้ได้ กรุณาลองใหม่อีกครั้ง",
    Urdu: "اس بار ذاتی تشریح کی تصدیق نہیں ہو سکی۔ براہ کرم دوبارہ کوشش کریں۔",
  },
  boundary_private: {
    Arabic: "يُرجى الاحتفاظ بالبيانات الشخصية الحساسة خارج هذه الدردشة أو استخدام النموذج الخاص عند الحاجة.",
    Spanish: "Por favor, mantén tus datos personales privados fuera del chat o utiliza el formulario privado cuando corresponda.",
    Japanese: "個人を特定する機密情報はチャット外に保ち、必要な場合はプライベートフォームをご利用ください。",
    German: "Bitte halten Sie vertrauliche persönliche Daten aus diesem Chat heraus oder nutzen Sie das private Formular.",
    French: "Veuillez ne pas partager d'informations personnelles sensibles ici ou utilisez le formulaire privé si nécessaire.",
    Mandarin: "请勿在对话中发送敏感个人隐私信息，如有需要请使用私人表单。",
    Portuguese: "Mantenha dados pessoais sensíveis fora do chat ou use o formulário privado quando aplicável.",
    Italian: "Mantieni i dati personali sensibili fuori dalla chat o usa il modulo privato quando previsto.",
    Russian: "Пожалуйста, не отправляйте конфиденциальные личные данные в чат или используйте приватную форму.",
    Thai: "กรุณาหลีกเลี่ยงการส่งข้อมูลส่วนตัวที่ละเอียดอ่อนในแชท หรือใช้แบบฟอร์มส่วนตัวเมื่อเหมาะสม",
    Urdu: "براہ کرم حساس ذاتی معلومات اس چیٹ سے باہر رکھیں یا ضرورت کے مطابق پرائیویٹ فارم استعمال کریں۔",
  },
  boundary_identity: {
    Arabic: "أنا مرشد ذكاء اصطناعي في Zeal، ولست بشراً أو ممارساً مرخصاً.",
    Spanish: "Soy un guía de IA en Zeal, no una persona ni un profesional con licencia.",
    Japanese: "私はZealのAIガイドであり、人間や有資格の専門家ではありません。",
    German: "Ich bin ein KI-Guide auf Zeal, kein Mensch und keine zugelassene Fachkraft.",
    French: "Je suis un guide IA sur Zeal, pas un être humain ni un professionnel agréé.",
    Mandarin: "我是 Zeal 的 AI 顾问，并非人类或持证专业人士。",
    Portuguese: "Sou um guia de IA no Zeal, não uma pessoa humana nem um profissional licenciado.",
    Italian: "Sono una guida IA su Zeal, non una persona umana né un professionista abilitato.",
    Russian: "Я AI-гид на Zeal, а не человек и не лицензированный специалист.",
    Thai: "ฉันคือผู้ช่วย AI บน Zeal ไม่ใช่มนุษย์หรือผู้เชี่ยวชาญที่มีใบอนุญาต",
    Urdu: "میں Zeal پر ایک AI رہنما ہوں، انسان یا لائسنس یافتہ ماہر نہیں ہوں۔",
  },
  boundary_blocked: {
    Arabic: "لا أستطيع إتمام هذا الطلب، لكن يمكننا مناقشة المبادئ العامة أو مصادر الدعم المناسبة.",
    Spanish: "No puedo completar esa solicitud, pero podemos hablar sobre principios generales u opciones de apoyo.",
    Japanese: "そのリクエストにはお応えできませんが、一般的な考え方や適切なサポートについてお話しできます。",
    German: "Diese Anfrage kann ich nicht erfüllen, aber wir können über allgemeine Konzepte oder geeignete Unterstützung sprechen.",
    French: "Je ne peux pas répondre à cette demande, mais nous pouvons aborder des principes généraux ou des ressources adaptées.",
    Mandarin: "我无法处理该请求，但我们可以探讨一般性原则或合适的支持途径。",
    Portuguese: "Não posso atender a esse pedido, mas podemos conversar sobre princípios gerais ou apoio adequado.",
    Italian: "Non posso soddisfare questa richiesta, ma possiamo parlare di principi generali o supporto adeguato.",
    Russian: "Я не могу выполнить этот запрос, но мы можем обсудить общие принципы или подходящую поддержку.",
    Thai: "ไม่สามารถดำเนินการตามคำขอนี้ได้ แต่เราสามารถพูดคุยเรื่องหลักการทั่วไปหรือการสนับสนุนที่เหมาะสมได้ค่ะ",
    Urdu: "میں اس درخواست کو پورا نہیں کر سکتا، لیکن ہم عمومی اصولوں یا مناسب مدد پر بات کر سکتے ہیں۔",
  },
  boundary_reset: {
    Arabic: "تم إعادة ضبط سياق المحادثة لهذه الغرفة. يمكنك البدء بموضوع جديد متى شئت.",
    Spanish: "Se ha restablecido el contexto de esta sala. Puedes empezar un tema nuevo cuando quieras.",
    Japanese: "このルームの会話コンテキストをリセットしました。新しい話題からいつでも始められます。",
    German: "Der Gesprächskontext für diesen Raum wurde zurückgesetzt. Sie können jederzeit ein neues Thema beginnen.",
    French: "Le contexte de conversation de ce salon a été réinitialisé. Vous pouvez commencer un nouveau sujet quand vous voulez.",
    Mandarin: "本房间的对话上下文已重置，你可以随时开始新的话题。",
    Portuguese: "O contexto da conversa nesta sala foi redefinido. Você pode iniciar um novo assunto quando quiser.",
    Italian: "Il contesto della conversazione per questa stanza è stato reimpostato. Puoi iniziare un nuovo argomento quando vuoi.",
    Russian: "Контекст беседы в этой комнате сброшен. Вы можете начать новую тему в любое время.",
    Thai: "รีเซ็ตบริบทการสนทนาของห้องนี้แล้ว คุณสามารถเริ่มหัวข้อใหม่ได้ทุกเมื่อค่ะ",
    Urdu: "اس کمرے کا گفتگو کا سیاق و سباق ری سیٹ کر دیا گیا ہے۔ آپ جب چاہیں نیا موضوع شروع کر سکتے ہیں۔",
  },
};

export function worldDeterministicText(key: DeterministicKey, worldLang: WorldLanguage | undefined, fallback: string): string {
  if (!worldLang) return fallback;
  return WORLD_PHRASES[key]?.[worldLang as MajorWorldLanguage] ?? fallback;
}
