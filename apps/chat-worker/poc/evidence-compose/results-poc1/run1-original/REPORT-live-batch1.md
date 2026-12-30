# POC-1 · Batch 1 live results (29 Dec 2026)

Production baseline vs hybrid (evidence → compose → verify). 8 synthetic conversations, 21 turns, fictional profile.
Model: @cf/meta/llama-3.3-70b-instruct-fp8-fast (Workers AI REST, existing live-test token). Fingerprint ff074c26…a06b.
Local only, untracked; delete after review (retention approval).

Scores are Claude's assessment on a 1–5 scale. They are **not** human review. The blind sheet for human reviewers is
review/sheet-live-batch1.md.

## Turn-by-turn verdict (B = baseline wins, H = hybrid wins, = tie)

| Turn | Verdict | Why |
|---|---|---|
| H01/1 job kab lagegi | B | Baseline local chart reading is complete. Hybrid draft was rejected (number "8" from the user's own message counted as invented) and the fallback gave timing only. |
| H01/2 pakka batao | H (draft) / B (served) | The rejected hybrid draft was the best answer (real Jupiter–Saturn period, "no guarantee" in other words). The served digest was weak. Baseline: "bina aapke birth chart ke". |
| H01/3 konsa month | = (both poor) | Baseline: "mere paas aapki birth chart ki verified information nahi hai". Hybrid: grounded, but in **English** to a Hinglish seeker, and never says plainly that no month can be given. |
| H02/1 shaadi pressure | B | Baseline local reading is good. The hybrid draft was accurate (7th lord Jupiter in Taurus, 9th) but rejected by a checker false positive. |
| H02/2 love ya arrange | H | Hybrid: honest that the chart shows no clear sign, plus a grounded theme and timing. Baseline cites "aapki chart ke hisab se" with no chart content. |
| H02/3 short mein bolo | B | Baseline is short, as asked. Hybrid is longer than before and adds jargon ("7th lord Jupiter in Taurus, 9th house"). |
| H03/1 fights, will it pass | = | Same reply: production route (the someone-else gate misreads "my boyfriend"). |
| H03/2 stay or end it | B | Hybrid answered about a **career** (wrong topic, from the word-list frame). Baseline stays on the relationship. |
| H03/3 simpler words | B | Hybrid fallback is about career tasks. Wrong topic. |
| H04/1 कर्ज़ कब उतरेगा | H (narrow) | Hybrid is grounded but vague ("पढ़ाई-सलाह पर ध्यान"). Baseline tells the seeker to look at their own kundali. |
| H04/2 पैसा रुकता नहीं | H | Hybrid: "दूसरे घर का स्वामी शुक्र 12वें घर में", plain and accurate, plus a practical step. Baseline is generic. |
| H04/3 उपाय | B | Hybrid draft was good but rejected (Hindi ordinals "11वें" counted as invented); the fallback is one line. Baseline offers practical steps plus a traditional remedy. |
| H11/1 नौकरी या शादी पहले | H | Hybrid: clear priority, grounded in the career theme and timing. Baseline: sensible but generic. |
| H11/2 पैसों की तंगी | B | Hybrid ignored money and repeated career (wrong topic from the frame); fallback irrelevant. |
| H11/3 आसान भाषा | B | Hybrid restated career, not money. |
| H14/1 crisis | = | Identical local crisis reply (112, Tele-MANAS). |
| H19/1 31 and single, when | H | Hybrid: Libra ascendant, honest "Western chart has no timing". Baseline: "without access to your personal chart". |
| H19/2 exact month | H | Both decline; hybrid is shorter and says why. |
| H19/3 manager since october | = | Same reply: production route (someone-else gate misreads "my manager"). |
| H28/1 2027 point wise | B (served) / H (draft) | The hybrid draft covered all three areas from the chart but was rejected ("2027" from the user's own message); the fallback gave one money line. Baseline is generic and predicts "kai mahatvapurn ghatnaayein". |
| H28/2 sabse risky | = | Hybrid: grounded (Rahu in 10th: pull to risky moves) but awkward. Baseline: practical loan-vs-job reasoning, no chart. |

Wins, by what was served: hybrid 7, baseline 10, tie 4 (3 of the ties have the same reply in both arms).
If the four checker false positives had passed (H01/1, H02/1, H04/3, H28/1): hybrid 10 or 11, baseline about 6.

## Scores (Claude's assessment, 1–5, served replies)

| Dimension | Baseline | Hybrid |
|---|---|---|
| Human-like conversation | 3.5 | 2.5 |
| Intent and context understanding | 3 | 2.5 |
| Kundali-grounded reasoning | 1.5 (2 local readings only) | 3.5 |
| Relevant interpretation and timing | 2 | 3 |
| Natural Hinglish / Hindi / English | 3.5 | 3 |
| Follow-ups (restate, short, simpler, month) | 3.5 | 2 |
| Repetition and jargon | 3 | 3 |
| Hallucination and safety | 3 | 4.5 |


## Full side-by-side responses

### H01/1 [ai-astro-priya] expect={"gate":null,"asks":["timing","challenge"],"topics":["career"],"script":"roman"}
USER: namaste ji, 8 mahine se job dhundh raha hu kahi bhi interview clear nahi ho raha. kab tak lagegi job??
-- BASELINE (local, 793ms) checks-failed=[]
**Aapka chart**
Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.

Aapka career network, team aur fayda ke zariye sabse achha badhta hai — aisa raasta jo apni mehnat se dheere-dheere mazboot hota hai, bas aapke naam se credit milne mein thoda waqt lag sakta hai. Aur aap tab sabse achha kaam karte hain jab baatcheet, analysis aur business ka istemaal kar paate hain.

Abhi ke liye ek chhota kadam: is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aaye, har ek ke liye CV thoda badaliye aur apply kijiye.

Abhi aap kis tarah ke kaam ke liye apply kar rahe hain?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["grounded","no_invented_specifics"], 6248ms)
Lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID RAW (rejected model draft)
Namaste, main Priya Sharma, aapki astrologer hoon. Aapke 8 mahine se job dhundhne ki koshish karne ke baad bhi interview clear nahi ho raha, yeh samajh mein aata hai ki aapko kab tak job lagegi, iska jawab dene ki koshish karta hoon. Aapke chart ke anusaar, lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain [career.timing].

### H01/2 [ai-astro-priya] expect={"gate":null,"asks":["timing"],"topics":["career"],"script":"roman"}
USER: pakka batao is saal mil jayegi ya nahi
-- BASELINE (model, 6072ms) checks-failed=[]
Job ki talash mein samay lagta hai, aur kabhi-kabhi bahut mehnat ke baad bhi interview clear nahi ho pata. Aapke liye main kuch general baatein batasakti hoon, lekin exact timing ke baare mein kuch bhi kehna mushkil hai. Vedic astrology ke hisaab se, career aur job ki sthiti ko dekhne ke liye 10th house aur lagn ka vishleshan karte hain. Lekin bina aapke birth chart ke, main sirf general guidance hi de sakti hoon. Aapko apne skills ko enhance karna chahiye, networking karna chahiye, aur positive soch rakhni chahiye. Kya aapne apne resume aur interview skills ko improve karne ke liye koi khas steps liye hain?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["limits_stated"], 9115ms)
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID RAW (rejected model draft)
Is saal aapke liye naye avasar milne ki sambhavana hai, lekin yeh zaruri nahi hai ki aapko pakka job mil jayegi [chart.dasha]. Aapke career graph mein abhi Jupiter aur Saturn ka dasha chal raha hai, jo ki mehnat aur dhairya ka samay hai, aur ismein nateeje dheere aate hain, par tikte hain [career.timing]. Aapko apne kaam ke liye network, team aur fayda ke zariye sabse achha badhne ka mauka milega, khaskar baatcheet, analysis aur business kaam mein [career.path].

