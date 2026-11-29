// Comprehensive Global Geo Targets & Commercial Search Intent Matrix
// Countries: India, USA, UAE, Qatar, Japan, China, UK, Canada, Australia, Singapore, Germany, Saudi Arabia, Kuwait, New Zealand, Ireland

export interface CityTarget {
  name: string;
  slug: string;
  state?: string;
  highIntentQueries: string[];
  intentFocus: "marriage" | "career" | "wealth" | "healing" | "psychic" | "executive";
}

export interface GeoCountry {
  country: string;
  countryCode: string;
  currency: string;
  currencySymbol: string;
  languages: string[];
  regions: CityTarget[];
}

export const PROGRAMMATIC_GEO_MATRIX: Record<string, GeoCountry> = {
  india: {
    country: "India",
    countryCode: "IN",
    currency: "INR",
    currencySymbol: "₹",
    languages: ["English", "Hindi", "Tamil", "Telugu", "Bengali", "Marathi", "Gujarati", "Kannada", "Malayalam"],
    regions: [
      { name: "Delhi NCR", slug: "delhi-ncr", state: "Delhi", intentFocus: "marriage", highIntentQueries: ["best astrologer in delhi ncr", "kundali matching for marriage delhi", "famous jyotish in connaught place", "vastu consultant south delhi", "love problem solution astrologer delhi"] },
      { name: "Mumbai", slug: "mumbai", state: "Maharashtra", intentFocus: "career", highIntentQueries: ["top astrologer in south mumbai", "celebrity astrologer bandra", "tarot card reading mumbai", "numerologist in andheri", "career astrology consultation mumbai"] },
      { name: "Bangalore", slug: "bangalore", state: "Karnataka", intentFocus: "career", highIntentQueries: ["tech career astrology bangalore", "startup founder life coaching bangalore", "tarot reading koramangala", "vedic astrologer indiranagar", "anxiety counselling online bangalore"] },
      { name: "Hyderabad", slug: "hyderabad", state: "Telangana", intentFocus: "marriage", highIntentQueries: ["ashtakoota guna milan hyderabad", "best vedic astrologer banjara hills", "marriage matchmaking expert hyderabad", "gemstone recommendation hyderabad", "rahu ketu dosha nivaran hyderabad"] },
      { name: "Chennai", slug: "chennai", state: "Tamil Nadu", intentFocus: "marriage", highIntentQueries: ["genuine nadi astrologer chennai", "tamil jathagam matching online", "famous astrologer t nagar", "panchangam and auspicious muhurtham chennai", "dosham remedies chennai"] },
      { name: "Kolkata", slug: "kolkata", state: "West Bengal", intentFocus: "wealth", highIntentQueries: ["best tantra astrologer kolkata", "palmistry specialist kolkata", "vedic jyotish salt lake", "gemstone specialist kolkata", "business horoscope consultation kolkata"] },
      { name: "Ahmedabad", slug: "ahmedabad", state: "Gujarat", intentFocus: "wealth", highIntentQueries: ["business growth astrology ahmedabad", "jain astrologer ahmedabad", "vastu shastra expert gujarat", "kundali milan ahmedabad", "share market astrology consultation"] },
      { name: "Pune", slug: "pune", state: "Maharashtra", intentFocus: "healing", highIntentQueries: ["psychological counseling online pune", "reiki grandmaster pune", "tarot reader kothrud", "kundali reading pune", "holistic wellness guide viman nagar"] },
      { name: "Jaipur", slug: "jaipur", state: "Rajasthan", intentFocus: "wealth", highIntentQueries: ["certified gemstone astrologer jaipur", "birth stone consultation jaipur", "traditional vedic pandit jaipur", "kundali dosh nivaran jaipur", "palmist jaipur"] },
      { name: "Indore", slug: "indore", state: "Madhya Pradesh", intentFocus: "marriage", highIntentQueries: ["top astrologer indore", "kundali milan expert vijay nagar", "panchang muhurat indore", "vastu consultant indore", "jyotish consultation online indore"] },
      { name: "Surat", slug: "surat", state: "Gujarat", intentFocus: "wealth", highIntentQueries: ["business astrology surat", "textile diamond business horoscope surat", "kundali maker surat", "vastu expert surat"] },
      { name: "Chandigarh", slug: "chandigarh", state: "Punjab/Haryana", intentFocus: "career", highIntentQueries: ["foreign travel visa astrology chandigarh", "career prediction astrologer chandigarh", "tarot reader sector 17", "matchmaking kundali chandigarh"] },
      { name: "Lucknow", slug: "lucknow", state: "Uttar Pradesh", intentFocus: "marriage", highIntentQueries: ["famous astrologer hazratganj", "janam kundali specialist lucknow", "manglik dosha remedy lucknow", "palm reader lucknow"] },
      { name: "Kochi", slug: "kochi", state: "Kerala", intentFocus: "healing", highIntentQueries: ["kerala traditional astrology online", "prashna astrology expert kochi", "ayurvedic mental health kochi", "reiki healer ernakulam"] },
    ],
  },
  usa: {
    country: "United States",
    countryCode: "US",
    currency: "USD",
    currencySymbol: "$",
    languages: ["English", "Spanish"],
    regions: [
      { name: "New York City", slug: "new-york-city", state: "NY", intentFocus: "psychic", highIntentQueries: ["accurate psychic medium nyc", "manhattan tarot card reader", "best astrologer in new york", "licensed spiritual therapist nyc", "executive aura reading new york"] },
      { name: "Los Angeles", slug: "los-angeles", state: "CA", intentFocus: "healing", highIntentQueries: ["sound healing ceremony los angeles", "celebrity intuitive reader hollywood", "reiki master santa monica", "tarot reading venice beach", "past life regression therapist la"] },
      { name: "San Francisco", slug: "san-francisco", state: "CA", intentFocus: "executive", highIntentQueries: ["tech founder mindfulness coach bay area", "ai spiritual guide san francisco", "executive life coach silicon valley", "stress therapy downtown sf", "astrology chart reading palo alto"] },
      { name: "Chicago", slug: "chicago", state: "IL", intentFocus: "career", highIntentQueries: ["licensed relationship therapist chicago", "psychic hotline chicago", "vedic astrology reading illinois", "numerology consultant downtown chicago"] },
      { name: "Houston", slug: "houston", state: "TX", intentFocus: "marriage", highIntentQueries: ["vedic astrologer in houston tx", "kundali matching indian community houston", "spiritual psychic sugar land", "energy healing katy tx"] },
      { name: "Miami", slug: "miami", state: "FL", intentFocus: "healing", highIntentQueries: ["psychic medium south beach", "spiritual energy cleansing miami", "tarot card reader brickell", "holistic wellness retreats miami"] },
      { name: "Dallas", slug: "dallas", state: "TX", intentFocus: "wealth", highIntentQueries: ["business coach dallas tx", "vedic horoscope consultation dallas", "marriage counselor plano tx", "tarot readings fort worth"] },
      { name: "Seattle", slug: "seattle", state: "WA", intentFocus: "healing", highIntentQueries: ["somatic anxiety therapy seattle", "mindfulness meditation belltown", "astrology reading capitol hill", "intuitive energy reader seattle"] },
      { name: "Atlanta", slug: "atlanta", state: "GA", intentFocus: "career", highIntentQueries: ["holistic life coach atlanta", "intuitive tarot reader buckhead", "spiritual advisor georgia", "chakra healing midtown atlanta"] },
      { name: "Austin", slug: "austin", state: "TX", intentFocus: "healing", highIntentQueries: ["spiritual life coach austin", "sound bath healing south congress", "tarot reading east austin", "psychedelic integration therapy austin"] },
    ],
  },
  uae: {
    country: "United Arab Emirates",
    countryCode: "AE",
    currency: "AED",
    currencySymbol: "AED ",
    languages: ["English", "Arabic", "Hindi", "Urdu"],
    regions: [
      { name: "Dubai", slug: "dubai", intentFocus: "executive", highIntentQueries: ["famous indian astrologer in dubai", "best tarot reader dubai marina", "business astrology consultation downtown dubai", "vastu consultant palm jumeirah", "executive mindset coach dubai DIFC"] },
      { name: "Abu Dhabi", slug: "abu-dhabi", intentFocus: "wealth", highIntentQueries: ["vedic jyotish abu dhabi", "numerology analysis abu dhabi", "certified reiki master al reem island", "relationship counselor abu dhabi"] },
      { name: "Sharjah", slug: "sharjah", intentFocus: "marriage", highIntentQueries: ["kundali matching sharjah", "gemstone astrology sharjah", "spiritual advisor uae indian expat", "horoscope reading sharjah"] },
    ],
  },
  qatar: {
    country: "Qatar",
    countryCode: "QA",
    currency: "QAR",
    currencySymbol: "QAR ",
    languages: ["English", "Arabic", "Hindi"],
    regions: [
      { name: "Doha", slug: "doha", intentFocus: "career", highIntentQueries: ["online vedic astrologer doha qatar", "tarot reader west bay doha", "free birth chart analysis doha", "numerologist the pearl qatar", "mental wellness coaching qatar"] },
      { name: "Al Rayyan", slug: "al-rayyan", intentFocus: "healing", highIntentQueries: ["spiritual distance healing qatar", "astrology remedies al rayyan", "online life coach qatar", "chakra balancing doha"] },
    ],
  },
  uk: {
    country: "United Kingdom",
    countryCode: "GB",
    currency: "GBP",
    currencySymbol: "£",
    languages: ["English"],
    regions: [
      { name: "London", slug: "london", intentFocus: "psychic", highIntentQueries: ["authentic psychic medium central london", "celebrity tarot reader mayfair", "top vedic astrologer wembley", "holistic psychotherapist kensington", "spiritual life coach canary wharf"] },
      { name: "Manchester", slug: "manchester", intentFocus: "healing", highIntentQueries: ["spiritual healing manchester", "tarot reader deansgate", "vedic astrology greater manchester", "counselling online northern quarter"] },
      { name: "Birmingham", slug: "birmingham", intentFocus: "marriage", highIntentQueries: ["indian astrologer soho road birmingham", "kundali milan west midlands", "hypnotherapy anxiety birmingham", "tarot consultation solihull"] },
      { name: "Leicester", slug: "leicester", intentFocus: "marriage", highIntentQueries: ["famous hindu priest astrologer leicester", "belgrave road kundali specialist", "birth chart matching leicestershire", "gemstone advice leicester"] },
    ],
  },
  canada: {
    country: "Canada",
    countryCode: "CA",
    currency: "CAD",
    currencySymbol: "CA$",
    languages: ["English", "French", "Punjabi"],
    regions: [
      { name: "Toronto", slug: "toronto", intentFocus: "career", highIntentQueries: ["best vedic astrologer gta toronto", "accurate psychic brampton", "tarot card reading mississauga", "life coaching downtown toronto", "cbt therapy online ontario"] },
      { name: "Vancouver", slug: "vancouver", intentFocus: "healing", highIntentQueries: ["holistic energy healer vancouver", "sound therapy kitsilano", "vedic astrology surrey bc", "tarot reader gastown", "mindfulness coach british columbia"] },
      { name: "Calgary", slug: "calgary", intentFocus: "wealth", highIntentQueries: ["career astrologer calgary", "kundali match alberta", "executive life coach calgary", "palm reading calgary"] },
    ],
  },
  australia: {
    country: "Australia",
    countryCode: "AU",
    currency: "AUD",
    currencySymbol: "A$",
    languages: ["English"],
    regions: [
      { name: "Sydney", slug: "sydney", intentFocus: "psychic", highIntentQueries: ["trusted psychic medium sydney", "vedic astrologer parramatta", "tarot reader bondi beach", "holistic anxiety counseling surry hills", "relationship coach cbd sydney"] },
      { name: "Melbourne", slug: "melbourne", intentFocus: "healing", highIntentQueries: ["intuitive tarot reading fitzroy", "sound healing brunswick melbourne", "indian astrologer dandenong", "life purpose coach south yarra"] },
      { name: "Brisbane", slug: "brisbane", intentFocus: "career", highIntentQueries: ["spiritual advisor brisbane", "astrology chart fortitude valley", "energy healer gold coast", "numerology reading sunnybank"] },
    ],
  },
  singapore: {
    country: "Singapore",
    countryCode: "SG",
    currency: "SGD",
    currencySymbol: "S$",
    languages: ["English", "Mandarin", "Tamil", "Malay"],
    regions: [
      { name: "Singapore Central", slug: "singapore-central", intentFocus: "executive", highIntentQueries: ["feng shui master cbd singapore", "bazi astrology reading orchard", "vedic astrologer little india singapore", "executive executive coach marina bay", "tarot reader tiong bahru"] },
      { name: "Jurong", slug: "jurong", intentFocus: "career", highIntentQueries: ["numerology career advice singapore", "face reading physiognomy singapore", "online therapy session singapore", "crystal healing singapore"] },
    ],
  },
  japan: {
    country: "Japan",
    countryCode: "JP",
    currency: "JPY",
    currencySymbol: "¥",
    languages: ["Japanese", "English"],
    regions: [
      { name: "Tokyo", slug: "tokyo", intentFocus: "psychic", highIntentQueries: ["english speaking tarot reader tokyo", "shibuya fortune teller", "western astrology ginza", "mian xiang face reading roppongi", "sound healing shinjuku"] },
      { name: "Osaka", slug: "osaka", intentFocus: "career", highIntentQueries: ["palmistry reading umeda osaka", "bazi fortune analysis nanba", "mindfulness meditation kansai", "tarot card reading osaka"] },
      { name: "Kyoto", slug: "kyoto", intentFocus: "healing", highIntentQueries: ["zen meditation coaching kyoto", "spiritual cleansing kansai", "aura reading kyoto", "sound therapy arashiyama"] },
    ],
  },
  china: {
    country: "China",
    countryCode: "CN",
    currency: "CNY",
    currencySymbol: "¥",
    languages: ["Mandarin", "English"],
    regions: [
      { name: "Shanghai", slug: "shanghai", intentFocus: "executive", highIntentQueries: ["bazi master pudong shanghai", "feng shui commercial consultation jing'an", "tarot reader french concession", "executive leadership coaching shanghai"] },
      { name: "Beijing", slug: "beijing", intentFocus: "wealth", highIntentQueries: ["traditional chinese metaphysics beijing", "i ching divination expert chaoyang", "face reading analysis haidian", "vipassana meditation coaching"] },
      { name: "Shenzhen", slug: "shenzhen", intentFocus: "career", highIntentQueries: ["tech founder career astrology nanshan", "mindfulness stress coach futian", "numerology life path reading shenzhen", "ai fortune telling online"] },
      { name: "Guangzhou", slug: "guangzhou", intentFocus: "wealth", highIntentQueries: ["cantonese bazi reading tianhe", "feng shui master guangdong", "tarot divination yuexiu", "natural wellness consultant"] },
    ],
  },
  germany: {
    country: "Germany",
    countryCode: "DE",
    currency: "EUR",
    currencySymbol: "€",
    languages: ["German", "English"],
    regions: [
      { name: "Berlin", slug: "berlin", intentFocus: "healing", highIntentQueries: ["sound healing ceremony berlin kreuzberg", "tarot reading mitte berlin", "breathwork and reiki neukoelln", "psychological counselor english speaking berlin", "spiritual life coach friedrichshain"] },
      { name: "Munich", slug: "munich", intentFocus: "executive", highIntentQueries: ["executive coach munich bavaria", "vedic astrology reading schwabing", "stress management therapist munich", "tarot consultation maxvorstadt"] },
      { name: "Frankfurt", slug: "frankfurt", intentFocus: "wealth", highIntentQueries: ["financial district executive coaching frankfurt", "career transition astrology hesse", "numerology reading frankfurt", "mindfulness training bornheim"] },
    ],
  },
};
