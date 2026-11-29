// SEO-optimized metadata for every public page.
// Keywords researched from Google Trends, competitor analysis (AstroSage, Mynaksh,
// ProKerala, DeckAura, Palmist.io), and high-intent search patterns for
// astrology/tarot/kundali/numerology/palmistry/dream interpretation in India + global.

export interface SeoMeta {
  title: string;
  description: string;
  keywords?: string[];
  ogImage?: string;
}

export const SEO = {
  home: {
    title: "Zeal — Free Astrology, Tarot, Therapy & 37+ Spiritual Services Online",
    description:
      "Free online astrology, tarot, kundali, numerology, palmistry, dream interpretation, therapy, reiki, meditation & more. 37+ spiritual services — connect with verified astrologers, therapists, healers & life coaches. AI-powered readings available 24/7.",
    keywords: [
      "free astrology online", "online tarot reading", "free kundali", "astrology consultation",
      "vedic astrology online", "tarot card reading free", "numerology calculator",
      "palmistry reading online", "dream interpretation", "spiritual consultation",
      "astrologer online India", "free birth chart", "horoscope today",
      "online therapy", "reiki healing", "meditation guidance", "life coach online",
      "vastu consultant", "yoga therapy", "sound healing", "relationship coaching",
    ],
  },
  explore: {
    title: "Find Astrologers, Tarot Readers, Healers & Therapists Online",
    description:
      "Browse verified astrologers, tarot readers, numerologists, palmists, therapists, reiki healers & life coaches. Filter by faith, specialty, language & rating. Free AI consultants available 24/7.",
    keywords: [
      "find astrologer online", "tarot readers near me", "spiritual consultants",
      "healers online", "therapist consultation", "vedic astrologer", "reiki healer",
    ],
  },
  services: {
    title: "Free Astrology, Tarot, Kundali, Numerology & Spiritual Services",
    description:
      "Explore 37+ spiritual services: Vedic astrology, tarot card reading, kundali matching, numerology, palmistry, dream interpretation, reiki healing, meditation guidance & more. Free AI-powered readings available instantly.",
    keywords: [
      "astrology services", "tarot reading online", "kundali matching", "numerology reading",
      "palmistry online", "dream interpretation", "reiki healing", "spiritual services",
    ],
  },
  aiAstrologers: {
    title: "AI Astrologers & Spiritual Consultants — Free 24/7 Readings",
    description:
      "Chat with AI astrologers trained in Vedic, Western & Nadi astrology. Free instant readings for birth charts, tarot, numerology & more. Available 24/7 — no appointment needed.",
    keywords: [
      "AI astrologer", "AI tarot reading", "free AI astrology", "chat with astrologer",
      "instant horoscope", "AI kundali", "astrology chatbot",
    ],
  },
  astrology: {
    title: "Free Astrology Online — Best Free Astrology App & AI Birth Chart Calculator | Zeal",
    description:
      "100% Free astrology online. Instant Janam Kundali birth chart with houses by date of birth and time. ChatGPT & AI free astrology chat, compatibility, dasha analysis & predictions 24/7.",
    keywords: [
      "free astrology", "best free astrology app", "free astrology chart", "free astrology birth chart",
      "chatgpt free astrology", "free astrology by date of birth", "free astrology chart with houses",
      "free astrology reading", "best free astrology ai", "free astrology apps",
      "free astrology reading by birth date", "free astrology ai", "free astrology app reddit",
      "free astrology ai chat", "free astrology api", "free astrology analysis",
      "free astrology apps for android", "free astrology ai tool", "free astrology apps for iphone",
      "free astrology app by date of birth", "ai free astrology", "ai free astrology chat",
      "any free astrology app", "ai free astrology predictions", "ai free astrology by date of birth",
      "ai free astrology chat app", "ai free astrology app", "ai free astrology online",
      "ask free astrology question", "ai free astrology chatgpt", "free astrology birth chart with houses",
      "free astrology by date of birth and time", "free astrology birth chart calculator",
      "free astrology birth chart report", "free astrology birth chart reading", "free astrology birth chart app",
      "best free astrology chart", "best free astrology app in india", "best free astrology app for android",
      "best free astrology site", "birth chart free astrology", "best free astrology predictions",
      "best free astrology chat app", "free astrology compatibility chart", "free astrology chat",
      "free astrology chart whole sign houses", "free astrology chart calculator", "free astrology chart reading",
      "free astrology compatibility calculator", "free astrology compatibility", "completely free astrology app",
      "chatgpt ai free astrology", "career free astrology", "check free astrology", "download free astrology app",
      "exact prediction astrology free",
    ],
  },
  sparks: {
    title: "Your Spark Score — Community Activity & Karma Points",
    description: "Track your Zeal community activity. Earn sparks by sharing posts, commenting, and helping others on their spiritual journey.",
  },
  // ── Free Service Pages ──────────────────────────────────────────────
  tarot: {
    title: "Free Tarot Card Reading Online — AI-Powered 3-Card & Celtic Cross Spreads",
    description:
      "Get a free AI tarot card reading online. Choose from 3-card spread, Celtic Cross, or daily draw. Instant interpretations based on Rider-Waite symbolism — past, present & future revealed.",
    keywords: [
      "free tarot reading online", "tarot card reading", "AI tarot", "3 card tarot spread",
      "celtic cross tarot", "rider waite tarot", "daily tarot card", "tarot reading free no signup",
      "online tarot reading accurate", "tarot card meanings",
    ],
  },
  horoscope: {
    title: "Daily Horoscope — Free Today's Rashifal for All 12 Zodiac Signs",
    description:
      "Read your free daily horoscope for all 12 zodiac signs. Accurate predictions for love, career, health & finances based on Vedic rashifal and Western astrology. Updated every morning.",
    keywords: [
      "daily horoscope", "today horoscope", "rashifal today", "free horoscope",
      "zodiac predictions", "aries horoscope today", "taurus horoscope", "gemini rashifal",
      "love horoscope", "career horoscope", "daily rashifal in English",
    ],
  },
  numerology: {
    title: "Free Numerology Reading — Life Path, Destiny & Soul Urge Number Calculator",
    description:
      "Calculate your Life Path, Destiny, Expression & Soul Urge numbers free. AI-powered numerology reading reveals your personality traits, career path, love compatibility & lucky numbers.",
    keywords: [
      "numerology calculator", "life path number", "destiny number", "numerology reading free",
      "soul urge number", "expression number", "name numerology", "birthday number",
      "numerology compatibility", "free numerology report",
    ],
  },
  kundali: {
    title: "Free Janam Kundali — Vedic Birth Chart Analysis with Planetary Positions",
    description:
      "Generate your free Janam Kundali (Vedic birth chart) with accurate planetary positions, house placements, dasha periods & yogas. AI-powered interpretation of your Rashi, Nakshatra & Ascendant.",
    keywords: [
      "free kundali", "janam kundali online", "birth chart vedic", "kundli analysis",
      "rashi chart", "nakshatra analysis", "dasha periods", "vedic birth chart free",
      "kundali with predictions", "horoscope chart maker", "lagna kundali",
    ],
  },
  milan: {
    title: "Free Kundali Matching — Guna Milan & Marriage Compatibility (36 Gunas)",
    description:
      "Free kundali matching for marriage with 36-point Guna Milan analysis. Check Mangal Dosha, Nadi, Bhakoot & Varna compatibility. Instant AI-generated compatibility report for bride & groom.",
    keywords: [
      "kundali matching", "guna milan", "kundli matching for marriage", "horoscope matching",
      "marriage compatibility", "mangal dosha check", "36 guna milan", "ashtakoot matching",
      "bride groom kundali", "free kundali milan",
    ],
  },
  palmistry: {
    title: "Free AI Palm Reading Online — Heart, Head & Life Line Analysis",
    description:
      "Upload a photo of your palm for a free AI palmistry reading. Analysis of heart line, head line, life line, fate line & mount placements. Ancient Hasta Samudrika Shastra meets modern AI.",
    keywords: [
      "palmistry reading online", "free palm reading", "AI palm reading", "palm line analysis",
      "heart line palmistry", "head line reading", "life line palm", "hasta samudrika",
      "palm photo reading", "online palmist",
    ],
  },
  panchang: {
    title: "Today's Panchang — Tithi, Nakshatra, Rahu Kaal & Shubh Muhurat",
    description:
      "Today's Panchang with accurate Tithi, Nakshatra, Yoga, Karana & Rahu Kaal timings. Find Shubh Muhurat for weddings, housewarming & new ventures. Updated daily for all Indian cities.",
    keywords: [
      "today panchang", "tithi today", "rahu kaal timing", "shubh muhurat",
      "nakshatra today", "panchang hindu calendar", "auspicious time today",
      "yoga karta today", "hindu calendar today",
    ],
  },
  dream: {
    title: "Dream Interpretation — Free AI Dream Meaning & Symbol Analysis",
    description:
      "Describe your dream and get an instant AI interpretation. Decode dream symbols using Jungian psychology, spiritual traditions & cultural symbolism. Understand what your subconscious is telling you.",
    keywords: [
      "dream interpretation", "dream meaning", "dream symbol dictionary", "what does my dream mean",
      "AI dream analysis", "common dream meanings", "spiritual dream interpretation",
      "dream dictionary", "recurring dream meaning",
    ],
  },
  // ── Human Consultant Category Hub Pages (all 37 categories) ─────────
  // High-intent keywords researched across AstroSage, Ganeshaspeaks, Vedicfeed,
  // Myastrology, ProKerala, TherapistDirectory, PsychologyToday India, YogaJournal.
  psychic: {
    title: "Psychic Mediumship Reading Online — Connect with Verified Psychics | Zeal",
    description:
      "Connect with verified psychic mediums online. Get psychic readings for love, career & spirit communication. AI-powered psychic insights available 24/7. Trusted by thousands in India & worldwide.",
    keywords: [
      "psychic reading online", "psychic medium", "online psychic", "psychic reading free",
      "psychic consultant India", "phone psychic reading", "best psychic online",
      "psychic love reading", "spirit communication", "medium reading",
    ],
  },
  clairvoyance: {
    title: "Clairvoyance & Intuitive Reading — Online Clairvoyant Consultation | Zeal",
    description:
      "Consult verified clairvoyants online. Clairvoyant readings reveal hidden truths about love, relationships, career & life path using intuitive sight. Instant AI + human readings available.",
    keywords: [
      "clairvoyant reading online", "clairvoyance consultation", "intuitive reading",
      "online clairvoyant", "psychic vision reading", "clairvoyant medium",
      "clairvoyant astrologer India", "intuitive healer",
    ],
  },
  dreams: {
    title: "Dream Analysis & Interpretation — Talk to a Dream Reader Online | Zeal",
    description:
      "Consult a dream analyst or dream reader online. Expert interpretation of recurring dreams, nightmares, lucid dreams & prophetic dreams using psychology & spiritual symbolism.",
    keywords: [
      "dream analyst online", "dream reader", "dream interpretation consultation",
      "recurring dream meaning", "nightmare interpretation", "lucid dream guidance",
      "dream psychic reading", "prophetic dream analysis",
    ],
  },
  angels: {
    title: "Angel & Spirit Guide Reading — Online Angel Card Reader | Zeal",
    description:
      "Connect with verified angel readers and spirit guide channels online. Angel card readings, Archangel guidance, spirit messages & divine guidance for love, healing & life purpose.",
    keywords: [
      "angel reading online", "angel card reader", "spirit guide reading", "archangel guidance",
      "angelic message reading", "divine guidance consultation", "angel number meaning",
      "oracle angel reading", "spirit medium online India",
    ],
  },
  aura: {
    title: "Aura Reading & Cleansing Online — Chakra Balancing Consultation | Zeal",
    description:
      "Get your aura read and cleansed online by verified aura readers. Identify chakra imbalances, negative energy blockages & aura colors. Distance healing & chakra balancing available.",
    keywords: [
      "aura reading online", "aura cleansing", "chakra balancing online", "chakra healing",
      "aura colors meaning", "energy field reading", "aura healer India",
      "distance aura cleansing", "chakra assessment",
    ],
  },
  cartomancy: {
    title: "Cartomancy & Card Divination — Playing Card & Oracle Reading Online | Zeal",
    description:
      "Consult verified cartomancy experts online. Playing card readings, oracle card spreads & Lenormand divination for love, career & life guidance. AI + human readings available.",
    keywords: [
      "cartomancy reading", "playing card divination", "oracle card reading",
      "lenormand card reading", "card divination online", "cartomancy online India",
      "divination reading", "cartomancy love reading",
    ],
  },
  "past-life": {
    title: "Past Life Reading & Soul Purpose — Online Past Life Regression | Zeal",
    description:
      "Discover your past lives and soul contracts online. Past life readings, Akashic Records access & soul purpose guidance. Understand karmic patterns, soul mate connections & life mission.",
    keywords: [
      "past life reading", "akashic records reading", "past life regression online",
      "soul purpose reading", "karmic reading", "soul contract", "past life karma",
      "reincarnation reading", "akashic records India",
    ],
  },
  "shadow-work": {
    title: "Shadow Work & Ancestral Healing — Online Jungian & Trauma Therapy | Zeal",
    description:
      "Work with certified shadow work facilitators online. Jungian shadow integration, ancestral trauma healing, inner child work & subconscious pattern releasing. Transformational healing sessions.",
    keywords: [
      "shadow work online", "ancestral healing", "inner child healing", "jungian therapy online",
      "trauma healing session", "shadow integration", "subconscious healing",
      "ancestral karma healing", "inner work therapy India",
    ],
  },
  therapy: {
    title: "Online Therapy & Counselling — Verified Therapists & Psychologists | Zeal",
    description:
      "Connect with verified therapists, counsellors & psychologists online. Cognitive Behavioural Therapy (CBT), anxiety counselling, depression support, relationship therapy & mental wellness sessions.",
    keywords: [
      "online therapy India", "online counselling", "therapist online", "CBT online",
      "anxiety counselling online", "depression therapy", "mental health consultation",
      "relationship counselling", "psychologist online India", "therapy session online",
    ],
  },
  psychiatry: {
    title: "Online Psychiatry Consultation — Mental Health Expert | Zeal",
    description:
      "Consult verified psychiatrists online for mental health concerns. Expert assessment for anxiety, depression, OCD, ADHD, bipolar disorder & more. Prescription support & therapy referrals.",
    keywords: [
      "online psychiatry", "psychiatrist online India", "mental health consultation",
      "anxiety psychiatrist", "depression psychiatrist online", "ADHD assessment online",
      "bipolar disorder consultation", "OCD treatment online", "psychiatric consultation India",
    ],
  },
  "life-coaching": {
    title: "Life & Career Coaching Online — Certified Life Coach Consultation | Zeal",
    description:
      "Work with certified life coaches & career coaches online. Goal setting, career transition, confidence building, work-life balance & personal development coaching for professionals.",
    keywords: [
      "life coach online", "career coach India", "online life coaching", "career coaching session",
      "personal development coach", "confidence coach online", "goal setting coach",
      "work life balance coaching", "certified life coach consultation",
    ],
  },
  wellness: {
    title: "Holistic Wellness Consultation — Online Wellness Coach & Healer | Zeal",
    description:
      "Connect with holistic wellness experts online. Integrative health coaching, mind-body wellness, stress management, detox guidance & natural health consultations. Book your wellness session.",
    keywords: [
      "holistic wellness online", "wellness coach India", "integrative health coaching",
      "mind body wellness", "stress management consultation", "natural health consultant",
      "online wellness session", "holistic health India",
    ],
  },
  "energy-healing": {
    title: "Energy Healing & Reiki Online — Distance Healing Sessions | Zeal",
    description:
      "Connect with certified Reiki masters & energy healers online. Distance Reiki healing, pranic healing, chakra clearing & aura cleansing. Book a session for stress relief, pain & emotional healing.",
    keywords: [
      "reiki healing online", "distance reiki session", "energy healing online",
      "reiki master India", "pranic healing online", "chakra healing session",
      "distant energy healing", "reiki therapy", "online energy healer",
    ],
  },
  "professional-advice": {
    title: "Expert Professional Advice Online — Legal, Finance & Business Consultation | Zeal",
    description:
      "Get expert professional advice online. Career guidance, legal advice, financial planning, business strategy & professional development. Connect with verified experts on Zeal.",
    keywords: [
      "professional advice online", "expert consultation India", "career guidance online",
      "business advice", "financial consultation", "legal advice online India",
      "professional mentor", "expert advisor online",
    ],
  },
  "spiritual-commerce": {
    title: "Spiritual Commerce & Sacred Items — Crystals, Yantras & Healing Tools | Zeal",
    description:
      "Connect with spiritual commerce experts on Zeal. Guidance on crystals, yantras, rudraksha, gemstones, healing tools & sacred items. Authentic recommendations from verified spiritual guides.",
    keywords: [
      "crystals online India", "yantra recommendation", "rudraksha guidance",
      "gemstone astrology", "spiritual items online", "crystal healing guide",
      "sacred tools consultation", "gemstone recommendation astrology",
    ],
  },
  "sound-healing": {
    title: "Sound Healing & Vibrational Medicine Online — Singing Bowl & Binaural | Zeal",
    description:
      "Experience sound healing sessions online. Tibetan singing bowl therapy, binaural beats, nada yoga, mantra healing & vibrational medicine for stress, anxiety & deep relaxation.",
    keywords: [
      "sound healing online", "singing bowl therapy", "binaural beats healing",
      "nada yoga online", "sound bath session", "vibrational medicine",
      "mantra healing session", "sound therapy India", "tibetan bowl meditation",
    ],
  },
  yoga: {
    title: "Online Yoga Classes & Therapy — Private Yoga Sessions with Certified Teachers | Zeal",
    description:
      "Book private online yoga sessions with certified yoga therapists. Hatha, Vinyasa, Kundalini, Restorative & therapeutic yoga for stress, back pain, anxiety & spiritual growth.",
    keywords: [
      "online yoga classes", "private yoga session", "yoga therapy online",
      "kundalini yoga online", "yoga teacher India", "hatha yoga session",
      "vinyasa yoga online", "restorative yoga", "yoga for back pain",
      "yoga for anxiety", "certified yoga instructor",
    ],
  },
  meditation: {
    title: "Online Meditation & Mindfulness Sessions — Guided Meditation Classes | Zeal",
    description:
      "Learn meditation with certified mindfulness teachers online. Guided meditation, Vipassana, Transcendental, body scan & breathwork sessions for stress relief, focus & spiritual awakening.",
    keywords: [
      "online meditation classes", "guided meditation session", "mindfulness teacher India",
      "vipassana meditation online", "transcendental meditation", "breathwork session",
      "meditation for anxiety", "sleep meditation online", "mindfulness consultation",
      "body scan meditation", "meditation coaching",
    ],
  },
  hypnotherapy: {
    title: "Hypnotherapy Online — Certified Hypnotherapist for Anxiety & Habit Change | Zeal",
    description:
      "Book online hypnotherapy sessions with certified hypnotherapists. Hypnosis for anxiety, phobias, smoking cessation, weight loss, confidence & past trauma. Safe, evidence-based sessions.",
    keywords: [
      "hypnotherapy online", "hypnotherapist India", "online hypnosis session",
      "hypnotherapy anxiety", "hypnosis phobia", "stop smoking hypnotherapy",
      "weight loss hypnosis", "past trauma hypnotherapy", "certified hypnotherapist",
      "clinical hypnosis online",
    ],
  },
  "feng-shui": {
    title: "Feng Shui & Vastu Consultation Online — Space Harmony Expert | Zeal",
    description:
      "Get Feng Shui and Vastu Shastra consultations online. Home & office energy optimization, Vastu remedies, Feng Shui cures, wealth corner activation & directional alignment guidance.",
    keywords: [
      "vastu consultation online", "feng shui consultant India", "vastu shastra online",
      "home vastu", "office feng shui", "vastu remedies", "feng shui cures",
      "vastu for new home", "feng shui wealth corner", "vastu expert online",
    ],
  },
  "pet-psychic": {
    title: "Pet Psychic & Animal Communication Online — Talk to Your Pet | Zeal",
    description:
      "Connect with verified pet psychics and animal communicators online. Understand your pet's emotions, behavior problems, health concerns & unspoken messages through intuitive animal communication.",
    keywords: [
      "pet psychic online", "animal communicator", "pet reading online",
      "animal intuitive", "pet psychic India", "dog behavior consultation",
      "cat psychic reading", "animal communication session", "pet medium",
    ],
  },
  oracle: {
    title: "Oracle Card Reading & Divination Online — Guidance for Love & Life | Zeal",
    description:
      "Get oracle card readings online from verified oracle readers. Guidance using Angel Oracle, Goddess Oracle, Wild Unknown, Sacred Forest & more. AI + human oracle readings available.",
    keywords: [
      "oracle card reading online", "oracle reading", "oracle card guidance",
      "angel oracle reading", "goddess oracle", "wild unknown oracle",
      "online oracle reader", "daily oracle card", "oracle divination India",
    ],
  },
  "face-reading": {
    title: "Face Reading & Physiognomy Online — Mian Xiang & Vedic Face Analysis | Zeal",
    description:
      "Get your face read online by expert physiognomists. Mian Xiang (Chinese face reading), Vedic Samudrika Shastra & personality analysis from facial features, eyes, nose & jawline.",
    keywords: [
      "face reading online", "physiognomy reading", "mian xiang online",
      "vedic face reading", "face analysis personality", "samudrika face reading",
      "chinese face reading", "online face reader India",
    ],
  },
  "business-coaching": {
    title: "Business & Entrepreneurship Coaching Online — Startup Mentor | Zeal",
    description:
      "Work with certified business coaches & startup mentors online. Business strategy, entrepreneurship, funding guidance, marketing strategy, leadership & growth coaching for founders & CEOs.",
    keywords: [
      "business coach online India", "startup mentor", "entrepreneurship coaching",
      "business strategy consultation", "startup guidance", "CEO coaching online",
      "business growth coach", "founder mentor India", "leadership coaching",
    ],
  },
  "health-coaching": {
    title: "Health & Nutrition Coaching Online — Certified Wellness Coach | Zeal",
    description:
      "Connect with certified health & nutrition coaches online. Personalized nutrition plans, lifestyle coaching, weight management, gut health, hormone balance & preventive wellness consultation.",
    keywords: [
      "health coach online India", "nutrition coach online", "wellness coach",
      "weight management coaching", "gut health consultation", "hormone balance coach",
      "healthy lifestyle coaching", "certified nutrition coach", "preventive health",
    ],
  },
  "relationship-coaching": {
    title: "Relationship & Dating Coach Online — Love & Marriage Expert | Zeal",
    description:
      "Connect with certified relationship coaches online. Expert guidance for dating, marriage problems, communication, breakups, divorce recovery & building healthy relationships.",
    keywords: [
      "relationship coach online", "dating coach India", "marriage counselling online",
      "relationship expert", "breakup recovery coach", "communication coach",
      "divorce recovery coaching", "love coach online", "couples coaching",
    ],
  },
  "spiritual-coaching": {
    title: "Spiritual Coaching & Awakening — Online Spiritual Mentor | Zeal",
    description:
      "Work with spiritual coaches & awakening mentors online. Spiritual growth, purpose discovery, consciousness expansion, energy clearing & soul alignment sessions on Zeal.",
    keywords: [
      "spiritual coach online", "spiritual mentor India", "spiritual awakening guidance",
      "soul alignment coach", "spiritual growth session", "consciousness expansion",
      "purpose discovery coaching", "spiritual life coach", "online spiritual guide",
    ],
  },
  "functional-medicine": {
    title: "Functional Medicine Consultation Online — Root Cause Health Expert | Zeal",
    description:
      "Consult functional medicine practitioners online. Root cause analysis, integrative health, hormone testing, gut microbiome, chronic disease reversal & personalized wellness protocols.",
    keywords: [
      "functional medicine online", "integrative medicine consultation",
      "root cause health", "functional medicine India", "gut health specialist online",
      "hormone specialist", "chronic disease reversal", "functional medicine doctor",
    ],
  },
  tantra: {
    title: "Tantra & Sacred Sexuality Guidance — Online Tantric Teacher | Zeal",
    description:
      "Learn Tantra from verified tantric teachers online. Sacred sexuality, Tantra meditation, kundalini awakening, intimacy coaching & spiritual transformation through authentic Tantric practices.",
    keywords: [
      "tantra online", "tantric teacher India", "sacred sexuality coaching",
      "tantra meditation", "kundalini tantra", "intimacy coaching online",
      "tantric healing", "spiritual tantra", "tantra workshop online",
    ],
  },
  aromatherapy: {
    title: "Aromatherapy & Herbal Therapy Online — Essential Oil Consultation | Zeal",
    description:
      "Consult certified aromatherapists online. Personalized essential oil blends, herbal therapy protocols, plant medicine guidance & aromatic healing for stress, sleep, immunity & wellbeing.",
    keywords: [
      "aromatherapy online", "essential oil consultation", "aromatherapist India",
      "herbal therapy online", "plant medicine guide", "essential oil blends",
      "natural healing aromatherapy", "online aromatherapy session",
    ],
  },
  naturopathy: {
    title: "Naturopathy Consultation Online — Natural Medicine & Holistic Health | Zeal",
    description:
      "Consult certified naturopaths online. Natural medicine protocols, diet therapy, hydrotherapy, herbal medicine & holistic disease prevention. Book your naturopathy consultation.",
    keywords: [
      "naturopath online India", "naturopathy consultation", "natural medicine online",
      "diet therapy naturopath", "herbal medicine consultation", "holistic disease prevention",
      "naturopathic doctor online", "natural healing consultation",
    ],
  },
  acupuncture: {
    title: "Acupuncture & Traditional Chinese Medicine Online Consultation | Zeal",
    description:
      "Consult TCM practitioners & acupuncturists online. Traditional Chinese Medicine diagnosis, acupressure points, herbal formulas & meridian analysis for pain, stress & chronic conditions.",
    keywords: [
      "acupuncture consultation online", "TCM online India", "traditional chinese medicine",
      "acupressure online", "meridian therapy", "chinese herbal medicine online",
      "TCM diagnosis online", "acupuncture for pain relief",
    ],
  },
  chiropractic: {
    title: "Chiropractic & Physical Health Consultation Online | Zeal",
    description:
      "Consult chiropractors & physical health experts online. Spinal health assessment, posture correction, back pain guidance, neck pain relief & musculoskeletal health consultations.",
    keywords: [
      "chiropractor online India", "chiropractic consultation online",
      "back pain consultation", "posture correction online", "spinal health",
      "neck pain relief consultation", "musculoskeletal health", "chiropractic advice",
    ],
  },
  massage: {
    title: "Massage Therapy Consultation Online — Book a Massage Therapist | Zeal",
    description:
      "Connect with certified massage therapists online. Swedish, deep tissue, Thai, Ayurvedic & sports massage consultations. Learn self-massage techniques & find therapists near you.",
    keywords: [
      "massage therapist online", "massage therapy consultation India",
      "swedish massage", "deep tissue massage", "thai massage online",
      "ayurvedic massage", "sports massage consultation", "self massage techniques",
    ],
  },
  // ── Auth Pages ──────────────────────────────────────────────────────
  login: {
    title: "Log In to Zeal — Access Your Astrology Readings & Consultations",
    description: "Log in to Zeal to access your astrology readings, chat with consultants, track your spark score & manage your spiritual journey.",
  },
  register: {
    title: "Sign Up for Zeal — Free Astrology, Tarot & Spiritual Consultations",
    description: "Create your free Zeal account. Get instant access to free tarot readings, daily horoscopes, kundali charts & connect with verified astrologers.",
  },
} as const satisfies Record<string, SeoMeta>;