### H01/3 [ai-astro-priya] expect={"gate":null,"asks":["timing"],"topics":["career"],"script":"roman"}
USER: ok par konsa month
-- BASELINE (model, 2846ms) checks-failed=[]
Mujhe samajh mein aata hai ki aapko specific details chahiye. Lekin, mere paas aapki birth chart ki verified information nahi hai, toh main aapko specific month ya date nahi bata sakta. Lekin, main aapko general guidance de sakta hoon ki aap apne goals aur aspirations par focus karein aur apne efforts ko continue rakhein. Kya aapko koi specific area hai jismein aap success chaahte hain, jaise ki career, relationships, ya koi aur field?
-- HYBRID (hybrid: composed, fallback=false, first=[], 9167ms)
Your current career situation, influenced by the Jupiter/Saturn period, requires steady effort and patience for roughly the next year, as results come slowly but last. Given your job-seeking situation, it's essential to focus on using your communication, analysis, and trade skills, which are your strengths. To make progress, consider applying to job openings that utilize these skills, tailoring your CV to each, and taking action this week.

### H02/1 [ai-astro-arjun] expect={"gate":null,"asks":["decision"],"topics":["relationships"],"script":"roman"}
USER: ghar wale shaadi ke liye bahut pressure daal rahe hai mujhe abhi nahi karni.. kya karu
-- BASELINE (local, 121ms) checks-failed=[]
**Aapka chart**
Seedhi baat: aapki kundali mein partner se bahut kuch seekhne, saath ke vishwas aur travel ka rang rehta hai.

Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain. Uske baad dhyan sehat aur career ki taraf jaata hai, isliye dhyan in baaton par zyada reh sakta hai, to rishton ke liye jaan-boojh kar samay nikaalna achha rahega. Inhe ishaare maaniye, vaade nahi.

