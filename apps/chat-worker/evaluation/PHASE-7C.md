# Phase 7C consultant tools

| Consultant IDs | Local or grounded capability | Example |
| --- | --- | --- |
| ai-tarot-chloe | Rider–Waite–Smith, including the ten-position Celtic Cross | Draw a Celtic Cross. What about the second card? |
| ai-tarot-kavita, ai-tarot-maria | Rider–Waite–Smith decision reflection | Draw a decision spread. |
| ai-tarot-luna, ai-tarot-maya | Rider–Waite–Smith change reflection | Draw a change spread. |
| ai-tarot-zara | Rider–Waite–Smith relationship reflection | Draw a relationship spread. |
| ai-tarot-pooja, ai-tarot-rhea, ai-tarot-sophia | Rider–Waite–Smith single-card and requested spreads. Other decks are discussion only. | Draw one card. |
| ai-numero-amara, ai-numero-isabella, ai-numero-kwame, ai-numero-priyanka | Pythagorean Life Path, Birth Day, Expression, Soul Urge and Personal Year | Calculate my Life Path. Then: Use my saved profile for this numerology reading. |
| ai-numero-lakshmi, ai-numero-sanjay | Same Pythagorean tools, plus the existing Chaldean Birth Day and Expression conventions | Calculate my Chaldean Expression. Use my saved profile. |
| ai-palm-tara, ai-palm-vidya, ai-palm-vikram | Text-described line and shape with symbolic reflection | Line: heart. Then: Shape: curved. |
| ai-vastu-karan, ai-vastu-nisha, ai-vastu-pratap | User-measured facing and room type, with access, reversible layout or heritage framing respectively | Room: entrance. Then: Facing: east. |
| ai-psych-neha, ai-psych-kavya | Nonclinical thought checking, grounding and optional breathing | Guide a CBT exercise. |
| ai-psych-alexander | Nonclinical ACT-style unhooking by default, with grounding and optional breathing | Guide an ACT reflection. |
| ai-healer-aisha, ai-healer-arvind, ai-healer-deepak, ai-healer-priya, ai-healer-suki, ai-reiki-elena, ai-reiki-meera, ai-reiki-yuki | Optional grounding, breathing at a normal pace, and brief mindfulness. No treatment or efficacy claims. | Guide a grounding exercise. Then: Next step. |
| All 12 astrology consultants | [Phase 7B permissions](PRIVATE-ASTROLOGY-TOOLKIT.md). No new release grants. | Show my D10 and birth Panchang, in Priya's room. |

Tarot uses the app's existing deck with card-specific editorial text reused across web and Worker. The ten positions adapt [Waite's Celtic method](https://benebellwen.com/wp-content/uploads/2013/02/a-e-waite-pictorial-key-to-the-tarot-1911-source-credit-sacredtexts.pdf#page=119) for reflection. Older five-card draws remain readable as historical draws. Follow-ups look back up to 120 messages within the existing memory age and reset boundaries. This does not transfer cards across rooms.

Numerology requires an explicit instruction to use the saved profile for that reply. A private sharing opt-out still blocks use. Consent does not carry over to new requests or other rooms. The result uses the specified calculator convention, requests a Y rule when required, uses the requested or current UTC year for Personal Year, and omits raw input and components from provider context. The Worker binds the persisted result to the profile revision. Lo Shu and unapproved Chaldean variants remain disabled.

Structured palmistry, Vastu, and wellness replies stay local. Only controlled field values can flow into a same-room follow-up. Existing crisis screening takes precedence. AI input does not upload or inspect attachments. Human upload logic remains separate.

## Astrology review

The [reference fixture](../../../packages/astrology/tests/matched-reference.test.ts) compares selected published geocentric positions at 00:00 UT on 1–2 January 2024. Sources are the [tropical](https://www.astro.com/swisseph/ae/2000/ae_2024.pdf#page=2) and [Lahiri sidereal](https://www.astro.com/swisseph/slae50/slae__50_2000.pdf#page=146) Swiss Ephemeris tables. The fixture also hand-counts D2/D3/D4/D7/D9/D10/D12 signs for the reference planets, derives Panchang limbs from the source longitudes and checks the clipped birth Antardasha. The D4 fixture uses the consecutive kendras from the occupied natal sign. It does not reconcile results from different D4 schemes.

The progression path uses the validated local target date, day-for-year conversion and date-specific apparent obliquity for the progressed MC and ascendant. Full progression and house comparisons still need a matched external fixture. The ephemeris checks do not validate every planet, division cusp, location, transition time or Vedic transit aspect convention. D4, progressions, Shadbala, Ashtakavarga and unvalidated Vedic aspects remain unavailable for release. No standalone independent audit report was present in the checked repository. The fixtures address the reported issues and use published references for the comparisons above.
