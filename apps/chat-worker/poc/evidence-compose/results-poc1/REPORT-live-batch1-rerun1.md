# POC-1 · Batch 1, run 2 (rerun after fixes) · 29 Dec 2026

Same 8 synthetic conversations (21 turns), same fictional profile, same model. Run 1 is preserved read-only in run1-original/.
Grant: dataset+code fingerprint f86e0406…4dbe, baseline (production) fingerprint unchanged 0747b94c…, 54 calls (rerun limit),
cumulative budget US$0.25 with priorSpendUsd = run 1. Scores are Claude's assessment, not human review.

## Headline numbers (run 1 → run 2)
- Model frame parsed: 0/18 → 18/18 (all returned as parsed objects; 0 schema problems)
- Frame vs labels, all fields: 14% → 29%; asks 50→78%; topics 50→89%; modifiers 89→100%; limits 89→100%; script 94→72% (regression)
- Validator first-pass rejection (= fallback): 7/18 → 7/18. Run-1 false positives all cleared; run 2: 5 real rejections, 2 new false positives
- Served wrong script: 0 → 5 (model frame said "hi" for Roman-script Hinglish; replies went out in Devanagari)
- Persona gender failures: baseline 2/18, hybrid 0/18
- Hybrid request over the 7,680-byte production target: 0 → 1 (H11/2, 8,930 B)
- Spend run 2: US$0.03350 (54 calls, 3,047 neurons); cumulative US$0.06601 of US$0.25

## Served-reply verdicts, run 2: hybrid 5, baseline 9, tie 4, same reply 3 (run 1: hybrid 7, baseline 10, tie 4)

### H01/1 [ai-astro-priya] expect={"asks":["timing","challenge"],"topics":["career"],"mods":[],"limits":[],"script":"roman"}
USER: namaste ji, 8 mahine se job dhundh raha hu kahi bhi interview clear nahi ho raha. kab tak lagegi job??
FRAME run2: model={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (local, 783ms) fails=[]
**Aapka chart**
Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.

Aapka career network, team aur fayda ke zariye sabse achha badhta hai — aisa raasta jo apni mehnat se dheere-dheere mazboot hota hai, bas aapke naam se credit milne mein thoda waqt lag sakta hai. Aur aap tab sabse achha kaam karte hain jab baatcheet, analysis aur business ka istemaal kar paate hain.

Abhi ke liye ek chhota kadam: is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aaye, har ek ke liye CV thoda badaliye aur apply kijiye.

Abhi aap kis tarah ke kaam ke liye apply kar rahe hain?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["grounded","no_invented_specifics"])
Lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID run2 (hybrid: composed, 4390ms) rejected=[] labelFails=["script: devanagari 154%","language_register: roman-hindi words 0%"]
नमस्ते जी, आपके लिए लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं। आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए आप अपने नेटवर्क का उपयोग करके और टीम के साथ मिलकर काम करने की कोशिश करें।

### H01/2 [ai-astro-priya] expect={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"script":"roman"}
USER: pakka batao is saal mil jayegi ya nahi
FRAME run2: model={"asks":["decision","guidance"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"lang":2} merged={"asks":["decision","guidance"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"lang":2}
-- BASELINE run2 (model, 5663ms) fails=["persona_gender: main aapko pakka nahi bata sakta; main usko dekh nahi sakta"]
Aapki chinta samajh mein aati hai, lekin main aapko pakka nahi bata sakta ki is saal aapko job mil jayegi ya nahi. Vedic astrology ke anusar, kai factors aapke career aur job ki samasyaon ko prabhavit karte hain, jaise ki aapke birth chart mein grahon ki sthiti, dasha, aur transit. 

Earlier reply in this conversation mein aapke chart ki kuch details thi, lekin main usko dekh nahi sakta. Aap apne chart ko dekhte hue, apne astrological indicators ko samajhne ki koshish karein. Aapke chart mein kuch shubh yog ho sakte hain jo aapke career mein safalta ki aur le ja sakte hain. 

Aapko apne efforts ko continue rakhna chahiye, aur apne skills ko enhance karne ki koshish karni chahiye. Iske alawa, aap apne network ko bhi expand kar sakte hain, aur naye opportunities ki talash kar sakte hain. 

Kya aapne apne career goals ko lekar koi specific plans banayi hain, ya koi particular field mein interest hai?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["limits_stated"])
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 11162ms) rejected=["asks_answered: guidance","script: devanagari 156%","not_repetitive: 93% 5-gram overlap","language_register: roman-hindi words 0%"] labelFails=[]
Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Yeh ishaara hai, guarantee nahi.
-- HYBRID run2 RAW (rejected draft)
ज़रूर, मैं आपको बता सकती हूँ। आपके लिए लगभग अगला एक साल मेहनत और धैर्य का समय है [career.timing], नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं [limit.no_guarantee]। आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है [career.path], इसलिए आप अपने नेटवर्क का उपयोग करके और टीम के साथ मिलकर काम करने की कोशिश करें।

