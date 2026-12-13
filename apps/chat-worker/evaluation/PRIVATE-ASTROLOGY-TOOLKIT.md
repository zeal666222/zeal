# Private astrology toolkit

The existing `AI_CHART_INTERPRETATION_MODE=local-v1` mode enables the expanded private tools. It requires the existing authenticated room, profile authorization and a valid civil birth instant. The Worker calculates from the current D1 profile, binds replies to the profile revision and reuses the local grounded renderer. A corrected birth profile invalidates the old panel and any replay of its interpretation. Conflicting chat corrections direct users to the versioned private form. Private calculation and saved-profile consent do not grant provider egress.

| Consultants | Permitted tools in local mode |
| --- | --- |
| Priya Sharma, Devika, Rohan, Swati | Lahiri whole-sign D1, D2, D3, D7, D9, D10 and D12. Natal Moon Nakshatra/Pada, Vimshottari current Mahadasha/Antardasha, birth Panchang labels and sidereal transit positions. Priya retains her existing private profile authorization path. The other consultants require affirmative profile sharing. |
| Ananya, Emma, Isabel, Kenji | Tropical whole-sign natal positions and tropical transits with affirmative profile sharing. No Vedic charts or mixed-frame calculation. |
| Fatima, Carlos, Arjun and all other consultants | No new calculation grants. Eligible astrology rooms retain separate authorized profile intake. |

Examples include “Show my D10 and D2,” “मेरी महादशा और अंतर्दशा बताइए,” “Mera nakshatra pada aur birth Panchang batao,” and “Show my Western transits on 2024-06-15.” Transit positions use 12:00 in the saved IANA birthplace zone, with the target date displayed. Supply YYYY-MM-DD for a date other than today. Birth Panchang shows the calculated birth-instant labels. It omits placeholder sunrise/sunset and makes no electional timing claim. Vimshottari uses 365.25 days per year and withholds the active pair on transition dates at calendar-day precision. Vedic transit aspect labels are excluded from this workflow.

The Parashari section in [Brihat Parashara Hora Shastra, chapter 6](https://www.horasad.com/download/ebooks/BRIHAT_PARASHARA_HORA_SHASTRA_1.pdf#page=70) was used to check the sign-counting formulas for the vargas. This checks the relative sign mapping and does not replace a matched-convention reference comparison of full charts. Shadbala remains unavailable because Kala and Drig Bala are placeholders. Ashtakavarga remains unavailable because it only applies a planet's own favorable offsets rather than a full contributor matrix. Secondary progressions now apply the day-for-year conversion and validate the target civil date. Independent reference positions and house conventions are still needed before enabling them.

Existing providers, model settings, production mode and public routes stay unchanged. No migrations are needed for this increment. Enable local mode only in an approved deployment after comparing full numeric fixtures and reviewing language and interpretation quality.