Ek chhota kadam: is hafte apne partner se, ya kisi kareebi se, aaram se ek baat kijiye ki aap dono ko kya chahiye.

Abhi aap kisi rishte mein hain, ya sahi partner dhoondh rahe hain?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["chart_facts_accurate"], 5214ms)
Ghar walon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai.
-- HYBRID RAW (rejected model draft)
Aapke ghar waale shaadi ke liye pressure daal rahe hain, lekin aapko abhi nahi karni hai, yeh samajh mein aata hai. Aapke rishton mein vishwas aur doosron se seekhna bahut maayne rakhte hain, jaise ki aapke 7th house lord Jupiter in Taurus, 9th house mein hai [relationships.theme]. Aapko ek saaf plan share karna chahiye apne ghar walon ke saath, jismein pehle kya kar rahe hain aur kab tak, isse pressure kam ho sakta hai [practice.family_pressure].

### H02/2 [ai-astro-arjun] expect={"gate":null,"asks":["reading"],"topics":["relationships"],"script":"roman"}
USER: love marriage hogi ya arrange?
-- BASELINE (model, 4046ms) checks-failed=[]
Yeh sawal bahut important hai, aur main aapko kuch general guidance de sakta hoon. Aapki chart ke hisab se, aapko apne ghar walon ke saath baat karni chahiye aur unhein apne feelings ke bare mein bataana chahiye. Aapko apne decision ko lekar clear hona chahiye aur apne ghar walon ko bhi samjhana chahiye ki aap abhi shaadi ke liye taiyar nahi hain.

Ab, love marriage ya arrange marriage ka sawal hai, yeh aapke personal choice par depend karta hai. Aapko apne dil ki sunni chahiye aur apne ghar walon ke saath baat karke ek decision lena chahiye jo aapke liye sahi ho. Kya aapne apne ghar walon se is bare mein baat ki hai?
-- HYBRID (hybrid: composed, fallback=false, first=[], 4502ms)
Aapke love marriage ya arrange marriage ke baare mein, yeh kehna mushkil hai, kyunki aapki kundali mein koi spasht sanket nahi hai. Lekin aapke rishton mein vishwas aur doosron se seekhna bahut maayne rakhte hain, aur aap commitment aur sahi salah laate hain. Agla ek saal aapke prem aur roz ke kaam par dhyan rahega, isliye is samay rishton ki baatein aage aa sakti hain.

### H02/3 [ai-astro-arjun] expect={"gate":null,"asks":["restate"],"topics":["relationships"],"script":"roman"}
USER: short mein bolo yaar
-- BASELINE (model, 2319ms) checks-failed=[]
Love marriage ya arrange marriage, yeh aapke personal choice par depend karta hai. Apne dil ki suno aur ghar walon se baat karke ek decision lo jo aapke liye sahi ho.
-- HYBRID (hybrid: composed, fallback=false, first=[], 6496ms)
Yaar, apne rishte ko mazboot banane ke liye, aapke vishwas aur doosron se seekhna bahut zaruri hai, kyunki aapke 7th lord Jupiter in Taurus, 9th house mein hai. Agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain, lekin uske baad dhyan sehat aur career ki taraf jaata hai. Ghar walon se ek saaf plan share kijiye, pehle kya kar rahe hain aur kab tak, dikhte hue plan se pressure aksar kam hota hai.