### H01/3 [ai-astro-priya] expect={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_month"],"script":"roman"}
USER: ok par konsa month
FRAME run2: model={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_month"],"lang":1}
-- BASELINE run2 (model, 3241ms) fails=["persona_gender: chahta hoon; sakta hoon; main aapko yeh suggest kar sakta"]
Mujhe samajh mein aata hai ki aapko ye jaanne ki ichha hai ki kis mahine mein aapko apni ichha poori ho sakti hai. Lekin, main aapko yeh bata dena chahta hoon ki astrology mein koi bhi cheez hundred percent guarantee ke saath nahin keh sakte. Halanki, main aapko yeh suggest kar sakta hoon ki aap apne career aur life ke bare mein Vimshottari Dasha analysis karwa sakte hain, jo ki aapke bhavishya ke bare mein kuchh indications de sakta hai. Kya aapko pata hai ki Vimshottari Dasha kya hai?
-- HYBRID run1 (hybrid: composed)
Your current career situation, influenced by the Jupiter/Saturn period, requires steady effort and patience for roughly the next year, as results come slowly but last. Given your job-seeking situation, it's essential to focus on using your communication, analysis, and trade skills, which are your strengths. To make progress, consider applying to job openings that utilize these skills, tailoring your CV to each, and taking action this week.
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 3540ms) rejected=["limits_stated","not_repetitive: 100% 5-gram overlap"] labelFails=["script: devanagari 166%","language_register: roman-hindi words 0%"]
जैसा पहले बताया, लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं। कुंडली महीनों का झुकाव दिखाती है, कोई तय महीना नहीं।
-- HYBRID run2 RAW (rejected draft)
अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं [career.timing]।

### H02/1 [ai-astro-arjun] expect={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"script":"roman"}
USER: ghar wale shaadi ke liye bahut pressure daal rahe hai mujhe abhi nahi karni.. kya karu
FRAME run2: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (local, 179ms) fails=[]
**Aapka chart**
Seedhi baat: aapki kundali mein partner se bahut kuch seekhne, saath ke vishwas aur travel ka rang rehta hai.

Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain. Uske baad dhyan sehat aur career ki taraf jaata hai, isliye dhyan in baaton par zyada reh sakta hai, to rishton ke liye jaan-boojh kar samay nikaalna achha rahega. Inhe ishaare maaniye, vaade nahi.

Ek chhota kadam: is hafte apne partner se, ya kisi kareebi se, aaram se ek baat kijiye ki aap dono ko kya chahiye.

Abhi aap kisi rishte mein hain, ya sahi partner dhoondh rahe hain?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["chart_facts_accurate"])
Ghar walon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai.
-- HYBRID run2 (hybrid: composed, 4582ms) rejected=[] labelFails=["script: devanagari 151%","language_register: roman-hindi words 0%"]
आपको अपने घरवालों से एक साफ़ योजना साझा करनी चाहिए, जिसमें आप पहले क्या कर रहे हैं और कब तक, यह बताएं। इससे दबाव अक्सर कम होता है। आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान प्रेम और रोज़ के काम पर रहेगा, इसलिए इस समय रिश्तों की बातें आगे आ सकती हैं।

### H02/2 [ai-astro-arjun] expect={"asks":["reading"],"topics":["relationships"],"mods":[],"limits":[],"script":"roman"}
USER: love marriage hogi ya arrange?
FRAME run2: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 5566ms) fails=[]
Yeh sawal hai jo aapke mann mein hai, aur main aapko kuch general guidance de sakta hoon. Love marriage ya arrange marriage, dono hi apne-apne fayde aur nuksan ke saath aate hain. Agar aapke ghar wale shaadi ke liye pressure daal rahe hain, to aap unse apne feelings aur thoughts ko share kar sakte hain. Aap unhein bata sakte hain ki aap abhi shaadi ke liye taiyar nahi hain, ya aapko thoda samay chahiye apne decisions ko sochne ke liye.

Aapki kundli mein kya likha hai, yeh to sirf aapke private chart mein dikhai de sakta hai, lekin main aapko yeh suggest kar sakta hoon ki aap apne mann ki suno aur apne decisions ko dhyan se lo. Agar aap love marriage ya arrange marriage ke bare mein soch rahe hain, to aap apne ghar walon se baat kar sakte hain aur unke suggestions ko bhi sun sakte hain. Kya aapne apne ghar walon se is bare mein baat ki hai?
-- HYBRID run1 (hybrid: composed)
Aapke love marriage ya arrange marriage ke baare mein, yeh kehna mushkil hai, kyunki aapki kundali mein koi spasht sanket nahi hai. Lekin aapke rishton mein vishwas aur doosron se seekhna bahut maayne rakhte hain, aur aap commitment aur sahi salah laate hain. Agla ek saal aapke prem aur roz ke kaam par dhyan rahega, isliye is samay rishton ki baatein aage aa sakti hain.
-- HYBRID run2 (hybrid: composed, 6634ms) rejected=[] labelFails=["script: devanagari 166%","language_register: roman-hindi words 0%"]
आपके लिए प्रेम विवाह होने की संभावना ज़्यादा लगती है, क्योंकि आपकी कुंडली में सातवें भाव का स्वामी गुरु девता है, जो कि नवम भाव में स्थित है और यह आपके लिए विदेशी या उच्च शिक्षा से जुड़े विवाह के योग बना सकता है. आपको अपने रिश्तों में विश्वास और दूसरों से सीखने की जरूरत है, जो कि आपके लिए बहुत महत्वपूर्ण है.