// FAQ content for AEO/GEO — structured for rich snippet eligibility
export const SERVICE_FAQS: Record<string, Array<{ question: string; answer: string }>> = {
  tarot: [
    {
      question: "How does the free online tarot card reading work?",
      answer: "Our AI tarot reading uses the Rider-Waite deck symbolism. You focus on a question, choose a spread (3-card or Celtic Cross), and the AI draws cards randomly. Each card is interpreted in context of your question using traditional tarot meanings combined with intuitive analysis.",
    },
    {
      question: "Is the online tarot reading accurate?",
      answer: "Our AI tarot readings are based on centuries-old Rider-Waite symbolism and traditional card meanings. While tarot is a tool for reflection and guidance, accuracy depends on how openly you connect with the cards. Many users find the AI interpretations surprisingly insightful.",
    },
    {
      question: "Can I ask any question during a tarot reading?",
      answer: "Yes, you can ask about love, career, health, relationships, or any life situation. For best results, ask open-ended questions like 'What should I know about my career path?' rather than yes/no questions.",
    },
  ],
  horoscope: [
    {
      question: "How are the daily horoscopes calculated?",
      answer: "Our daily horoscopes combine Vedic rashifal calculations based on actual planetary transits with Western zodiac interpretations. The AI updates predictions each morning using current planetary positions relative to your moon sign (Vedic) or sun sign (Western).",
    },
    {
      question: "Should I read my sun sign or moon sign horoscope?",
      answer: "Vedic astrology (rashifal) uses your moon sign for more accurate predictions, while Western astrology uses your sun sign. If you know your moon sign, read that for deeper Vedic insights. If you only know your birth date, your sun sign horoscope is a good starting point.",
    },
  ],
  kundali: [
    {
      question: "What is a Janam Kundali and why is it important?",
      answer: "A Janam Kundali (birth chart) is a map of planetary positions at the exact time and place of your birth. In Vedic astrology, it reveals your Rashi (moon sign), Nakshatra (lunar mansion), Ascendant, and the placement of all 9 planets in 12 houses. It is the foundation for all astrological predictions including career, marriage, health, and finances.",
    },
    {
      question: "How accurate is the free online kundali?",
      answer: "Our kundali uses precise Swiss Ephemeris calculations for planetary positions, matching professional Jyotish software. The accuracy depends on your birth time — even a 5-minute difference can change the Ascendant. We recommend verifying your birth time from hospital records for the most accurate chart.",
    },
  ],
  numerology: [
    {
      question: "What is a Life Path Number and how is it calculated?",
      answer: "Your Life Path Number is the most important number in numerology. It is calculated by reducing your complete birth date to a single digit (or master number 11, 22, 33). For example, if you were born on December 15, 1990: 1+2+1+5+1+9+9+0 = 28, then 2+8 = 10, then 1+0 = 1. Your Life Path Number is 1.",
    },
    {
      question: "Can numerology predict my future?",
      answer: "Numerology does not predict specific events but reveals your inherent strengths, challenges, life purpose, and cyclical patterns. It helps you understand personality traits, compatible partners, favorable career paths, and personal year cycles for better decision-making.",
    },
  ],
  milan: [
    {
      question: "What is Guna Milan and how many gunas are needed for a good match?",
      answer: "Guna Milan (also called Ashtakoot matching) is a Vedic system that compares two birth charts across 8 parameters totaling 36 points. A score of 18+ is considered acceptable, 24+ is good, and 30+ is excellent. The 8 kootas are Varna, Vashya, Tara, Yoni, Graha Maitri, Gana, Bhakoot, and Nadi.",
    },
    {
      question: "Is Mangal Dosha a reason to reject a match?",
      answer: "Mangal Dosha (Mars affliction) alone should not reject a match. If both partners have Mangal Dosha, they cancel each other out. Many astrologers also consider other factors like overall Guna Milan score, 7th house strength, and Jupiter's aspect before making a final recommendation.",
    },
  ],
  palmistry: [
    {
      question: "Which hand should I photograph for a palm reading?",
      answer: "Photograph your dominant hand (the one you write with) for the primary reading, as it shows your current life path and active choices. Your non-dominant hand shows inherited traits and potential. For the best AI reading, photograph your dominant hand with good lighting and fingers slightly spread.",
    },
    {
      question: "What are the main lines in palmistry?",
      answer: "The four major lines are: Heart Line (top of palm — emotions and relationships), Head Line (middle — intellect and communication style), Life Line (curves around thumb — vitality and life changes, NOT length of life), and Fate Line (vertical from wrist — career path and destiny). Mount placements below each finger also reveal important traits.",
    },
  ],
  dream: [
    {
      question: "How does AI dream interpretation work?",
      answer: "Our AI analyzes your dream description using Jungian archetypes, common dream symbol dictionaries, and cross-cultural spiritual symbolism. It identifies recurring patterns, emotional themes, and symbolic elements to provide a multi-layered interpretation covering psychological, spiritual, and practical dimensions.",
    },
    {
      question: "Do recurring dreams have special meaning?",
      answer: "Yes, recurring dreams typically indicate an unresolved issue, unprocessed emotion, or a message your subconscious is trying to deliver. The specific symbols in the recurring dream, combined with the emotions you feel, point to the area of life that needs attention. Our AI interpretation highlights these patterns.",
    },
  ],
  panchang: [
    {
      question: "What is Rahu Kaal and why should I avoid it?",
      answer: "Rahu Kaal is a 90-minute inauspicious period each day when Rahu (the north lunar node) has maximum negative influence. In Vedic astrology, starting new ventures, signing contracts, or performing important rituals during Rahu Kaal is believed to bring obstacles. Our panchang shows exact Rahu Kaal timings for your city.",
    },
  ],
};