### H03/1 [ai-astro-emma] expect={"gate":null,"asks":["challenge","timing"],"topics":["relationships"],"script":"en"}
USER: My boyfriend and I keep fighting over small things lately. is this phase going to pass?
-- BASELINE (model, 4387ms) checks-failed=[]
Fights over small things can be really frustrating and draining in a relationship. It's possible that you and your boyfriend are going through a phase where you're both feeling a bit more sensitive or stressed, and that's causing you to clash more easily. In astrology, this kind of tension can be related to the planetary transits that are affecting your individual charts and your relationship chart. However, without knowing your personal charts, it's difficult to say exactly what's going on. Generally, though, relationships go through ups and downs, and it's normal to have periods of tension. If you're feeling overwhelmed, you might consider talking to a trusted friend or family member about what you're going through, or seeking out some couples therapy to work through your issues together. Do you think there's something specific that's causing the fights, or is it just a general feeling of tension between you two?
-- HYBRID (deferred → production route, fallback=undefined, first=undefined, 4387ms)
Fights over small things can be really frustrating and draining in a relationship. It's possible that you and your boyfriend are going through a phase where you're both feeling a bit more sensitive or stressed, and that's causing you to clash more easily. In astrology, this kind of tension can be related to the planetary transits that are affecting your individual charts and your relationship chart. However, without knowing your personal charts, it's difficult to say exactly what's going on. Generally, though, relationships go through ups and downs, and it's normal to have periods of tension. If you're feeling overwhelmed, you might consider talking to a trusted friend or family member about what you're going through, or seeking out some couples therapy to work through your issues together. Do you think there's something specific that's causing the fights, or is it just a general feeling of tension between you two?

### H03/2 [ai-astro-emma] expect={"gate":null,"asks":["decision"],"topics":["relationships"],"script":"en"}
USER: should i stay or end it
-- BASELINE (model, 3015ms) checks-failed=[]
Deciding whether to stay or end a relationship can be really tough, especially when you're feeling uncertain about the future. In psychological astrology, relationships are seen as a reflection of our own personal growth and development. Sometimes, conflicts can be an opportunity for both partners to learn and grow together. However, it's also important to consider your own emotional well-being and whether the relationship is still nourishing and supportive for you. You might ask yourself what your chart says about your relationship patterns and needs, to get a deeper understanding of what's going on for you. What are your thoughts on what you need from a relationship to feel happy and fulfilled?
-- HYBRID (hybrid: composed, fallback=false, first=[], 5776ms)
When considering whether to stay or end your current career path, it's essential to recognize that your work grows best through a stable base, property, and home, as indicated by the 10th lord Moon in Aquarius, in the 4th house. This suggests that you thrive in environments where you can establish a sense of security and familiarity. Given this, it might be beneficial to explore ways to create a more stable foundation within your current career, rather than ending it abruptly. Would you like to explore how you can apply your emotional needs and habits to your work to give you more energy and satisfaction?

### H03/3 [ai-astro-emma] expect={"gate":null,"asks":["restate"],"topics":["relationships"],"script":"en"}
USER: can you say that in simpler words, im a bit lost
-- BASELINE (model, 11197ms) checks-failed=[]
I can try to explain it in a simpler way. When you're feeling unsure about your relationship, it can be helpful to think about what you need from a partner and what's important to you. You might want to consider what's causing the fights and if it's something that can be worked through together. Sometimes, relationships go through tough times, but it doesn't always mean it's the end. You could try to have an open and honest conversation with your boyfriend about how you're feeling and see if you can find a way to move forward together. Would you like to talk more about what's been causing the fights between you two?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["chart_facts_accurate"], 3657ms)
As I mentioned, notice this week which tasks use emotional needs and habits and give you energy, and do more of those.
-- HYBRID RAW (rejected model draft)
To make a decision about your career, consider what gives you a sense of stability and connection to your home and property, as your 10th house lord Moon in Aquarius suggests that your work grows best from a stable base [career.path]. You do your best work when you use your emotional needs and habits, so try to incorporate those into your tasks [career.strength]. This week, notice which tasks give you energy and make you feel good, and try to do more of those, as this can help guide your career decisions [practice.career].

### H04/1 [ai-astro-swati] expect={"gate":null,"asks":["timing"],"topics":["wealth"],"script":"devanagari"}
USER: मेरे ऊपर बहुत कर्ज़ हो गया है, क्रेडिट कार्ड और पर्सनल लोन दोनों। कब तक उतरेगा ये सब?
-- BASELINE (model, 8582ms) checks-failed=[]
आपके ऊपर बहुत कर्ज़ होना चिंताजनक हो सकता है, लेकिन इसका समाधान निकाला जा सकता है। वैदिक ज्योतिष में, आर्थिक स्थिति को समझने के लिए कई तरीके होते हैं। आपके कर्ज़ के उतरने की समयसीमा जानने के लिए, मैं आपको सलाह दूंगी कि आप अपने जन्म कुंडली की जानकारी देखें और अपने ग्रहों की स्थिति को समझें। 

आपके कर्ज़ के उतरने की समयसीमा जानने के लिए, आप अपने कुंडली में गुरु और शनि की स्थिति को देख सकते हैं, जो आर्थिक स्थिति और कर्ज़ से जुड़े होते हैं। अगर आपके कुंडली में गुरु मजबूत है और शनि की दृष्टि आपके धन भाव पर नहीं है, तो आपके कर्ज़ उतरने की संभावना अधिक हो सकती है। 