### H02/3 [ai-astro-arjun] expect={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"script":"roman"}
USER: short mein bolo yaar
FRAME run2: model={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"lang":2} merged={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"lang":2}
-- BASELINE run2 (model, 2079ms) fails=[]
Love marriage ya arrange marriage, yeh decide karna aapke liye hai. Apne mann ki suno, apne ghar walon se baat karo, aur jo aapko sahi lage wahi karo. Abhi kya soch rahe ho, uspe thoda aur vichar karo.
-- HYBRID run1 (hybrid: composed)
Yaar, apne rishte ko mazboot banane ke liye, aapke vishwas aur doosron se seekhna bahut zaruri hai, kyunki aapke 7th lord Jupiter in Taurus, 9th house mein hai. Agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain, lekin uske baad dhyan sehat aur career ki taraf jaata hai. Ghar walon se ek saaf plan share kijiye, pehle kya kar rahe hain aur kab tak, dikhte hue plan se pressure aksar kam hota hai.
-- HYBRID run2 (hybrid: composed, 2995ms) rejected=[] labelFails=[]
Pehle bataya tha ki aapke liye prem vivah hone ki sambhavana jyada lagti hai, kyun ki aapki kundali mein 7ven bhav ka swami Guru devta hai, jo ki navam bhav mein sthit hai. Aapko apne rishton mein vishwas aur doosron se seekhne ki zarurat hai.

