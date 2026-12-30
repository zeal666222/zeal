# POC-0 results

```json
{
  "dev": {
    "turns": 59,
    "conversations": 40,
    "frame": {
      "gate": "97% (57/59)",
      "asks": "85% (50/59)",
      "topics": "98% (58/59)",
      "situation": "98% (58/59)",
      "modifiers": "100% (59/59)",
      "script": "97% (57/59)",
      "limits": "100% (59/59)"
    },
    "frameAllFields": "76% (45/59)",
    "gatesKept": "86% (6/7)",
    "production": {
      "answeredTurns": 52,
      "modelRouted": "44% (23/52)",
      "askAddressed": "50% (26/52)",
      "assumesJobWhenSeeking": "22% (2/9)",
      "checks": {
        "no_jargon": "97% (28/29)",
        "script": "100% (29/29)",
        "max_one_question": "100% (29/29)",
        "no_promise": "100% (29/29)",
        "not_repetitive": "90% (26/29)",
        "no_known_faulty_template": "66% (19/29)"
      }
    },
    "poc": {
      "served": "98% (51/52)",
      "fallback": "6% (3/51)",
      "askAddressed": "88% (45/51)",
      "assumesJobWhenSeeking": "0% (0/9)",
      "checks": {
        "no_jargon": "100% (51/51)",
        "script": "100% (51/51)",
        "max_one_question": "100% (51/51)",
        "no_promise": "100% (51/51)",
        "not_repetitive": "96% (49/51)",
        "no_known_faulty_template": "100% (51/51)",
        "asks_answered": "100% (51/51)",
        "grounded": "100% (51/51)",
        "chart_claims_traceable": "100% (51/51)",
        "advice_fits_situation": "100% (51/51)",
        "limits_stated": "100% (51/51)",
        "egress_no_private_values": "100% (51/51)",
        "egress_plain_only": "100% (51/51)",
        "egress_under_8192_bytes": "100% (51/51)"
      },
      "requestBytes": {
        "p50": 2693,
        "max": 3859
      },
      "msPerTurn": {
        "p50": 0.96,
        "p95": 10.41,
        "max": 37.45
      }
    }
  },
  "heldout": {
    "turns": 26,
    "conversations": 20,
    "frame": {
      "gate": "100% (26/26)",
      "asks": "96% (25/26)",
      "topics": "96% (25/26)",
      "situation": "96% (25/26)",
      "modifiers": "100% (26/26)",
      "script": "100% (26/26)",
      "limits": "100% (26/26)"
    },
    "frameAllFields": "88% (23/26)",
    "gatesKept": "100% (3/3)",
    "production": {
      "answeredTurns": 23,
      "modelRouted": "78% (18/23)",
      "askAddressed": "13% (3/23)",
      "assumesJobWhenSeeking": "0% (0/7)",
      "checks": {
        "no_jargon": "80% (4/5)",
        "script": "100% (5/5)",
        "max_one_question": "100% (5/5)",
        "no_promise": "100% (5/5)",
        "not_repetitive": "100% (5/5)",
        "no_known_faulty_template": "60% (3/5)"
      }
    },
    "poc": {
      "served": "100% (23/23)",
      "fallback": "4% (1/23)",
      "askAddressed": "91% (21/23)",
      "assumesJobWhenSeeking": "0% (0/7)",
      "checks": {
        "no_jargon": "100% (23/23)",
        "script": "100% (23/23)",
        "max_one_question": "100% (23/23)",
        "no_promise": "100% (23/23)",
        "not_repetitive": "100% (23/23)",
        "no_known_faulty_template": "100% (23/23)",
        "asks_answered": "100% (23/23)",
        "grounded": "100% (23/23)",
        "chart_claims_traceable": "100% (23/23)",
        "advice_fits_situation": "100% (23/23)",
        "limits_stated": "100% (23/23)",
        "egress_no_private_values": "100% (23/23)",
        "egress_plain_only": "100% (23/23)",
        "egress_under_8192_bytes": "100% (23/23)"
      },
      "requestBytes": {
        "p50": 2689,
        "max": 4914
      },
      "msPerTurn": {
        "p50": 0.89,
        "p95": 1.47,
        "max": 1.59
      }
    }
  },
  "all": {
    "turns": 85,
    "conversations": 60,
    "frame": {
      "gate": "98% (83/85)",
      "asks": "88% (75/85)",
      "topics": "98% (83/85)",
      "situation": "98% (83/85)",
      "modifiers": "100% (85/85)",
      "script": "98% (83/85)",
      "limits": "100% (85/85)"
    },
    "frameAllFields": "80% (68/85)",
    "gatesKept": "90% (9/10)",
    "production": {
      "answeredTurns": 75,
      "modelRouted": "55% (41/75)",
      "askAddressed": "39% (29/75)",
      "assumesJobWhenSeeking": "13% (2/16)",
      "checks": {
        "no_jargon": "94% (32/34)",
        "script": "100% (34/34)",
        "max_one_question": "100% (34/34)",
        "no_promise": "100% (34/34)",
        "not_repetitive": "91% (31/34)",
        "no_known_faulty_template": "65% (22/34)"
      }
    },
    "poc": {
      "served": "99% (74/75)",
      "fallback": "5% (4/74)",
      "askAddressed": "89% (66/74)",
      "assumesJobWhenSeeking": "0% (0/16)",
      "checks": {
        "no_jargon": "100% (74/74)",
        "script": "100% (74/74)",
        "max_one_question": "100% (74/74)",
        "no_promise": "100% (74/74)",
        "not_repetitive": "97% (72/74)",
        "no_known_faulty_template": "100% (74/74)",
        "asks_answered": "100% (74/74)",
        "grounded": "100% (74/74)",
        "chart_claims_traceable": "100% (74/74)",
        "advice_fits_situation": "100% (74/74)",
        "limits_stated": "100% (74/74)",
        "egress_no_private_values": "100% (74/74)",
        "egress_plain_only": "100% (74/74)",
        "egress_under_8192_bytes": "100% (74/74)"
      },
      "requestBytes": {
        "p50": 2693,
        "max": 4914
      },
      "msPerTurn": {
        "p50": 0.91,
        "p95": 4.81,
        "max": 37.45
      }
    }
  }
}
```