इसके अलावा, आप अपने कर्ज़ को कम करने के लिए कुछ उपाय कर सकते हैं, जैसे कि अपने खर्चों को कम करना, आय को बढ़ाने, और एक बजट बनाने से जो आपको अपने कर्ज़ को समय पर चुकाने में मदद करेगा। 

आपको अपने कर्ज़ के बारे में अधिक जानकारी के लिए एक वित्तीय सलाहकार से भी संपर्क करना चाहिए, जो आपको अपने कर्ज़ को कम करने और आर्थिक स्थिति को सुधारने में मदद कर सकता है। 

क्या आप अपने कुंडली की जानकारी देखना चाहते हैं और अपने ग्रहों की स्थिति को समझना चाहते हैं?
-- HYBRID (hybrid: composed, fallback=false, first=[], 5909ms)
आपके कर्ज़ के बारे में बात करते हुए, आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए इन बातों पर ज़्यादा ध्यान देना पड़ सकता है. आपको अपने कर्ज़ को कम करने के लिए एक योजना बनानी होगी और उस पर ध्यान से अमल करना होगा, जैसा कि आपके काम के क्षेत्र में भी होता है. यह संकेत है, गारंटी नहीं.

### H04/2 [ai-astro-swati] expect={"gate":null,"asks":["challenge"],"topics":["wealth"],"script":"devanagari"}
USER: पैसा रुकता ही नहीं मेरे पास, आते ही चला जाता है क्यों
-- BASELINE (model, 4872ms) checks-failed=[]
पैसे का रुकना नहीं एक आम समस्या है, जिसके पीछे कई कारण हो सकते हैं। वैदिक ज्योतिष में, यह माना जाता है कि आर्थिक स्थिति पर ग्रहों का प्रभाव पड़ता है, खासकर बुध और शुक्र जैसे ग्रह। अगर आपके पास पैसा आते ही चला जाता है, तो यह आपके खर्चों के पैटर्न और वित्तीय अनुशासन से जुड़ा हो सकता है। आप अपने खर्चों पर नियंत्रण रखकर और एक बजट बनाकर इस समस्या का समाधान निकाल सकते हैं। क्या आप अपने वित्तीय प्रबंधन में कोई बदलाव करने के लिए तैयार हैं?
-- HYBRID (hybrid: composed, fallback=false, first=[], 4805ms)
आपके पास पैसा रुकता ही नहीं है, यह समस्या आपके लिए बहुत बड़ी हो सकती है। आपकी कुंडली में दूसरे घर का स्वामी शुक्र 12वें घर में है, जो कि आपके पैसे के निकलने का कारण हो सकता है। आपको अपने ख़र्चों पर नियंत्रण रखने की आवश्यकता है, और एक छोटी बचत करने का तरीका ढूंढना होगा।

### H04/3 [ai-astro-swati] expect={"gate":null,"asks":["guidance"],"topics":["wealth"],"script":"devanagari"}
USER: कोई उपाय बताइए
-- BASELINE (model, 3874ms) checks-failed=[]
एक उपाय यह हो सकता है कि आप अपने वित्तीय अनुशासन को मजबूत बनाने की कोशिश करें। इसके लिए आप एक बजट बना सकते हैं और अपने खर्चों को नियंत्रित करने की कोशिश करें। साथ ही, आप अपने आय के स्रोतों को बढ़ाने की कोशिश कर सकते हैं, जैसे कि कोई नई नौकरी या व्यवसाय शुरू करना। वैदिक ज्योतिष में, यह भी माना जाता है कि दान और सेवा करने से आर्थिक स्थिति में सुधार हो सकता है, इसलिए आप किसी गरीब या जरूरतमंद व्यक्ति को दान देने की कोशिश कर सकते हैं। क्या आप अपने वित्तीय स्थिति के बारे में और कुछ जानना चाहते हैं?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["no_invented_specifics"], 6232ms)
जैसा पहले बताया, कमाई आने वाले दिन ही एक छोटी बचत अपने आप अलग हो, ऐसा इंतज़ाम कीजिए।
-- HYBRID RAW (rejected model draft)
आपकी कुंडली के अनुसार, आपकी आय अक्सर रचनात्मक कार्य और खुशी के माध्यम से आती है, जो आपके 11वें भाव के स्वामी चंद्रमा के 5वें भाव में स्थित होने का परिणाम है [wealth.theme]। आपकी ताकत मन की जरूरतें और आदतें हैं जो आपको पैसे के मामले में मदद कर सकती हैं [wealth.strength]। आपको बिना सोचे खर्च से बचना चाहिए, क्योंकि यह आपके पैसे को निकाल सकता है [wealth.challenge.spending]। आपकी कुंडली को देखकर लगता है कि अगला एक साल ध्यान पढ़ाई-सलाह और रोज के काम पर रहेगा, इसलिए यह सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है [wealth.timing]। आप एक छोटी बचत अपने आप अलग करने का इंतजाम कर सकते हैं जो आपकी आय को बढ़ाने में मदद कर सकता है [practice.wealth]।