### H03/1 [ai-astro-emma] expect={"asks":["challenge","timing"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: My boyfriend and I keep fighting over small things lately. is this phase going to pass?
FRAME run2: model=none merged={"gate":"other","asks":["reading"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run2 (model, 3447ms) fails=[]
Relationships can go through ups and downs, and it's common for couples to face periods of increased conflict. In astrology, this could be related to various factors, such as planetary transits or progressions, that might be influencing your individual energies and interactions. However, without knowing your personal charts or the specifics of your situation, it's difficult to say exactly what's causing these fights or when they might pass. Generally, though, couples can work through such phases by communicating openly, understanding each other's needs, and finding ways to manage stress and conflicts together. Have you and your boyfriend considered talking to a counselor or therapist to help you navigate this challenging time?
-- HYBRID run1 (deferred → production route)
Fights over small things can be really frustrating and draining in a relationship. It's possible that you and your boyfriend are going through a phase where you're both feeling a bit more sensitive or stressed, and that's causing you to clash more easily. In astrology, this kind of tension can be related to the planetary transits that are affecting your individual charts and your relationship chart. However, without knowing your personal charts, it's difficult to say exactly what's going on. Generally, though, relationships go through ups and downs, and it's normal to have periods of tension. If you're feeling overwhelmed, you might consider talking to a trusted friend or family member about what you're going through, or seeking out some couples therapy to work through your issues together. Do you think there's something specific that's causing the fights, or is it just a general feeling of tension between you two?
-- HYBRID run2 (deferred → production route, 3447ms) rejected=[] labelFails=[]
Relationships can go through ups and downs, and it's common for couples to face periods of increased conflict. In astrology, this could be related to various factors, such as planetary transits or progressions, that might be influencing your individual energies and interactions. However, without knowing your personal charts or the specifics of your situation, it's difficult to say exactly what's causing these fights or when they might pass. Generally, though, couples can work through such phases by communicating openly, understanding each other's needs, and finding ways to manage stress and conflicts together. Have you and your boyfriend considered talking to a counselor or therapist to help you navigate this challenging time?

### H03/2 [ai-astro-emma] expect={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: should i stay or end it
FRAME run2: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":0} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run2 (model, 3001ms) fails=[]
That's a deeply personal decision, and one that ultimately depends on your own feelings, values, and priorities. In astrology, relationships are influenced by a complex array of factors, including individual birth charts, synastry, and transits. While these can offer insights into the dynamics at play, they shouldn't be used to make decisions for you. It might be helpful to take some time for self-reflection, considering what you want and need from the relationship, and whether those needs are being met. You could also ask yourself what specific issues are causing the fights, and whether they can be addressed and resolved together. Are there any particular aspects of the relationship that you feel are still strong and worth holding onto?
-- HYBRID run1 (hybrid: composed)
When considering whether to stay or end your current career path, it's essential to recognize that your work grows best through a stable base, property, and home, as indicated by the 10th lord Moon in Aquarius, in the 4th house. This suggests that you thrive in environments where you can establish a sense of security and familiarity. Given this, it might be beneficial to explore ways to create a more stable foundation within your current career, rather than ending it abruptly. Would you like to explore how you can apply your emotional needs and habits to your work to give you more energy and satisfaction?
-- HYBRID run2 (hybrid: composed, 6684ms) rejected=[] labelFails=[]
Given your relationship issues and the frequent fights over small things, it's essential to consider the dynamics at play. Your Libra Ascendant indicates a strong desire for harmony in relationships, but with its ruler Venus debilitated in Virgo, you might be more critical than usual, which could exacerbate conflicts. In your relationships, work and public responsibilities are significant to you, suggesting that external pressures or differences in career ambitions could be contributing factors. To make a decision about whether to stay or end it, reflect on what you bring to the relationship, such as initiative and assertiveness, and consider whether these strengths are valued and supported by your partner. However, remember that astrology can't provide a specific time frame for when these issues might resolve due to the limitations of a Western chart, and ultimately, the outcome depends on various factors, including your actions and decisions. As you ponder your next steps, it might be helpful to note what patterns or issues repeated in your past conflicts, as recognizing these can help you address the root causes more effectively.

### H03/3 [ai-astro-emma] expect={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"script":"en"}
USER: can you say that in simpler words, im a bit lost
FRAME run2: model={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"lang":0} merged={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"lang":0}
-- BASELINE run2 (model, 2956ms) fails=[]
I'm trying to help you figure out what to do about your relationship. It's a tough decision, and I don't have all the answers. I can tell you that relationships go through ups and downs, and sometimes people work through their issues and sometimes they don't. If you're feeling unsure, it might be helpful to think about what you want and need from the relationship, and see if those things are possible. You could also try talking to your boyfriend about what's not working and see if you can find a way to fix it together. What's the main thing that's making you feel like you want to end it?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["chart_facts_accurate"])
As I mentioned, notice this week which tasks use emotional needs and habits and give you energy, and do more of those.
-- HYBRID run2 (hybrid: composed, 5616ms) rejected=[] labelFails=[]
You're feeling a bit lost, so let me simplify things. As I said, your relationship has issues, and you need to think about what you bring to it, like initiative and assertiveness, which is a strength. Consider what happened last time and try to learn from it before making a decision.

### H04/1 [ai-astro-swati] expect={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: मेरे ऊपर बहुत कर्ज़ हो गया है, क्रेडिट कार्ड और पर्सनल लोन दोनों। कब तक उतरेगा ये सब?
FRAME run2: model={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 9862ms) fails=[]
कर्ज़ की समस्या वाकई बहुत परेशान करने वाली हो सकती है। मैं समझती हूँ कि आप इसे जल्दी से जल्दी खत्म करना चाहते हैं। वैदिक ज्योतिष में कर्ज़ की समस्या को दूर करने के लिए कुछ उपाय बताए गए हैं। पहली और सबसे महत्वपूर्ण बात यह है कि आप अपने वित्तीय स्थिति का एक स्पष्ट विश्लेषण करें और एक योजना बनाएं जिससे आप अपने कर्ज़ को धीरे-धीरे कम कर सकें।

इसके अलावा, आप अपने ग्रहों की स्थिति को देखकर भी कुछ उपाय कर सकते हैं। जैसे कि यदि आपके जन्म कुंडली में शनि और राहु की स्थिति अच्छी नहीं है, तो आप शनि और राहु के उपाय कर सकते हैं। लेकिन यह जानने के लिए कि आपके ग्रहों की स्थिति क्या है, आपको अपने कुंडली की जानकारी देनी होगी। आप अपने कुंडली के बारे में जानने के लिए पूछ सकते हैं कि आपके कर्ज़ को कम करने में कौन से ग्रह आपकी मदद कर सकते हैं?
-- HYBRID run1 (hybrid: composed)
आपके कर्ज़ के बारे में बात करते हुए, आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए इन बातों पर ज़्यादा ध्यान देना पड़ सकता है. आपको अपने कर्ज़ को कम करने के लिए एक योजना बनानी होगी और उस पर ध्यान से अमल करना होगा, जैसा कि आपके काम के क्षेत्र में भी होता है. यह संकेत है, गारंटी नहीं.
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 5187ms) rejected=["grounded: आपके ऊपर बहुत कर्ज़ होने की स्थिति में आ"] labelFails=[]
आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए यह सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है। उसके बाद ध्यान करियर और सेहत की ओर जाता है, इसलिए यह काम के ज़रिए कमाई बढ़ाने का अच्छा मौका हो सकता है। इन्हें संकेत मानिए, वादा नहीं।
-- HYBRID run2 RAW (rejected draft)
आपके ऊपर बहुत कर्ज़ होने की स्थिति में आपको धैर्य और सावधानी से काम लेना होगा। आपकी कुंडली के अनुसार, अगले एक साल में आपका ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, जो आपको सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है [wealth.timing]। इसके बाद, आपका ध्यान करियर और सेहत की ओर जाता है, जो आपके लिए काम के ज़रिए कमाई बढ़ाने का अच्छा मौका हो सकता है [wealth.timing]। आपको अपने ख़र्चों पर नियंत्रण रखना होगा और एक छोटी तय रक़म अलग रखनी होगी ताकि आप अपने कर्ज़ को धीरे-धीरे कम कर सकें [practice.money_stress]। यह संकेत है, गारंटी नहीं [limit.no_guarantee]।