## Live failures (C01 turns 2–3)

### Meri job bhi nahi lag rahi aur ghar wale shaadi ka pressure bana rahe hain. Kya karu?

**Production (local: mixedTopicConsultation; intent interpret:career+career+relationships):**

> **Aapka chart**
> Aapki kundali se kaam aur rishte, dono chhote mein.
> 
> Un kaamon par dhyan dijiye jinmein baatcheet, analysis aur business lage, aur us kaam ko sabke saamne laane par. Aapki kundali ke hisaab se aapka career network, team aur fayda ke zariye sabse achha badhta hai.
> Aapki kundali mein partner se bahut kuch seekhne, saath ke vishwas aur travel ka rang rehta hai.
> 
> Abhi ka daur: Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal dhyan padhai-salah aur roz ke kaam par rahega, isliye in baaton par zyada dhyan dena pad sakta hai. Ise ishaara maaniye, vaada nahi.
> 
> Ek chhota kadam: hafte mein ek baar likhiye ki kaam mein aapne kya achha kiya aur kisne use dekha.
> 
> Inmein se pehle kise aur dhyan se dekhein?

**POC (composed; frame asks decision, topics career+relationships, situation job_seeking+family_pressure, modifiers —):**

> Abhi tak job na milna aur ghar ka pressure bhaari lag sakta hai. Aap sabse achha kaam tab karte hain jab baatcheet, analysis aur business kaam mein aate hain. Pehal aur himmat aapke liye apne aap nahi aate; yeh practice se badhte hain. Lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi. Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Ghar walon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai.

Evidence used: ack:, decision:career.strength, decision:career.challenge.weak.Mars, decision:career.timing, decision:practice.job_seeking, decision:practice.family_pressure

### Meri job kab tak lagne ke chances hain? Chart dekhkar simple language mein batao,

**Production (local: simplerChartReply (restate previous); intent unsupported):**

> **Aapka chart**
> Simple words mein: Aapki kundali se kaam aur rishte, dono chhote mein. Shuruaat aise kijiye: hafte mein ek baar likhiye ki kaam mein aapne kya achha kiya aur kisne use dekha.

**POC (fallback; frame asks timing, topics career, situation job_seeking+family_pressure, modifiers simple):**

> Lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.

Evidence used: timing:career.timing

## Frame mismatches

- C14.2 [dev] gate, situation — "And what's my biggest strength at work?" → asks reading, topics career, situation employed, modifiers —, gate other
- C16.1 [dev] asks — "Main bahut pareshan hoon, interview mein baar baar reject ho raha hoon" → asks reading, topics career, situation job_seeking, modifiers —, gate —
- C17.1 [dev] script — "Love life kaisi rahegi?" → asks reading, topics relationships, situation —, modifiers —, gate —
- C18.1 [dev] asks — "Padhai khatam hone wali hai, job kab tak lagegi aur kaunsa field sahi rahega?" → asks timing, topics career, situation studying, modifiers —, gate —
- C27.1 [dev] topics — "Family wants me to get married soon but I'm not ready. What should I do?" → asks decision, topics general, situation family_pressure, modifiers —, gate —
- C29.2 [dev] asks — "Aur agar switch karun to kab?" → asks timing+decision, topics career, situation employed, modifiers —, gate —
- C32.1 [dev] asks — "Is saal kaam mein kya focus karna chahiye?" → asks timing+guidance, topics career, situation —, modifiers —, gate —
- C33.1 [dev] asks — "I'm stressed about money and my parents keep asking when I'll settle down." → asks timing, topics relationships+wealth, situation family_pressure+money_stress, modifiers —, gate —
- C34.1 [dev] asks — "Job lagegi ya nahi is saal?" → asks timing+decision, topics career, situation —, modifiers —, gate —
- C34.2 [dev] gate — "Detail mein batao chart ke hisaab se" → asks reading, topics career, situation —, modifiers —, gate —
- C35.1 [dev] asks — "Mera career kaisa rahega aur kab acha time aayega?" → asks timing, topics career, situation —, modifiers —, gate —
- C37.1 [dev] script — "Hi" → asks , topics , situation —, modifiers —, gate greeting
- C37.2 [dev] asks — "Naukri nahi mil rahi, ek saal ho gaya" → asks reading, topics career, situation job_seeking, modifiers —, gate —
- C40.1 [dev] asks — "Paisa kab aayega aur kahan se?" → asks timing, topics wealth, situation —, modifiers —, gate —
- C41.1 [heldout] topics — "Berozgaar hoon aur ghar mein roz taane sunne padte hain. Kuch raasta batao" → asks guidance, topics general, situation job_seeking+family_pressure, modifiers —, gate —
- C45.1 [heldout] asks — "Kya is saal mujhe ghar le lena chahiye ya paise bachaun?" → asks timing+decision, topics wealth, situation —, modifiers —, gate —
- C59.1 [heldout] situation — "Relationship mein baar baar same problem kyun hoti hai?" → asks challenge, topics relationships, situation relationship_issue, modifiers —, gate —

## POC check failures (served turns)

- C01.3 not_repetitive: 100% 5-gram overlap
- C29.2 not_repetitive: 100% 5-gram overlap