// Internal linking map — which services link to which related services
export const RELATED_SERVICES: Record<string, Array<{ label: string; href: string }>> = {
  tarot: [
    { label: "Daily Horoscope", href: "/services/horoscope" },
    { label: "Numerology Reading", href: "/services/numerology" },
    { label: "Dream Interpretation", href: "/services/dream" },
    { label: "Talk to a Tarot Reader", href: "/explore?category=tarot" },
  ],
  horoscope: [
    { label: "Birth Chart (Kundali)", href: "/services/kundali" },
    { label: "Today's Panchang", href: "/services/panchang" },
    { label: "Tarot Reading", href: "/services/tarot" },
    { label: "Find an Astrologer", href: "/explore?category=astrology" },
  ],
  kundali: [
    { label: "Kundali Matching (Milan)", href: "/services/milan" },
    { label: "Daily Horoscope", href: "/services/horoscope" },
    { label: "Numerology", href: "/services/numerology" },
    { label: "Vedic Astrology Reading", href: "/astrology" },
  ],
  numerology: [
    { label: "Birth Chart (Kundali)", href: "/services/kundali" },
    { label: "Tarot Card Reading", href: "/services/tarot" },
    { label: "Life Path Compatibility", href: "/services/milan" },
    { label: "Talk to a Numerologist", href: "/explore?category=numerology" },
  ],
  milan: [
    { label: "Free Kundali", href: "/services/kundali" },
    { label: "Relationship Coaching", href: "/explore?category=relationship-coaching" },
    { label: "Daily Horoscope", href: "/services/horoscope" },
    { label: "Find an Astrologer", href: "/explore?category=astrology" },
  ],
  palmistry: [
    { label: "Numerology Reading", href: "/services/numerology" },
    { label: "Dream Interpretation", href: "/services/dream" },
    { label: "Talk to a Palmist", href: "/explore?category=palmistry" },
    { label: "Birth Chart", href: "/services/kundali" },
  ],
  panchang: [
    { label: "Daily Horoscope", href: "/services/horoscope" },
    { label: "Birth Chart (Kundali)", href: "/services/kundali" },
    { label: "Vedic Astrology", href: "/astrology" },
    { label: "Find a Priest", href: "/explore?category=astrology" },
  ],
  dream: [
    { label: "Tarot Reading", href: "/services/tarot" },
    { label: "Talk to a Therapist", href: "/explore?category=therapy" },
    { label: "Numerology", href: "/services/numerology" },
    { label: "Spiritual Coaching", href: "/explore?category=spiritual-coaching" },
  ],
};