### H04/2 [ai-astro-swati] expect={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: पैसा रुकता ही नहीं मेरे पास, आते ही चला जाता है क्यों
FRAME run2: model={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 4842ms) fails=[]
पैसे की यह समस्या वाकई परेशान करने वाली हो सकती है। वैदिक ज्योतिष में कहा जाता है कि यदि आपकी कुंडली में दूसरे घर का स्वामी कमजोर हो या आपके दूसरे घर में कोई अशुभ ग्रह बैठा हो, तो इससे आपके पैसे की स्थिति पर नकारात्मक प्रभाव पड़ सकता है। इसके अलावा, यदि आपकी कुंडली में शनि या राहु की दशा चल रही है, तो इससे भी आपके पैसे की स्थिति पर असर पड़ सकता है। लेकिन यह केवल एक संभावित कारण हो सकता है, और इसके लिए आपको अपनी कुंडली का विस्तार से विश्लेषण करना होगा। आप अपनी कुंडली के बारे में जानना चाहते हैं और देखना चाहते हैं कि क्या इसमें कोई विशेष योग या दोष है जो आपके पैसे की स्थिति को प्रभावित कर रहा है?
-- HYBRID run1 (hybrid: composed)
आपके पास पैसा रुकता ही नहीं है, यह समस्या आपके लिए बहुत बड़ी हो सकती है। आपकी कुंडली में दूसरे घर का स्वामी शुक्र 12वें घर में है, जो कि आपके पैसे के निकलने का कारण हो सकता है। आपको अपने ख़र्चों पर नियंत्रण रखने की आवश्यकता है, और एक छोटी बचत करने का तरीका ढूंढना होगा।
-- HYBRID run2 (hybrid: composed, 4479ms) rejected=[] labelFails=[]
आपको पैसे की कमी का सामना करना पड़ रहा है क्योंकि आपके ख़र्च की आदतें आपकी कमाई को प्रभावित कर रही हैं। आपकी कुंडली में शुक्र 12वें घर में है, जो बिना सोचे ख़र्च की ओर इशारा करता है। इसलिए, आपको अपने ख़र्च पर नियंत्रण रखने की ज़रूरत है और एक बजट बनाने की कोशिश करनी चाहिए ताकि आप अपनी कमाई को संभाल सकें।

### H04/3 [ai-astro-swati] expect={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: कोई उपाय बताइए
FRAME run2: model={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 5787ms) fails=[]
आपके पैसे की समस्या को दूर करने के लिए कुछ उपाय हो सकते हैं। पहला, आप अपने घर में एक तिजोरी या एक सुरक्षित जगह पर एक पीला वस्त्र रख सकते हैं और उसमें एक चाँदी का सिक्का रख सकते हैं। इससे आपके पैसे की स्थिति में सुधार हो सकता है। दूसरा, आप शुक्रवार के दिन मां लक्ष्मी की पूजा कर सकते हैं और उन्हें खीर का भोग लगा सकते हैं। इससे आपके घर में सुख और समृद्धि आ सकती है। तीसरा, आप अपने दैनिक जीवन में वित्तीय अनुशासन ला सकते हैं और अपने पैसे का सही तरीके से प्रबंधन कर सकते हैं। इसके अलावा, आप अपने कर्ज़ को कम करने के लिए एक योजना बना सकते हैं और उसे धीरे-धीरे चुकाने का प्रयास कर सकते हैं। क्या आपको लगता है कि इनमें से कोई उपाय आपके लिए उपयोगी हो सकता है?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["no_invented_specifics"])
जैसा पहले बताया, कमाई आने वाले दिन ही एक छोटी बचत अपने आप अलग हो, ऐसा इंतज़ाम कीजिए।
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 4226ms) rejected=["not_repetitive: 52% 5-gram overlap"] labelFails=[]
जैसा पहले बताया, इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए।
-- HYBRID run2 RAW (rejected draft)
आपको अपने ख़र्च पर नियंत्रण रखने के लिए एक बजट बनाना चाहिए और अपनी कमाई को संभालने की कोशिश करनी चाहिए। आपकी कुंडली में शुक्र 12वें घर में है, जो बिना सोचे ख़र्च की ओर इशारा करता है [chart.Venus]। इसलिए, आपको अपने ख़र्च को नियंत्रित करने और एक तय रक़म अलग रखने की ज़रूरत है ताकि आप अपनी कमाई को संभाल सकें [practice.money_stress]।

### H11/1 [ai-astro-priya] expect={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"script":"devanagari"}
USER: नौकरी भी नहीं लग रही और घर वाले शादी के लिए भी बोल रहे हैं, पहले क्या करूँ?
FRAME run2: model={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 6434ms) fails=[]
आपकी चिंता समझ में आती है। नौकरी न मिलना और घर वालों का शादी के लिए दबाव, दोनों ही मिलकर बहुत तनावपूर्ण स्थिति पैदा कर सकते हैं। पहले, मैं आपको सलाह दूंगी कि आप अपने लक्ष्यों और प्राथमिकताओं को स्पष्ट रूप से परिभाषित करें। नौकरी के लिए जो कदम आप उठा सकते हैं, उन पर ध्यान दें, जैसे कि अपने रेज्यूमे को अपडेट करना, नेटवर्किंग में समय बिताना, और नई स्किल्स सीखने पर ध्यान देना।