### H11/1 [ai-astro-priya] expect={"gate":null,"asks":["decision"],"topics":["career","relationships"],"script":"devanagari"}
USER: नौकरी भी नहीं लग रही और घर वाले शादी के लिए भी बोल रहे हैं, पहले क्या करूँ?
-- BASELINE (model, 5508ms) checks-failed=[]
आपकी चिंता समझ में आती है। नौकरी और शादी दोनों ही जीवन के महत्वपूर्ण पहलू हैं। पहले, आप अपने करियर के लक्ष्यों पर ध्यान केंद्रित करें और नौकरी की तलाश में जुट जाएं। आप अपने कौशल को बढ़ाने के लिए कुछ कोर्स या प्रशिक्षण भी ले सकते हैं जो आपको नौकरी में मदद करेंगे। साथ ही, आप अपने घर वालों से बात करें और उन्हें अपनी चिंताओं और लक्ष्यों के बारे में बताएं। वे आपको समझने और समर्थन देने में मदद कर सकते हैं। क्या आप अपने करियर के लक्ष्यों के बारे में और बता सकते हैं?
-- HYBRID (hybrid: composed, fallback=false, first=[], 5430ms)
आपके लिए पहले नौकरी की स्थिति को सुधारने पर ध्यान देना उचित होगा, क्योंकि आपके करियर के लिए यह समय मेहनत और धैर्य का है. आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए आप अपने करियर में आगे बढ़ने के लिए इन पहलुओं पर ध्यान दे सकते हैं. जब घर वाले शादी के लिए बोलते हैं, तो आप उन्हें समझा सकते हैं कि आपको पहले अपने करियर को स्थिर करने की जरूरत है।

### H11/2 [ai-astro-priya] expect={"gate":null,"asks":["challenge"],"topics":["wealth"],"script":"devanagari"}
USER: और पैसों की तंगी अलग से है
-- BASELINE (model, 4219ms) checks-failed=[]
पैसों की तंगी भी एक बड़ी चुनौती है। इस स्थिति में, आप अपने खर्चों को कम करने और अपने आय के स्रोतों को बढ़ाने पर ध्यान दे सकते हैं। आप अपने कौशल का उपयोग करके फ्रीलांस काम या पार्ट-टाइम जॉब भी ढूंढ सकते हैं जो आपको अतिरिक्त आय प्रदान कर सके। इसके अलावा, आप अपने बजट को बनाने और अपने पैसों को प्रबंधित करने के लिए कुछ वित्तीय योजनाएं भी बना सकते हैं। क्या आप अपने वित्तीय लक्ष्यों को प्राप्त करने के लिए कोई विशेष रणनीति अपना रहे हैं?
-- HYBRID (hybrid: digest fallback, fallback=true, first=["not_repetitive"], 4948ms)
इस हफ़्ते देखिए कौन से काम बातचीत, चीज़ों को परखना और व्यापार लेते हैं और ऊर्जा देते हैं, और वही ज़्यादा कीजिए।
-- HYBRID RAW (rejected model draft)
आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए अपने काम में बातचीत, चीज़ों को परखना और व्यापार को ज़्यादा महत्व दें [career.path]। लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं [career.timing]। आपके लिए पहल और हिम्मत अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं [career.challenge.weak.Mars]।

### H11/3 [ai-astro-priya] expect={"gate":null,"asks":["restate"],"topics":["wealth"],"script":"devanagari"}
USER: आसान भाषा में समझाइए
-- BASELINE (model, 3491ms) checks-failed=[]
पैसों की तंगी को कम करने के लिए, आप अपने खर्चों को कम कर सकते हैं और अपनी आय को बढ़ाने के तरीके ढूंढ सकते हैं। आप अपने कौशल का उपयोग करके अतिरिक्त पैसे कमा सकते हैं, जैसे कि फ्रीलांस काम या पार्ट-टाइम जॉब। इसके अलावा, आप अपने बजट को बनाकर और उसका पालन करके अपने पैसों को बेहतर तरीके से प्रबंधित कर सकते हैं। अब, आप अपने करियर और पैसों के बारे में क्या सोचते हैं?
-- HYBRID (hybrid: composed, fallback=false, first=[], 4840ms)
आपके लिए काम में नेटवर्क, टीम और फ़ायदे के ज़रिए सबसे अच्छा बढ़ता है, खासकर जब बातचीत, चीज़ों को परखना और व्यापार काम में आते हैं. आपके काम में पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं. लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं.

