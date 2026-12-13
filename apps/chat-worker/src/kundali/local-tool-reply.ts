import type { PrivateKundaliChart } from "@zeal/astrology/types";
import type { ConversationLanguage } from "../support/multilingual";
import type { InterpretationIntent, PrivateAstrologyTool } from "./interpretation-intent";
import { projectChartFacts, renderChartSelection, topicFocus } from "./private-interpretation";

const names: Record<PrivateAstrologyTool, string> = {
  d1: "D1 · Rashi", d2: "D2 · Hora", d3: "D3 · Drekkana", d7: "D7 · Saptamsha", d9: "D9 · Navamsha",
  d10: "D10 · Dashamsha", d12: "D12 · Dwadashamsha", western: "Western natal · Tropical",
  nakshatra: "Moon Nakshatra / Pada", periods: "Mahadasha / Antardasha", panchang: "Birth Panchang",
  transit: "Transits", unsupported: "Requested calculation",
};
const traditions: [string, string, string] = [
  "These values describe a calculation or a traditional convention. They do not predict events.",
  "ये गणना या परंपरागत पद्धति के परिणाम हैं। इनसे घटनाओं की भविष्यवाणी नहीं होती।",
  "Yeh ganana ya parampara ke results hain. Inse events predict nahi hote.",
];
const vargaThemes: Partial<Record<PrivateAstrologyTool, [string, string, string]>> = {
  d2: ["Hora is used traditionally to reflect on resources and their stewardship.", "होरा में संसाधनों और उनके उपयोग पर विचार किया जाता है।", "Hora mein resources aur unke istemal par socha jata hai."],
  d3: ["Drekkana is traditionally associated with siblings and initiative.", "द्रेष्काण को पारंपरिक रूप से भाई-बहनों और पहल से जोड़ा जाता है।", "Drekkana ko parampara mein siblings aur initiative se joda jata hai."],
  d7: ["Saptamsha traditionally addresses family and care. It cannot assess fertility.", "सप्तमांश को परिवार और देखभाल से जोड़ा जाता है। इससे प्रजनन क्षमता का आकलन नहीं होता।", "Saptamsha family aur care par sochne ka zariya hai. Isse fertility ka assessment nahi hota."],
  d10: ["Dashamsha is a traditional lens for work and public responsibilities. It cannot establish career outcomes.", "दशमांश काम और सार्वजनिक ज़िम्मेदारियों पर विचार का पारंपरिक तरीका है। इससे करियर का परिणाम तय नहीं होता।", "Dashamsha kaam aur public responsibilities par sochne ka tareeka hai. Isse career ka outcome tay nahi hota."],
  d12: ["Dwadashamsha invites reflection on family background without making claims about relatives.", "द्वादशांश से पारिवारिक पृष्ठभूमि पर विचार किया जाता है। इससे रिश्तेदारों के बारे में तथ्य तय नहीं होते।", "Dwadashamsha family background par sochne ka tareeka hai, relatives ke bare mein facts nahi."],
};

const VARGA_TOPIC: Partial<Record<PrivateAstrologyTool, NonNullable<InterpretationIntent["topics"]>[number]>> = {
  d10: "career", d9: "relationships", d2: "wealth",
};

export function renderLocalTools(snapshot: PrivateKundaliChart, intent: InterpretationIntent,
  language: ConversationLanguage, knowledge?: string | { title: string; summary?: string }) {
  const knowledgeTitle = typeof knowledge === "string" ? knowledge : knowledge?.title;
  const knowledgeSummary = typeof knowledge === "string" ? undefined : knowledge?.summary;
  const explained = new Set<string>();
  const asked = new Set(intent.topics?.length ? intent.topics : [intent.topic]);
  const i = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const western = snapshot.provenance.method === "western-tropical-whole-sign";
  const summaries = snapshot.summaries;
  const requested = [...new Set(intent.tools ?? [])];
  const tools = requested.filter(tool => tool !== "western" || requested.length === 1 || !requested.includes("transit"));
  const unavailable = ["Unavailable in this consultant’s verified tools.", "इस सलाहकार के सत्यापित टूल में उपलब्ध नहीं है।",
    "Is consultant ke verified tools mein available nahi hai."][i];
  const sections = tools.map(tool => {
    if (tool === "western" || tool.startsWith("d")) {
      const division = Number(tool.slice(1));
      const chart = western ? tool === "western" ? snapshot.chart : null
        : tool === "d1" ? snapshot.chart : snapshot.divisionalCharts.find(c => c.division === division);
      // A topic varga answers its own topic; D1 answers every topic asked.
      const vargaTopic = VARGA_TOPIC[tool];
      const scoped: InterpretationIntent = vargaTopic && asked.has(vargaTopic)
        ? { ...intent, topic: vargaTopic, topics: undefined } : intent;
      const placement = chart && projectChartFacts(chart, scoped, snapshot.provenance.version);
      const limit = scoped.includeAscendant || scoped.planets.length > 1 || (scoped.topics?.length ?? 0) > 1
        || scoped.topic === "career" || scoped.topic === "wealth" ? 4 : 2;
      return placement ? renderChartSelection(placement, placement.facts.slice(0, limit), language, names[tool], western,
        chart ? topicFocus(chart, scoped) : [], explained)
        + (vargaThemes[tool] ? "\n" + vargaThemes[tool][i] : "")
        : "**" + names[tool] + "**\n" + unavailable;
    }

    let value: string | undefined;
    if (tool === "transit" && (!intent.transitSystem || intent.transitSystem === (western ? "western" : "vedic")) && summaries?.transit) {
      const { date, timezone, planets } = summaries.transit;
      const selected = intent.planets.length ? planets.filter(p => intent.planets.some(planet => planet === p.planet)) : planets;
      if (selected.length) value = `${western ? "Tropical" : "Sidereal Lahiri"} · ${date} · 12:00 (${timezone})\n`
        + selected.map(p => p.planet + " — " + p.sign).join("; ");
    }
    if (tool === "transit" && intent.transitDate !== undefined && !summaries?.transit) {
      value = ["Enter a valid transit date as YYYY-MM-DD.", "गोचर की तारीख YYYY-MM-DD में दें।",
        "Gochar ki valid date YYYY-MM-DD mein dein."][i];
    }
    if (!western && tool === "nakshatra" && summaries?.moon) {
      value = summaries.moon.nakshatra + " · Pada " + summaries.moon.pada + " (D1 Moon)";
    }
    if (!western && tool === "periods" && summaries?.periods) {
      const { date, mahadasha, antardasha } = summaries.periods;
      value = `${mahadasha} / ${antardasha} · ${date} UTC · Vimshottari (365.25 days/year)`;
    }
    if (!western && tool === "panchang" && summaries?.panchang) {
      const { tithi, paksha, yoga, karana } = summaries.panchang;
      value = `Tithi: ${tithi} (${paksha}) · Yoga: ${yoga} · Karana: ${karana}`;
    }
    return "**" + names[tool] + "**\n" + (value ?? unavailable);
  });

  return "**Private astrology**\n" + sections.join("\n\n") + "\n\n" + traditions[i]
    + (knowledgeTitle ? "\n" + ["Tradition reference", "परंपरा का संदर्भ", "Parampara sandarbh"][i] + " — " + knowledgeTitle
      + (knowledgeSummary ? ": " + knowledgeSummary : "") : "");
}