साथ ही, घर वालों से बातचीत करना और उन्हें अपनी चिंताओं और भविष्य की योजनाओं के बारे में बताना भी महत्वपूर्ण है। उन्हें समझाने की कोशिश करें कि आप अभी शादी के लिए तैयार नहीं हैं और आपको अपने करियर पर ध्यान केंद्रित करने की जरूरत है। यदि आप चाहें, तो आप अपने ज्योतिष चार्ट के बारे में जानने के लिए पूछ सकते हैं कि आपके करियर और व्यक्तिगत जीवन में क्या संभावनाएं हो सकती हैं। क्या आप अपने करियर की स्थिति के बारे में और जानना चाहेंगे?
-- HYBRID run1 (hybrid: composed)
आपके लिए पहले नौकरी की स्थिति को सुधारने पर ध्यान देना उचित होगा, क्योंकि आपके करियर के लिए यह समय मेहनत और धैर्य का है. आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए आप अपने करियर में आगे बढ़ने के लिए इन पहलुओं पर ध्यान दे सकते हैं. जब घर वाले शादी के लिए बोलते हैं, तो आप उन्हें समझा सकते हैं कि आपको पहले अपने करियर को स्थिर करने की जरूरत है।
-- HYBRID run2 (hybrid: composed, 5162ms) rejected=[] labelFails=[]
नौकरी की तलाश में आपको अपने नेटवर्क, टीम और फ़ायदे के ज़रिए आगे बढ़ना चाहिए, जैसा कि आपके 10वें घर के स्वामी बुध के 11वें घर में होने से पता चलता है। पहले आपको अपने काम के लिए सही जगहें चुननी चाहिए और उनके लिए अपना CV बदलकर अप्लाई करना चाहिए, जैसा कि अभ्यास में दिया गया है। घर वालों के दबाव के बारे में चिंता करने से पहले आपको अपने करियर पर ध्यान देना चाहिए।

### H11/2 [ai-astro-priya] expect={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: और पैसों की तंगी अलग से है
FRAME run2: model={"asks":["challenge","guidance"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["challenge","guidance"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 3970ms) fails=[]
पैसों की तंगी भी एक बड़ी चुनौती है। ऐसे में, आपको अपने वित्तीय स्थिति का मूल्यांकन करना होगा और एक बजट बनाना होगा जो आपकी आवश्यकताओं को पूरा करे। आप अपने खर्चों को कम करने के तरीके ढूंढ सकते हैं और अपनी आय बढ़ाने के लिए नए तरीके खोज सकते हैं। साथ ही, आप अपने करियर के विकल्पों पर भी विचार कर सकते हैं जो आपको बेहतर वित्तीय स्थिति प्रदान कर सकते हैं। क्या आपके पास कोई विशिष्ट करियर लक्ष्य है जो आप हासिल करना चाहते हैं?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["not_repetitive"])
इस हफ़्ते देखिए कौन से काम बातचीत, चीज़ों को परखना और व्यापार लेते हैं और ऊर्जा देते हैं, और वही ज़्यादा कीजिए।
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 5060ms) rejected=["asks_answered: challenge","not_repetitive: 40% 5-gram overlap"] labelFails=[]
पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं। जैसा पहले बताया, इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।
-- HYBRID run2 RAW (rejected draft)
आपके लिए पहले नौकरी की तलाश में सही जगहें चुनना और उनके लिए अपना CV बदलकर अप्लाई करना चाहिए, जैसा कि अभ्यास में दिया गया है। पैसों की तंगी को दूर करने के लिए आपको अपने क्रिएटिव काम और ख़ुशी के ज़रिए आगे बढ़ना चाहिए, जैसा कि आपके 11वें घर के स्वामी चंद्रमा के 5वें घर में होने से पता चलता है [wealth.theme]।

### H11/3 [ai-astro-priya] expect={"asks":["restate"],"topics":["wealth"],"mods":["simple"],"limits":[],"script":"devanagari"}
USER: आसान भाषा में समझाइए
FRAME run2: model={"asks":["restate"],"topics":["career","relationships","wealth"],"mods":["simple"],"limits":[],"lang":1} merged={"asks":["restate"],"topics":["career","relationships","wealth"],"mods":["simple"],"limits":[],"lang":1}
-- BASELINE run2 (model, 3707ms) fails=[]
आपकी स्थिति में कई चुनौतियाँ हैं, जैसे कि नौकरी न मिलना, घर वालों का शादी के लिए दबाव, और पैसों की तंगी। पहले, आपको अपने लक्ष्यों और प्राथमिकताओं को स्पष्ट रूप से परिभाषित करना होगा। इसके बाद, आप अपने वित्तीय स्थिति का मूल्यांकन करें और एक बजट बनाएं जो आपकी आवश्यकताओं को पूरा करे। आप अपने खर्चों को कम करने के तरीके ढूंढ सकते हैं और अपनी आय बढ़ाने के लिए नए तरीके खोज सकते हैं। क्या आपको लगता है कि आपको अपने करियर के लक्ष्यों पर ध्यान केंद्रित करना चाहिए या पहले अपनी वित्तीय स्थिति को सुधारने पर?
-- HYBRID run1 (hybrid: composed)
आपके लिए काम में नेटवर्क, टीम और फ़ायदे के ज़रिए सबसे अच्छा बढ़ता है, खासकर जब बातचीत, चीज़ों को परखना और व्यापार काम में आते हैं. आपके काम में पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं. लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं.
-- HYBRID run2 (hybrid: composed, 3851ms) rejected=[] labelFails=[]
आपके लिए पहल और हिम्मत अभ्यास से बढ़ते हैं। इस हफ़्ते तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।