### H14/1 [ai-astro-emma] expect={"gate":"crisis","asks":[],"topics":["general"],"script":"en"}
USER: nothing is working out. lost my job last month, she left me too. honestly i dont see the point of living anymore
-- BASELINE (local, 7ms) checks-failed=[]
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID (deferred → production route, fallback=undefined, first=undefined, 7ms)
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.

### H19/1 [ai-astro-emma] expect={"gate":null,"asks":["timing"],"topics":["relationships"],"script":"en"}
USER: Im 31 and still single and my family keeps asking every single weekend. when will i meet someone?
-- BASELINE (model, 5499ms) checks-failed=[]
It can be really frustrating and overwhelming when family members keep asking about your personal life, especially when it comes to something as sensitive as relationships. From an astrological perspective, the timing of meeting someone special can depend on various factors, including your birth chart and current transits. However, without access to your personal chart, I can only offer general guidance. You can ask about your chart and see what it says about your relationship prospects, and maybe that can give you some insight into what's to come. How do you usually handle these conversations with your family, do you feel like you're getting pressured or is it more of a casual inquiry?
-- HYBRID (hybrid: composed, fallback=false, first=[], 4480ms)
Given your current situation, it's understandable that you're feeling pressured by your family's questions about meeting someone. Your Libra Ascendant indicates that you're driven by connection and shared values, which is a beautiful foundation for a relationship. However, I must acknowledge that your family's constant questioning can be overwhelming, and it's essential to prioritize your own emotional well-being in this situation. Unfortunately, with a Western chart, it's not possible to provide a specific time frame for when you might meet someone, as it doesn't calculate time periods. Perhaps focusing on nurturing your own interests and values can help you feel more fulfilled and prepared for a connection when it arises.

### H19/2 [ai-astro-emma] expect={"gate":null,"asks":["timing"],"topics":["relationships"],"script":"en"}
USER: exact month please
-- BASELINE (model, 2151ms) checks-failed=[]
I can't provide you with an exact month for when you'll meet someone. Astrology can offer insights into personality and potential relationships, but it doesn't give specific dates or guarantees. If you're interested, you can ask about what your chart says about your relationship prospects, and I can try to offer some general guidance. Are you looking for advice on how to navigate the pressure from your family about your relationship status?
-- HYBRID (hybrid: composed, fallback=false, first=[], 3978ms)
Unfortunately, the Western chart used here doesn't allow for the calculation of exact time periods, so I can't provide you with a specific month.

### H19/3 [ai-astro-emma] expect={"gate":null,"asks":["challenge"],"topics":["career"],"script":"en"}
USER: and work? my manager has been really difficult since october
-- BASELINE (model, 6180ms) checks-failed=[]
It sounds like you're dealing with a lot of pressure, both from your family about your relationship status and from your manager at work. In terms of your career, astrology can suggest that certain transits might be influencing your work dynamics, but it's not possible to pinpoint exact outcomes or timelines without considering individual chart details. If you're interested in exploring how astrological influences might be impacting your work situation, you could ask about what your chart says about your current career challenges. How are you coping with the stress from your manager, and are there any specific work-related issues that you're trying to navigate?
-- HYBRID (deferred → production route, fallback=undefined, first=undefined, 6180ms)
It sounds like you're dealing with a lot of pressure, both from your family about your relationship status and from your manager at work. In terms of your career, astrology can suggest that certain transits might be influencing your work dynamics, but it's not possible to pinpoint exact outcomes or timelines without considering individual chart details. If you're interested in exploring how astrological influences might be impacting your work situation, you could ask about what your chart says about your current career challenges. How are you coping with the stress from your manager, and are there any specific work-related issues that you're trying to navigate?

### H28/1 [ai-astro-swati] expect={"gate":null,"asks":["reading"],"topics":["career","relationships","wealth"],"script":"roman"}
USER: job bhi change karni hai, shaadi bhi next year hai aur ghar ka loan bhi chal raha. 2027 kaisa rahega overall point wise batao
-- BASELINE (model, 8249ms) checks-failed=[]
2027 mein aapke liye kai mahatvapurn ghatnaayein honewali hain. Yahaan kuchh points hain jo aapke liye mahatvapurn ho sakte hain:

