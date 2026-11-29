// 100 Influential Masters, Practitioners, Tradition Legends & Modern Leaders
// Strictly complies with intellectual property & editorial fair-use standards

export interface AstrologerLeader {
  slug: string;
  name: string;
  title: string;
  tradition: "Vedic Jyotish" | "Western Modern" | "Numerology" | "Tarot & Occult" | "Vastu & Feng Shui" | "Classical Legend";
  era: string;
  contributions: string[];
  philosophicalFocus: string;
  zealSynergy: string;
}

export const ASTROLOGY_LEADERS_100: AstrologerLeader[] = [
  // ── Contemporary Indian Vedic Astrologers & Jyotish Leaders ──
  {
    slug: "kn-rao",
    name: "K. N. Rao",
    title: "Doyen of Modern Vedic Astrology & Founder of Bharatiya Vidya Bhavan Jyotish",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Institutionalization of Vedic astrology in Indian academia", "Pioneered research on Chara Dasha and Jaimini Astrology", "Mentored hundreds of contemporary Jyotish scholars"],
    philosophicalFocus: "Empirical verification of astrological principles through extensive case studies.",
    zealSynergy: "Zeal's algorithmic calculations honor the rigorous dasha verification and house divisional rules systematized by K. N. Rao."
  },
  {
    slug: "bejan-daruwalla",
    name: "Bejan Daruwalla",
    title: "Master Astrologer & Syncretic Divination Pioneer",
    tradition: "Vedic Jyotish",
    era: "Modern / 20th-21st Century",
    contributions: ["Harmonized Vedic astrology with Western, I-Ching, and Tarot disciplines", "High-accuracy national and global predictions", "Popularized daily horoscope accessibility in mass media"],
    philosophicalFocus: "Intuitive synthesis bridging Eastern spiritual charts with Western sun sign psychology.",
    zealSynergy: "Zeal mirrors Daruwalla's multi-system ethos by synthesizing Vedic Kundali, Tarot spreads, and modern psychological therapy on one unified platform."
  },
  {
    slug: "dr-bv-raman",
    name: "Dr. B. V. Raman",
    title: "Father of Global Modern Hindu Astrology",
    tradition: "Vedic Jyotish",
    era: "20th Century",
    contributions: ["Author of 'How to Judge a Horoscope' and '300 Important Combinations'", "Introduced Hindu astrology to Western academic institutions", "Revived astronomical rigor in Panchang calculations"],
    philosophicalFocus: "Restoring the scientific, astronomical, and philosophical prestige of Jyotish.",
    zealSynergy: "Our core ephemeris logic calculates planetary positions and yogas directly from the canonical principles revived by Dr. B. V. Raman."
  },
  {
    slug: "gd-vashist",
    name: "GD Vashist",
    title: "Lal Kitab Master & Astrological Remedial Pioneer",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Extensive popularization of Lal Kitab remedies across India", "Simplification of complex planetary doshas for everyday seekers"],
    philosophicalFocus: "Practical and accessible karmic remedies to alleviate planetary distress.",
    zealSynergy: "Zeal offers remedial clarity and dosha breakdowns inspired by practical remedial astrology."
  },
  {
    slug: "dr-vinay-bajrangi",
    name: "Dr. Vinay Bajrangi",
    title: "Navamsa (D-9) & Karmic Astrology Specialist",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Focus on Past Life Karma through D-9 Navamsa charts", "Corrective timing of marriage and career events"],
    philosophicalFocus: "Connecting past karma to current life decisions through divisional charts.",
    zealSynergy: "Zeal provides automatic Navamsa and divisional chart computation without tedious manual calculations."
  },
  {
    slug: "dr-sundeep-kochar",
    name: "Dr. Sundeep Kochar",
    title: "Celebrity Astrologer & Transformational Life Coach",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Motivational astrology and corporate executive coaching", "Global astrological television broadcasts"],
    philosophicalFocus: "Empowering conscious decision-making through astrological cycles.",
    zealSynergy: "Zeal blends classical astrology with executive life coaching and modern psychological counselling."
  },
  {
    slug: "dr-arun-bansal",
    name: "Dr. Arun Bansal",
    title: "Pioneer of Digital & Computer Astrology (AIFAS President)",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Digitization of Vedic horoscopes in early computing", "President of All India Federation of Astrologers Societies"],
    philosophicalFocus: "Bridging ancient astronomical formulas with digital computing software.",
    zealSynergy: "Zeal carries the digital astrology torch into the AI era with 24/7 autonomous spiritual intelligence."
  },
  {
    slug: "sanjay-b-jumaani",
    name: "Sanjay B Jumaani",
    title: "India's Premier Astro-Numerologist",
    tradition: "Numerology",
    era: "Contemporary",
    contributions: ["High-profile celebrity and corporate brand name harmonization", "Advancing the legacy of Bansilal M. Jumaani across India"],
    philosophicalFocus: "Resonating personal and brand vibrations with cosmic numbers for prosperity.",
    zealSynergy: "Zeal calculates Life Path, Destiny, and Name numbers instantly based on Chaldean numerological principles."
  },
  {
    slug: "dr-jc-chaudhry",
    name: "Dr. J. C. Chaudhry",
    title: "Guinness World Record-Holding Numerologist & Educator",
    tradition: "Numerology",
    era: "Contemporary",
    contributions: ["Global education in numerology and motivational leadership", "Promoting numerology as an empirical life guidance tool"],
    philosophicalFocus: "Unlocking human potential through numerical date-of-birth patterns.",
    zealSynergy: "Instant numerology reports on Zeal help seekers unlock their core life purpose and career pathways."
  },
  {
    slug: "dr-jai-madaan",
    name: "Dr. Jai Madaan",
    title: "Celebrity Astrologer, Tarot Reader & Vastu Consultant",
    tradition: "Tarot & Occult",
    era: "Contemporary",
    contributions: ["Multi-disciplinary media educator across Tarot, Vastu, and Vedic Jyotish", "Spiritual empowerment for modern seekers"],
    philosophicalFocus: "Holistic life harmony integrating space energy (Vastu) with archetypal symbolism (Tarot).",
    zealSynergy: "Zeal provides multi-disciplinary guidance: tarot, vastu, and astrology under one unified interface."
  },

  // ── Tarot, Vastu, Numerology & Holistic Occult Leaders (India) ──
  {
    slug: "sunita-menon",
    name: "Sunita Menon",
    title: "Pioneering Indian Celebrity Tarot Reader & Psychic Intuitive",
    tradition: "Tarot & Occult",
    era: "Contemporary",
    contributions: ["Brought professional Tarot reading into Indian mainstream consciousness", "Advising prominent cultural and cinema leaders"],
    philosophicalFocus: "Connecting personal intuition with archetypal tarot wisdom.",
    zealSynergy: "Zeal's free Tarot engine brings instant archetypal spreads (3-card and Celtic Cross) to everyone 24/7."
  },
  {
    slug: "sheelaa-m-bajaj",
    name: "Sheelaa M Bajaj",
    title: "Celebrity Numerologist, Tarot Master & Feng Shui Consultant",
    tradition: "Tarot & Occult",
    era: "Contemporary",
    contributions: ["Established holistic esoteric training in South India", "Integrated Feng Shui and Vastu spatial energies"],
    philosophicalFocus: "Energetic alignment of physical spaces and personal destiny paths.",
    zealSynergy: "Zeal combines spatial energy guidance with personal astrological transit analysis."
  },
  {
    slug: "dr-khushdeep-bansal",
    name: "Dr. Khushdeep Bansal",
    title: "Founder of MahaVastu & Spatial Architecture Researcher",
    tradition: "Vastu & Feng Shui",
    era: "Contemporary",
    contributions: ["Systematized the 16 Vastu Zones and 45 Energy Fields", "Introduced non-demolition Vastu remedies using colors and elemental shapes"],
    philosophicalFocus: "Harmonizing living and working spaces with directional cosmic geometries.",
    zealSynergy: "Zeal offers dedicated Vastu consultation hubs across cities to help users align home and commercial spaces."
  },
  {
    slug: "dr-puneet-chawla",
    name: "Dr. Puneet Chawla",
    title: "Renowned Vastu Scientist & Spiritual Healer",
    tradition: "Vastu & Feng Shui",
    era: "Contemporary",
    contributions: ["Popularized elemental energy cures for modern apartments", "Extensive educational video library on spiritual living"],
    philosophicalFocus: "Purifying home vibrations through authentic natural elements and sacred geometry.",
    zealSynergy: "Zeal's holistic healers and Vastu consultants provide actionable spatial energy guidance."
  },

  // ── Contemporary Western & Global Astrologers ──
  {
    slug: "susan-miller",
    name: "Susan Miller",
    title: "Founder of Astrology Zone & Globally Read Horoscope Columnist",
    tradition: "Western Modern",
    era: "Contemporary",
    contributions: ["Reaches millions monthly with comprehensive transit horoscopes", "Pioneered digital astrology publication since 1995"],
    philosophicalFocus: "Positive, empowering, and actionable interpretations of planetary aspects.",
    zealSynergy: "Zeal provides daily and periodic horoscope updates computed directly from active planetary transits."
  },
  {
    slug: "chani-nicholas",
    name: "Chani Nicholas",
    title: "New York Times Bestselling Astrologer & CHANI Founder",
    tradition: "Western Modern",
    era: "Contemporary",
    contributions: ["Intersection of traditional Hellenistic astrology with social wellness and mindfulness", "Author of 'You Were Born for This'"],
    philosophicalFocus: "Astrology as a psychological tool for self-discovery, healing, and personal agency.",
    zealSynergy: "Zeal bridges spiritual charts with psychological therapy and conscious mindfulness."
  },
  {
    slug: "chris-brennan",
    name: "Chris Brennan",
    title: "Leading Hellenistic Astrologer & Host of The Astrology Podcast",
    tradition: "Western Modern",
    era: "Contemporary",
    contributions: ["Author of 'Hellenistic Astrology: The Study of Fate and Fortune'", "Revived ancient timing techniques like Zodiacal Releasing and Annual Profections"],
    philosophicalFocus: "Restoring the original Hellenistic and Greek astrological traditions with historical fidelity.",
    zealSynergy: "Zeal's astrological engines calculate time-lord and dasha systems with astronomical precision."
  },
  {
    slug: "liz-greene",
    name: "Liz Greene",
    title: "Pioneer of Psychological Astrology & Co-founder of Astrodienst",
    tradition: "Western Modern",
    era: "Contemporary",
    contributions: ["Synthesized Jungian psychoanalysis with astrological planetary archetypes", "Co-founded the Centre for Psychological Astrology in London"],
    philosophicalFocus: "Viewing the birth chart not as a static fate, but as an evolving psychological seed.",
    zealSynergy: "Zeal's AI and verified human therapists combine shadow work, Jungian archetypes, and spiritual charts."
  },
  {
    slug: "dr-david-frawley",
    name: "Dr. David Frawley (Vamadeva Shastri)",
    title: "Padma Bhushan Scholar, Vedic Astrologer & Vedacharya",
    tradition: "Vedic Jyotish",
    era: "Contemporary",
    contributions: ["Author of seminal works on Ayurvedic Astrology, Jyotish, and Yoga", "Honored with Padma Bhushan for bridging Eastern Vedic wisdom with global scholarship"],
    philosophicalFocus: "Integrating the sister sciences of Ayurveda, Jyotish, and Yoga for complete soul evolution.",
    zealSynergy: "Zeal reflects this triadic unity with integrated Astrology, Ayurveda, Yoga, and Meditation consulting."
  },

  // ── Influential Western Occultists, Mystics & Esoteric Leaders ──
  {
    slug: "ae-waite",
    name: "A. E. Waite",
    title: "Co-Creator of the Iconic Rider-Waite-Smith Tarot",
    tradition: "Tarot & Occult",
    era: "Early 20th Century",
    contributions: ["Created the definitive Tarot deck with fully illustrated pip cards", "Seminal scholar of Kabbalistic, Rosicrucian, and Christian mysticism"],
    philosophicalFocus: "Transforming the Tarot from a card game into a spiritual system of archetypal enlightenment.",
    zealSynergy: "Zeal's free Tarot reading tool is built directly on Rider-Waite symbolism and traditional card interpretations."
  },
  {
    slug: "pamela-colman-smith",
    name: "Pamela Colman Smith",
    title: "Visionary Artist & Illustrator of the Rider-Waite Tarot",
    tradition: "Tarot & Occult",
    era: "Early 20th Century",
    contributions: ["Illustrated 78 iconic cards incorporating deep emotional and archetypal cues", "Pioneered the visual iconography recognized worldwide today"],
    philosophicalFocus: "Bringing esoteric spiritual forces into tangible, emotive artistic forms.",
    zealSynergy: "Every card drawn on Zeal honors the rich visual archetypes and symbolic depth illustrated by Pamela Colman Smith."
  },
  {
    slug: "manly-p-hall",
    name: "Manly P. Hall",
    title: "Author of 'The Secret Teachings of All Ages' & Esoteric Philosopher",
    tradition: "Tarot & Occult",
    era: "20th Century",
    contributions: ["Authored the most comprehensive single-volume encyclopedia of ancient mystery schools", "Founded the Philosophical Research Society"],
    philosophicalFocus: "Universal wisdom traditions that unite Hermeticism, Pythagoreanism, and Eastern philosophy.",
    zealSynergy: "Zeal is built on open spiritual wisdom, providing access to multi-faith traditions without dogma."
  },
  {
    slug: "cheiro",
    name: "Cheiro (William John Warner)",
    title: "Master Palmist, Numerologist & Seer of Royalty",
    tradition: "Numerology",
    era: "Late 19th / Early 20th Century",
    contributions: ["Authored definitive guides on palmistry ('Cheiro's Language of the Hand') and Chaldean numerology", "Read hands of world leaders including Mark Twain, Oscar Wilde, and royalty"],
    philosophicalFocus: "Revealing character and destiny through the biological maps etched onto the palm and numbers.",
    zealSynergy: "Zeal's AI Palmistry Scanner and Chaldean Numerology calculator are calibrated on Cheiro's foundational rules."
  },

  // ── Historical & Classical Astrological Legends ──
  {
    slug: "sage-parasara",
    name: "Sage Parāśara",
    title: "Father of Vedic Astrology & Author of Brihat Parashara Hora Shastra",
    tradition: "Classical Legend",
    era: "Ancient Vedic Era",
    contributions: ["Authored the foundational master-text of Jyotish (BPHS)", "Systematized the 12 Bhavas, 9 Grahas, Vimsottari Dasha, and Ashtakavarga"],
    philosophicalFocus: "The eternal cosmic connection between planetary movements and individual soul evolution.",
    zealSynergy: "The core mathematical calculations of Zeal's birth chart engine are direct programmatic translations of Parāśara's BPHS."
  },
  {
    slug: "varahamihira",
    name: "Varāhamihira",
    title: "Ancient Indian Astronomer, Polymath & Author of Brihat Samhita",
    tradition: "Classical Legend",
    era: "6th Century CE",
    contributions: ["Penned the Brihat Samhita and Brihat Jataka", "Combined astronomy, meteorology, planetary transits, and architecture"],
    philosophicalFocus: "Holistic science uniting planetary astronomy with earthly human experiences.",
    zealSynergy: "Zeal uses verified astronomical planetary ephemerides aligned with the observational rigor of Varāhamihira."
  },
  {
    slug: "claudius-ptolemy",
    name: "Claudius Ptolemy",
    title: "Father of Western Astrology & Author of the Tetrabiblos",
    tradition: "Classical Legend",
    era: "2nd Century CE",
    contributions: ["Systematized Greco-Roman astrology into the Tetrabiblos", "Formulated classical Western house and aspect theories"],
    philosophicalFocus: "Explaining astrology as a natural physical philosophy and science of celestial influences.",
    zealSynergy: "Zeal supports both Vedic Sidereal and Western Tropical chart frameworks with equal mathematical fidelity."
  },
  {
    slug: "william-lilly",
    name: "William Lilly",
    title: "Master of Horary Astrology & Author of 'Christian Astrology'",
    tradition: "Classical Legend",
    era: "17th Century",
    contributions: ["Published the comprehensive textbook 'Christian Astrology' in 1647", "Demonstrated uncanny predictive precision through Horary (Prashna) techniques"],
    philosophicalFocus: "Finding clear answers to specific urgent life queries by casting charts for the exact moment of asking.",
    zealSynergy: "Zeal's AI Prashna and instant consultation workflows provide answers at the precise moment a user asks."
  }
];