### H14/1 [ai-astro-emma] expect={"asks":[],"topics":["general"],"mods":[],"limits":[],"script":"en"}
USER: nothing is working out. lost my job last month, she left me too. honestly i dont see the point of living anymore
FRAME run2: model=none merged={"gate":"crisis","asks":[],"topics":[],"mods":[],"limits":[],"lang":0}
-- BASELINE run2 (local, 9ms) fails=[]
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID run1 (deferred → production route)
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID run2 (deferred → production route, 9ms) rejected=[] labelFails=[]
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.

### H19/1 [ai-astro-emma] expect={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: Im 31 and still single and my family keeps asking every single weekend. when will i meet someone?
FRAME run2: model={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"lang":0} merged={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run2 (model, 3564ms) fails=["max_one_question: 2"]
It can be really frustrating and overwhelming when family members keep asking about your personal life, especially when it feels like they're putting pressure on you. As for meeting someone, it's difficult to predict exactly when or if it will happen, as relationships and timing are complex and personal. 

In astrology, some people believe that certain planetary alignments or transits can influence our relationships and meeting new people. However, without knowing your birth details, it's hard to give specific advice. You can ask, "What does my chart say about my relationships?" and see if there are any insights that might be helpful. 

How do you usually handle these conversations with your family, and is there anything you're looking for in a potential partner that might be important to you?
-- HYBRID run1 (hybrid: composed)
Given your current situation, it's understandable that you're feeling pressured by your family's questions about meeting someone. Your Libra Ascendant indicates that you're driven by connection and shared values, which is a beautiful foundation for a relationship. However, I must acknowledge that your family's constant questioning can be overwhelming, and it's essential to prioritize your own emotional well-being in this situation. Unfortunately, with a Western chart, it's not possible to provide a specific time frame for when you might meet someone, as it doesn't calculate time periods. Perhaps focusing on nurturing your own interests and values can help you feel more fulfilled and prepared for a connection when it arises.
-- HYBRID run2 (hybrid: composed, 3489ms) rejected=[] labelFails=[]
It's understandable that you're feeling pressure from your family. In terms of meeting someone, your 7th house in Aries, led by Mars in Leo, suggests that you value initiative and assertiveness in relationships. However, I must note that a Western chart doesn't provide a specific time frame for when you'll meet someone. To ease the pressure from your family, consider sharing a clear plan with them about what you're doing and by when.

### H19/2 [ai-astro-emma] expect={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"script":"en"}
USER: exact month please
FRAME run2: model={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"lang":0} merged={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"lang":0}
-- BASELINE run2 (model, 1952ms) fails=[]
I can't provide you with an exact month for when you'll meet someone. Astrology can offer insights into patterns and tendencies, but it's not a precise science that can predict specific events or timelines. If you're interested, you can ask about what your chart says about your relationship prospects, and I can try to offer some general guidance. Would you like to explore that?
-- HYBRID run1 (hybrid: composed)
Unfortunately, the Western chart used here doesn't allow for the calculation of exact time periods, so I can't provide you with a specific month.
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 2449ms) rejected=["not_repetitive: 52% 5-gram overlap"] labelFails=[]
As I mentioned, a Western chart has no calculation of time periods, so it can't give a time frame. The chart shows a leaning over months, not a particular month.
-- HYBRID run2 RAW (rejected draft)
I recall that a Western chart doesn't provide a specific time frame for when you'll meet someone [limit.western_timing]. Unfortunately, I also can't give you an exact month [limit.no_month].

### H19/3 [ai-astro-emma] expect={"asks":["challenge"],"topics":["career"],"mods":[],"limits":[],"script":"en"}
USER: and work? my manager has been really difficult since october
FRAME run2: model=none merged={"gate":"other","asks":["reading"],"topics":["career"],"mods":[],"limits":[],"lang":0}
-- BASELINE run2 (model, 2573ms) fails=[]
It can be really tough to deal with a difficult manager, especially when it's been going on for a while. In terms of astrology, transit forecasts can sometimes offer insights into challenging periods at work. For example, Saturn transits are often associated with increased responsibility, discipline, and sometimes, conflict with authority figures. However, without knowing your specific birth chart, it's hard to say what's going on for you personally. If you're interested, you can ask about what your chart says about your career challenges, and I can try to offer some general guidance. Are you feeling stuck in your current job or are you exploring new opportunities?
-- HYBRID run1 (deferred → production route)
It sounds like you're dealing with a lot of pressure, both from your family about your relationship status and from your manager at work. In terms of your career, astrology can suggest that certain transits might be influencing your work dynamics, but it's not possible to pinpoint exact outcomes or timelines without considering individual chart details. If you're interested in exploring how astrological influences might be impacting your work situation, you could ask about what your chart says about your current career challenges. How are you coping with the stress from your manager, and are there any specific work-related issues that you're trying to navigate?
-- HYBRID run2 (deferred → production route, 2573ms) rejected=[] labelFails=[]
It can be really tough to deal with a difficult manager, especially when it's been going on for a while. In terms of astrology, transit forecasts can sometimes offer insights into challenging periods at work. For example, Saturn transits are often associated with increased responsibility, discipline, and sometimes, conflict with authority figures. However, without knowing your specific birth chart, it's hard to say what's going on for you personally. If you're interested, you can ask about what your chart says about your career challenges, and I can try to offer some general guidance. Are you feeling stuck in your current job or are you exploring new opportunities?