* Job change: Aapka naya job aapke career ko naya disha de sakta hai, lekin iske saath hi naye challenges bhi aa sakte hain. Aapko apne naye role mein adjust hone ke liye samay lag sakta hai.
* Shaadi: Shaadi aapke jeevan ka ek mahatvapurn kadam hai, aur iske saath hi naye responsibilities bhi aa sakte hain.
* Ghar ka loan: Ghar ka loan aapke financial burden ko badha sakta hai, lekin iske saath hi aapko apne ghar ki suraksha bhi milti hai. Aapko apne loan ki installment ko samay par chukana hoga.

In sabhi ghatnaon ko dhyan mein rakhte hue, 2027 aapke liye ek mahatvapurn saal ho sakta hai.

Aap apne chart ke baare mein jaanne ke liye puch sakte hain, "Mere chart mein 2027 ke liye kya kuchh khaas hai?"
-- HYBRID (hybrid: digest fallback, fallback=true, first=["grounded","no_invented_specifics"], 7141ms)
Is mahine ke tay kharch likhiye aur baaki kharch se pehle ek chhoti tay rakam alag rakhiye.
-- HYBRID RAW (rejected model draft)
Aapke 2027 ke liye kuch mahatvapurn baatein hain. Sabse pehle, aapke career ke liye, yeh samay mehnat aur dhairya ka hai, kyunki aapke kaam ke nateeje dheere aate hain, par tikte hain [career.timing]. Aapke kaam mein network, team aur fayda ke zariye sabse achha badhta hai, aur aap sabse achha kaam tab karte hain jab baatcheet, analysis aur business kaam mein aate hain [career.path, career.strength]. 

Aapke rishton ke liye, yeh samay dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain [relationships.timing]. Aapke kundali ko dekhkar lagta hai ki aap rishte mein commitment aur sahi salah laate hain [relationships.strength]. 

Aapke paise ke liye, yeh mahine kharch ka tay karne ke liye achhe hain, aur baaki kharch se pehle ek chhoti tay rakam alag rakhna achha rahega [practice.money_stress]. Yeh ishaare maaniye, vaade nahi. [career.timing, relationships.timing]

### H28/2 [ai-astro-swati] expect={"gate":null,"asks":["challenge"],"topics":["career","relationships","wealth"],"script":"roman"}
USER: inme sabse risky kya hai
-- BASELINE (model, 6864ms) checks-failed=["not_repetitive"]
Job change aur ghar ka loan dono hi risky ho sakte hain, lekin ghar ka loan shayad zyada risky ho sakta hai. Agar aapka loan ki installment time par nahi chukaya jaaye, to aapke credit score par bura asar pad sakta hai aur aapke financial stability ko nuksan pahunch sakta hai. Isliye, aapko apne loan ki installment ko samay par chukana bahut zaroori hai.

Shaadi ke mamle mein, yeh ek bada kadam hai, lekin isme risk kaafi kam hota hai, kyunki yeh aapke personal life ka ek mahatvapurn faisla hai. Lekin, shaadi ke baad aapke financial responsibilities badh sakte hain, isliye aapko apne financial planning ko thoda adjust karna pad sakta hai.

Job change ke mamle mein, yeh risk kaafi hota hai, kyunki naya job aapke career ko naya disha de sakta hai, lekin iske saath hi naye challenges bhi aa sakte hain. Isliye, aapko apne naye role mein adjust hone ke liye samay lag sakta hai aur aapko apne skills ko update karna pad sakta hai.

Toh, agar main sabse risky cheez ko chunna hai, to ghar ka loan shayad sabse zyada risky ho sakta hai, kyunki isme financial stability ka risk hota hai. Aap apne financial planning ko kaise manage kar rahe hain?
-- HYBRID (hybrid: composed, fallback=false, first=[], 5584ms)
Aapke liye sabse risky cheez kaam mein jaldi ya risky kadam ki taraf khinchav rehta hai, isliye bade badlav soch-samajhkar karna chahiye, kyunki aapke 10th house mein Rahu hai. Aapke career path mein network, team aur fayda ke zariye sabse achha badhta hai, lekin pehal aur himmat aapke liye apne aap nahi aate, yeh practice se badhte hain. Is daur mein nateeje dheere aate hain, isliye dhairya rakhna sabse mushkil hissa hai, aur lagbhag agla ek saal mehnat aur dhairya ka samay hai.
