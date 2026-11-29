// Multi-Country & City Geo-targeted SEO Matrix for Global Intent
// Markets: India, USA, UAE, Qatar, Japan, China, UK, Canada, Australia, Singapore, Germany

export interface GeoLocation {
  country: string;
  countryCode: string;
  currency: string;
  languages: string[];
  cities: Array<{
    name: string;
    slug: string;
    state?: string;
    popularServices: string[];
  }>;
}

export const GEO_TARGETS: Record<string, GeoLocation> = {
  india: {
    country: "India",
    countryCode: "IN",
    currency: "INR",
    languages: ["English", "Hindi", "Tamil", "Telugu", "Bengali", "Marathi", "Gujarati"],
    cities: [
      { name: "Delhi", slug: "delhi", state: "Delhi NCR", popularServices: ["kundali", "vedic-astrology", "milan", "vastu", "tarot"] },
      { name: "Mumbai", slug: "mumbai", state: "Maharashtra", popularServices: ["tarot", "numerology", "astrology", "life-coaching", "therapy"] },
      { name: "Bangalore", slug: "bangalore", state: "Karnataka", popularServices: ["career-coaching", "tarot", "astrology", "mental-health", "numerology"] },
      { name: "Hyderabad", slug: "hyderabad", state: "Telangana", popularServices: ["vedic-astrology", "kundali", "milan", "vastu", "gemstone"] },
      { name: "Chennai", slug: "chennai", state: "Tamil Nadu", popularServices: ["vedic-astrology", "nadi-astrology", "panchang", "horoscope", "kundali"] },
      { name: "Kolkata", slug: "kolkata", state: "West Bengal", popularServices: ["astrology", "tantra", "tarot", "palmistry", "numerology"] },
      { name: "Ahmedabad", slug: "ahmedabad", state: "Gujarat", popularServices: ["kundali", "jain-astrology", "vastu", "numerology", "milan"] },
      { name: "Pune", slug: "pune", state: "Maharashtra", popularServices: ["astrology", "tarot", "therapy", "reiki", "yoga"] },
      { name: "Jaipur", slug: "jaipur", state: "Rajasthan", popularServices: ["vedic-astrology", "gemstones", "kundali", "palmistry", "vastu"] },
      { name: "Indore", slug: "indore", state: "Madhya Pradesh", popularServices: ["kundali", "jyotish", "vastu", "panchang", "tarot"] },
    ],
  },
  usa: {
    country: "United States",
    countryCode: "US",
    currency: "USD",
    languages: ["English", "Spanish"],
    cities: [
      { name: "New York", slug: "new-york", state: "NY", popularServices: ["psychic-reading", "tarot", "astrology", "therapy", "life-coaching"] },
      { name: "Los Angeles", slug: "los-angeles", state: "CA", popularServices: ["aura-reading", "tarot", "sound-healing", "reiki", "spiritual-coaching"] },
      { name: "San Francisco", slug: "san-francisco", state: "CA", popularServices: ["mindfulness", "therapy", "executive-coaching", "astrology", "meditation"] },
      { name: "Chicago", slug: "chicago", state: "IL", popularServices: ["tarot", "psychic", "astrology", "counselling", "numerology"] },
      { name: "Houston", slug: "houston", state: "TX", popularServices: ["vedic-astrology", "kundali", "tarot", "life-coach", "energy-healing"] },
      { name: "Miami", slug: "miami", state: "FL", popularServices: ["psychic-medium", "tarot", "sound-healing", "spiritual-guide", "reiki"] },
      { name: "Dallas", slug: "dallas", state: "TX", popularServices: ["astrology", "kundali", "relationship-coaching", "palmistry", "numerology"] },
      { name: "Seattle", slug: "seattle", state: "WA", popularServices: ["therapy", "astrology", "meditation", "sound-healing", "tarot"] },
    ],
  },
  uae: {
    country: "United Arab Emirates",
    countryCode: "AE",
    currency: "AED",
    languages: ["English", "Arabic", "Hindi", "Urdu"],
    cities: [
      { name: "Dubai", slug: "dubai", popularServices: ["vedic-astrology", "tarot-reading", "numerology", "vastu-feng-shui", "life-coaching"] },
      { name: "Abu Dhabi", slug: "abu-dhabi", popularServices: ["astrology-consultation", "spiritual-healing", "numerology", "meditation", "career-advice"] },
      { name: "Sharjah", slug: "sharjah", popularServices: ["kundali-reading", "vedic-jyotish", "gemstone-consultation", "tarot", "healing"] },
    ],
  },
  qatar: {
    country: "Qatar",
    countryCode: "QA",
    currency: "QAR",
    languages: ["English", "Arabic", "Hindi"],
    cities: [
      { name: "Doha", slug: "doha", popularServices: ["vedic-astrology", "online-tarot", "numerology", "kundali", "spiritual-guidance"] },
      { name: "Al Rayyan", slug: "al-rayyan", popularServices: ["astrology-reading", "tarot", "reiki-healing", "life-coaching", "energy-cleansing"] },
    ],
  },
  japan: {
    country: "Japan",
    countryCode: "JP",
    currency: "JPY",
    languages: ["Japanese", "English"],
    cities: [
      { name: "Tokyo", slug: "tokyo", popularServices: ["tarot-reading", "astrology", "face-reading", "palmistry", "reiki-energy"] },
      { name: "Osaka", slug: "osaka", popularServices: ["palm-reading", "numerology", "fortune-telling", "mindfulness", "feng-shui"] },
      { name: "Kyoto", slug: "kyoto", popularServices: ["zen-meditation", "sound-healing", "spiritual-counseling", "tarot", "aura"] },
    ],
  },
  china: {
    country: "China",
    countryCode: "CN",
    currency: "CNY",
    languages: ["Mandarin", "English"],
    cities: [
      { name: "Shanghai", slug: "shanghai", popularServices: ["feng-shui", "face-reading", "mian-xiang", "bazi-astrology", "tarot"] },
      { name: "Beijing", slug: "beijing", popularServices: ["feng-shui-consultant", "chinese-astrology", "i-ching", "meditation", "qigong"] },
      { name: "Guangzhou", slug: "guangzhou", popularServices: ["bazi-reading", "tarot-online", "fortune-consultation", "acupressure", "wellness"] },
      { name: "Shenzhen", slug: "shenzhen", popularServices: ["career-coaching", "numerology", "astrology", "mental-health", "life-mentor"] },
    ],
  },
  uk: {
    country: "United Kingdom",
    countryCode: "GB",
    currency: "GBP",
    languages: ["English"],
    cities: [
      { name: "London", slug: "london", popularServices: ["psychic-reading", "tarot-reading", "vedic-astrology", "therapy", "reiki-healing"] },
      { name: "Manchester", slug: "manchester", popularServices: ["mediumship", "tarot", "spiritual-healing", "astrology", "counselling"] },
      { name: "Birmingham", slug: "birmingham", popularServices: ["vedic-astrology", "kundali-matching", "tarot", "hypnotherapy", "numerology"] },
    ],
  },
  canada: {
    country: "Canada",
    countryCode: "CA",
    currency: "CAD",
    languages: ["English", "French", "Punjabi"],
    cities: [
      { name: "Toronto", slug: "toronto", popularServices: ["vedic-astrology", "tarot", "psychic", "therapy", "kundali"] },
      { name: "Vancouver", slug: "vancouver", popularServices: ["sound-healing", "reiki", "holistic-health", "astrology", "meditation"] },
      { name: "Calgary", slug: "calgary", popularServices: ["vedic-astrology", "kundali", "life-coaching", "tarot", "palmistry"] },
    ],
  },
  australia: {
    country: "Australia",
    countryCode: "AU",
    currency: "AUD",
    languages: ["English"],
    cities: [
      { name: "Sydney", slug: "sydney", popularServices: ["psychic-reading", "astrology", "tarot", "reiki", "relationship-coaching"] },
      { name: "Melbourne", slug: "melbourne", popularServices: ["sound-healing", "tarot-reader", "therapy", "spiritual-guide", "yoga-therapy"] },
      { name: "Brisbane", slug: "brisbane", popularServices: ["astrology-reading", "numerology", "energy-healing", "palm-reading", "hypnotherapy"] },
    ],
  },
  singapore: {
    country: "Singapore",
    countryCode: "SG",
    currency: "SGD",
    languages: ["English", "Mandarin", "Tamil", "Malay"],
    cities: [
      { name: "Singapore", slug: "singapore", popularServices: ["feng-shui", "vedic-astrology", "bazi-reading", "tarot-online", "executive-coaching"] },
    ],
  },
  germany: {
    country: "Germany",
    countryCode: "DE",
    currency: "EUR",
    languages: ["German", "English"],
    cities: [
      { name: "Berlin", slug: "berlin", popularServices: ["sound-healing", "tarot-reading", "psychological-counselling", "reiki", "meditation"] },
      { name: "Munich", slug: "munich", popularServices: ["astrology-consultation", "life-coaching", "hypnotherapy", "yoga-therapy", "wellness"] },
      { name: "Frankfurt", slug: "frankfurt", popularServices: ["executive-coaching", "stress-management", "vedic-astrology", "numerology", "tarot"] },
    ],
  },
};