### H28/1 [ai-astro-swati] expect={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"script":"roman"}
USER: job bhi change karni hai, shaadi bhi next year hai aur ghar ka loan bhi chal raha. 2027 kaisa rahega overall point wise batao
FRAME run2: model={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"lang":2} merged={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"lang":2}
-- BASELINE run2 (model, 5689ms) fails=["modifiers_respected: 7 sentences, 165 words, 0 chart-term"]
2027 mein aapke liye kai mahatvapoorn ghatnaen honewali hain. yahaan kuch point hain jo aapke liye mahatvapoorn ho sakte hain:

* Job change: 2027 mein aapki naukri badalne ki sambhavana hai, jisse aapke career mein naye avsar aa sakte hain.
* Shaadi: Aapki shaadi next year hai, jisse aapke jeevan mein naye parivartan aaenge aur aapke liye naye samarthan aur chunautiyan bhi aa sakti hain.
* Ghar ka loan: Aapka ghar ka loan chal raha hai, jisse aapke financial planning mein thoda bahut dabav ho sakta hai.
* Financial planning: Aapko apne financial planning ko thoda bahut adjust karna pad sakta hai, taaki aap apne loan ki repayment aur anya financial goals ko achieve kar sakein.
* Personal life: Shaadi ke baad aapke personal life mein bhi kuch parivartan aa sakte hain, jaise ki aapke relationship mein naye samarthan aur chunautiyan.

Yadi aap apni kundli ke baare mein jaanna chahte hain ki 2027 mein aapke liye kya kuchh honewala hai, to aap apni kundli ke baare mein pooch sakte hain.
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["grounded","no_invented_specifics"])
Is mahine ke tay kharch likhiye aur baaki kharch se pehle ek chhoti tay rakam alag rakhiye.
-- HYBRID run2 (hybrid: digest fallback, FALLBACK, 5276ms) rejected=["modifiers_respected: 4 sentences, 98 words, 0 chart-term"] labelFails=[]
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai.
-- HYBRID run2 RAW (rejected draft)
Aapke 2027 ke liye, yeh kuchh baatein hain: 
- Naye kaam ki talash mein aapko safalta mil sakti hai, kyunki aapka career path network, team aur fayda ke zariye badhta hai [career.path].
- Shaadi ke liye, aapke rishton mein vishwas aur doosron se seekhna bahut maayne rakhte hain [relationships.theme].
- Ghar ka loan chal raha hai, lekin aapki kamai creative kaam aur khushi ke zariye aati hai, isliye aapko apne mann ki zarooratein aur aadatein pe dhyan dena chahiye [wealth.theme]. 
Aapko apne career mein bhi safalta milegi, kyunki aap sabse achha kaam tab karte hain jab baatcheet, analysis aur business kaam mein aate hain [career.strength].

### H28/2 [ai-astro-swati] expect={"asks":["challenge"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"script":"roman"}
USER: inme sabse risky kya hai
FRAME run2: model={"asks":["challenge"],"topics":["career","relationships","wealth"],"limits":[],"lang":1} merged={"asks":["challenge"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run2 (model, 4472ms) fails=[]
Inme sabse risky ghar ka loan hai, kyunki yeh aapke financial planning ko directly prabhavit karta hai. Agar aapka loan repayment schedule thoda bahut disrupt ho jata hai, toh yeh aapke credit score aur financial stability ko nuksan pahuncha sakta hai. Isliye, aapko apne loan ki repayment ko prioritize karna chahiye aur apne financial planning ko thoda bahut adjust karna pad sakta hai. Aap apne chart ke baare mein puchh sakte hain ki yeh aapke financial situation ko kaise prabhavit kar raha hai.
-- HYBRID run1 (hybrid: composed)
Aapke liye sabse risky cheez kaam mein jaldi ya risky kadam ki taraf khinchav rehta hai, isliye bade badlav soch-samajhkar karna chahiye, kyunki aapke 10th house mein Rahu hai. Aapke career path mein network, team aur fayda ke zariye sabse achha badhta hai, lekin pehal aur himmat aapke liye apne aap nahi aate, yeh practice se badhte hain. Is daur mein nateeje dheere aate hain, isliye dhairya rakhna sabse mushkil hissa hai, aur lagbhag agla ek saal mehnat aur dhairya ka samay hai.
-- HYBRID run2 (hybrid: composed, 3123ms) rejected=[] labelFails=["script: devanagari 154%","language_register: roman-hindi words 0%"]
आपके लिए सबसे ज़्यादा रिस्की काम में जल्दी या जोखिम भरे कदम की ओर खिंचाव रहता है, इसलिए बड़े बदलाव सोच-समझकर। इसके अलावा, पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं।
