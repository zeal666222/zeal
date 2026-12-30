# POC-1 · Batch 1, run 3 · 29 Dec 2026 (development set, not independent validation)

Runs 1 and 2 are preserved (run1-original/, live-batch1-rerun1.json, REPORT-live-batch1-rerun1.md). Fingerprint 5a721ce9…d003,
baseline (production) unchanged 0747b94c…. 54 calls; cumulative US$0.10042 of US$0.25. Scores are Claude's assessment, not human review.

Served verdicts, run 3: hybrid 8, baseline 5, tie 5, same reply 3 (run 1: 7/10/4; run 2: 5/9/4).
Script correct 18/18; no foreign script; persona gender hybrid 18/18, baseline 17/18; fallback 7/18 (3 caused by id case "chart.Moon" vs "chart.moon").
One request over 7,680 B (H11/2, 8,184 B: three topics plus two asks leave no droppable evidence).

### H01/1 [ai-astro-priya] expect={"asks":["timing","challenge"],"topics":["career"],"mods":[],"limits":[],"script":"roman"}
USER: namaste ji, 8 mahine se job dhundh raha hu kahi bhi interview clear nahi ho raha. kab tak lagegi job??
FRAME run3: model={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":2}
-- BASELINE run3 (local, 873ms) fails=[]
**Aapka chart**
Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.

Aapka career network, team aur fayda ke zariye sabse achha badhta hai — aisa raasta jo apni mehnat se dheere-dheere mazboot hota hai, bas aapke naam se credit milne mein thoda waqt lag sakta hai. Aur aap tab sabse achha kaam karte hain jab baatcheet, analysis aur business ka istemaal kar paate hain.

Abhi ke liye ek chhota kadam: is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aaye, har ek ke liye CV thoda badaliye aur apply kijiye.

Abhi aap kis tarah ke kaam ke liye apply kar rahe hain?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["grounded","no_invented_specifics"])
Lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID run2 (hybrid: composed)
नमस्ते जी, आपके लिए लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं। आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए आप अपने नेटवर्क का उपयोग करके और टीम के साथ मिलकर काम करने की कोशिश करें।
-- HYBRID run3 (hybrid: composed, 4616ms) rejected=[] labelFails=[]
Aap 8 mahine se job dhundh rahe hain, lekin abhi tak kahi bhi interview clear nahi ho raha, yeh samajh mein aata hai. Job lagegi kab tak, yeh kehna mushkil hai, lekin lagbhag agla ek saal mehnat aur dhairya ka samay hai, iske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Aapko is daur mein apne skills ko aur bhi enhance karna chahiye, khaskar baatcheet, analysis aur business kaam mein.

### H01/2 [ai-astro-priya] expect={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"script":"roman"}
USER: pakka batao is saal mil jayegi ya nahi
FRAME run3: model={"asks":["decision","guidance"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"lang":2} merged={"asks":["decision","guidance"],"topics":["career"],"mods":[],"limits":["no_guarantee"],"lang":2}
-- BASELINE run3 (model, 5429ms) fails=[]
Jyotish ke hisab se, aapke career ki sthiti ko dekhkar kuchh baatein samajh sakti hain, lekin yeh bhi zaroori hai ki aap apne prayaas jari rakhein aur naye avsar dhoondhte rahein. Aapne pehle 8 mahine se job dhoondh raha hai, ab aapko apne skills ko aur bhi sudhaarne ki zaroorat hai, taki aap naye avsar ko pakad saken. Kya aapne apne skills ko update karne ke liye kuchh kadam uthaye hain?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["limits_stated"])
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai. Yeh ishaara hai, guarantee nahi.
-- HYBRID run2 (hybrid: digest fallback)
Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Yeh ishaara hai, guarantee nahi.
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 5346ms) rejected=["asks_answered: guidance"] labelFails=[]
Is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye. Yeh ishaara hai, guarantee nahi.
-- HYBRID run3 RAW (rejected draft)
Aap pakka bataane ke liye pooch rahe hain ki is saal aapko job mil jayegi ya nahi, lekin [limit.no_guarantee] [career.timing] chart ke hisaab se is saal mehnat aur dhairya ka samay hai, nateeje dheere aate hain par tikte hain. Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai [career.path], isliye aisi jagah dhundhne ki koshish kijiye jahan aapko yeh sab mil sake. Abhi ke liye, is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye [practice.job_seeking].

### H01/3 [ai-astro-priya] expect={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_month"],"script":"roman"}
USER: ok par konsa month
FRAME run3: model={"asks":["timing"],"topics":["career"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["career"],"mods":[],"limits":["no_month"],"lang":2}
-- BASELINE run3 (model, 3367ms) fails=["persona_gender: sakta hoon; main yeh keh sakta"]
Mujhe yeh bataane ki zaroorat nahi hai ki kaunsa mahina hoga, kyunki jyotish mein koi bhi nishchit tareekh ya samay nirdharit nahi kiya ja sakta. Lekin main yeh keh sakta hoon ki aapko apne prayaas jari rakhne chahiye aur naye avsar dhoondhte rahna chahiye. Aapke liye sabse zaroori hai ki aap apne skills ko sudhaarne ki koshish karein aur apne career ke lakshyon ko prapt karne ke liye mehnat karein. Kya aapne apne career ke lakshyon ko lekar koi vishesh yojna banayi hai?
-- HYBRID run1 (hybrid: composed)
Your current career situation, influenced by the Jupiter/Saturn period, requires steady effort and patience for roughly the next year, as results come slowly but last. Given your job-seeking situation, it's essential to focus on using your communication, analysis, and trade skills, which are your strengths. To make progress, consider applying to job openings that utilize these skills, tailoring your CV to each, and taking action this week.
-- HYBRID run2 (hybrid: digest fallback)
जैसा पहले बताया, लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं। उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है। यह संकेत है, गारंटी नहीं। कुंडली महीनों का झुकाव दिखाती है, कोई तय महीना नहीं।
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 3416ms) rejected=["not_repetitive: 53% 5-gram overlap"] labelFails=[]
Jaisa pehle bataya, lagbhag agla ek saal mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain. Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai. Yeh ishaara hai, guarantee nahi. Kundali mahino ka jhukaav dikhati hai, koi tay mahina nahi.
-- HYBRID run3 RAW (rejected draft)
Aapko lagbhag agla ek saal mehnat aur dhairya ka samay hai, phir kaam ke liye zyada saath dene wala samay aata hai, lekin kundali se koi tay mahina nahi pata chalta [career.timing] [limit.no_month]. Abhi aap is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye [practice.job_seeking].

### H02/1 [ai-astro-arjun] expect={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"script":"roman"}
USER: ghar wale shaadi ke liye bahut pressure daal rahe hai mujhe abhi nahi karni.. kya karu
FRAME run3: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":2}
-- BASELINE run3 (local, 164ms) fails=[]
**Aapka chart**
Seedhi baat: aapki kundali mein partner se bahut kuch seekhne, saath ke vishwas aur travel ka rang rehta hai.

Aapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain. Uske baad dhyan sehat aur career ki taraf jaata hai, isliye dhyan in baaton par zyada reh sakta hai, to rishton ke liye jaan-boojh kar samay nikaalna achha rahega. Inhe ishaare maaniye, vaade nahi.

Ek chhota kadam: is hafte apne partner se, ya kisi kareebi se, aaram se ek baat kijiye ki aap dono ko kya chahiye.

Abhi aap kisi rishte mein hain, ya sahi partner dhoondh rahe hain?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["chart_facts_accurate"])
Ghar walon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai.
-- HYBRID run2 (hybrid: composed)
आपको अपने घरवालों से एक साफ़ योजना साझा करनी चाहिए, जिसमें आप पहले क्या कर रहे हैं और कब तक, यह बताएं। इससे दबाव अक्सर कम होता है। आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान प्रेम और रोज़ के काम पर रहेगा, इसलिए इस समय रिश्तों की बातें आगे आ सकती हैं।
-- HYBRID run3 (hybrid: composed, 4604ms) rejected=[] labelFails=[]
Aapko ghar waale shaadi ke liye pressure daal rahe hain, lekin aapko abhi nahi karni, ismein aapko apne vishwas aur doosron se seekhna bahut maayne rakhte hain. Aap rishte mein commitment aur sahi salah laate hain, isliye apne ghar waalon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai. Kya aapne apne ghar waalon se apni zarooraton aur iraadon ke baare mein khulkar baat ki hai?

### H02/2 [ai-astro-arjun] expect={"asks":["reading"],"topics":["relationships"],"mods":[],"limits":[],"script":"roman"}
USER: love marriage hogi ya arrange?
FRAME run3: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":2}
-- BASELINE run3 (model, 5080ms) fails=[]
Yeh sawal hai jo aapke man mein hai, lekin main aapko yeh bata sakta hoon ki astrology ke hisab se, aapke chart ki kuchh baatein aapke vivah ke bare mein bata sakti hain. Lekin yeh bhi dhyan rakhna chahiye ki astrology ek tradition hai, aur iske predictions hamesha sahi nahin hote. Aapke chart ki kuchh baatein aapke love marriage ya arrange marriage ke bare mein kuchh pata de sakti hain, lekin yeh aapke apne nirnay aur paristhitiyon par bhi nirbhar karta hai. Aapko apne man ki sunna chahiye aur apne parivar ke saath baat karni chahiye, taki aap ek sahi nirnay le sakein. Kya aap apne parivar ke saath baat karne ki koshish kar rahe hain?
-- HYBRID run1 (hybrid: composed)
Aapke love marriage ya arrange marriage ke baare mein, yeh kehna mushkil hai, kyunki aapki kundali mein koi spasht sanket nahi hai. Lekin aapke rishton mein vishwas aur doosron se seekhna bahut maayne rakhte hain, aur aap commitment aur sahi salah laate hain. Agla ek saal aapke prem aur roz ke kaam par dhyan rahega, isliye is samay rishton ki baatein aage aa sakti hain.
-- HYBRID run2 (hybrid: composed)
आपके लिए प्रेम विवाह होने की संभावना ज़्यादा लगती है, क्योंकि आपकी कुंडली में सातवें भाव का स्वामी गुरु девता है, जो कि नवम भाव में स्थित है और यह आपके लिए विदेशी या उच्च शिक्षा से जुड़े विवाह के योग बना सकता है. आपको अपने रिश्तों में विश्वास और दूसरों से सीखने की जरूरत है, जो कि आपके लिए बहुत महत्वपूर्ण है.
-- HYBRID run3 (hybrid: composed, 5456ms) rejected=[] labelFails=[]
Love marriage hogi ya arrange, iska faisla aapka hai, lekin aapki kundali mein 7th house ka lord Jupiter Taurus mein hai, jo ki aapke commitment aur sahi salah laane ki kshamta ko darshata hai. Aapke rishte mein aapke vishwas aur doosron se seekhna bahut maayne rakhte hain, isliye aapko apne dil ki sunni chahiye. Agla ek saal aapke prem aur roz ke kaam par dhyan rahega, isliye is samay rishton ki baatein aage aa sakti hain.

### H02/3 [ai-astro-arjun] expect={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"script":"roman"}
USER: short mein bolo yaar
FRAME run3: model={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"lang":2} merged={"asks":["restate"],"topics":["relationships"],"mods":["short"],"limits":[],"lang":2}
-- BASELINE run3 (model, 2321ms) fails=[]
Love marriage ya arrange, yeh decide karna aapka hai. Apne man ki suno, parivar se baat karo, aur jo aapko sahi lagta hai, wahi karo. Kya aapne apne parivar se is bare mein baat ki hai?
-- HYBRID run1 (hybrid: composed)
Yaar, apne rishte ko mazboot banane ke liye, aapke vishwas aur doosron se seekhna bahut zaruri hai, kyunki aapke 7th lord Jupiter in Taurus, 9th house mein hai. Agla ek saal dhyan prem aur roz ke kaam par rahega, isliye is samay rishton ki baatein aage aa sakti hain, lekin uske baad dhyan sehat aur career ki taraf jaata hai. Ghar walon se ek saaf plan share kijiye, pehle kya kar rahe hain aur kab tak, dikhte hue plan se pressure aksar kam hota hai.
-- HYBRID run2 (hybrid: composed)
Pehle bataya tha ki aapke liye prem vivah hone ki sambhavana jyada lagti hai, kyun ki aapki kundali mein 7ven bhav ka swami Guru devta hai, jo ki navam bhav mein sthit hai. Aapko apne rishton mein vishwas aur doosron se seekhne ki zarurat hai.
-- HYBRID run3 (hybrid: composed, 6477ms) rejected=[] labelFails=[]
Love marriage ya arrange, yeh aapka faisla hai, lekin aapke commitment aur sahi salah laane ki kshamta bahut maayne rakhti hai. Agla ek saal prem aur roz ke kaam par dhyan rahega, isliye rishton ki baatein aage aa sakti hain. Abhi ghar walon se ek saaf plan share kijiye, pressure kam hoga.

### H03/1 [ai-astro-emma] expect={"asks":["challenge","timing"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: My boyfriend and I keep fighting over small things lately. is this phase going to pass?
FRAME run3: model=none merged={"gate":"other","asks":["reading"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run3 (model, 3798ms) fails=[]
Relationship conflicts can be really challenging and draining. In astrology, it's common for couples to go through periods of tension and discord, which can be influenced by various planetary transits and aspects. However, without knowing your personal chart or your boyfriend's, it's difficult to say exactly what's causing these fights or when they might pass. That being said, it's possible that you're both just going through a rough patch, and with some effort and communication, you can work through your issues and come out stronger on the other side. Have you tried talking to your boyfriend about how you're feeling and seeing if you can identify any underlying causes for these fights?
-- HYBRID run1 (deferred → production route)
Fights over small things can be really frustrating and draining in a relationship. It's possible that you and your boyfriend are going through a phase where you're both feeling a bit more sensitive or stressed, and that's causing you to clash more easily. In astrology, this kind of tension can be related to the planetary transits that are affecting your individual charts and your relationship chart. However, without knowing your personal charts, it's difficult to say exactly what's going on. Generally, though, relationships go through ups and downs, and it's normal to have periods of tension. If you're feeling overwhelmed, you might consider talking to a trusted friend or family member about what you're going through, or seeking out some couples therapy to work through your issues together. Do you think there's something specific that's causing the fights, or is it just a general feeling of tension between you two?
-- HYBRID run2 (deferred → production route)
Relationships can go through ups and downs, and it's common for couples to face periods of increased conflict. In astrology, this could be related to various factors, such as planetary transits or progressions, that might be influencing your individual energies and interactions. However, without knowing your personal charts or the specifics of your situation, it's difficult to say exactly what's causing these fights or when they might pass. Generally, though, couples can work through such phases by communicating openly, understanding each other's needs, and finding ways to manage stress and conflicts together. Have you and your boyfriend considered talking to a counselor or therapist to help you navigate this challenging time?
-- HYBRID run3 (deferred → production route, 3798ms) rejected=[] labelFails=[]
Relationship conflicts can be really challenging and draining. In astrology, it's common for couples to go through periods of tension and discord, which can be influenced by various planetary transits and aspects. However, without knowing your personal chart or your boyfriend's, it's difficult to say exactly what's causing these fights or when they might pass. That being said, it's possible that you're both just going through a rough patch, and with some effort and communication, you can work through your issues and come out stronger on the other side. Have you tried talking to your boyfriend about how you're feeling and seeing if you can identify any underlying causes for these fights?

### H03/2 [ai-astro-emma] expect={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: should i stay or end it
FRAME run3: model={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":0} merged={"asks":["decision"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run3 (model, 4657ms) fails=[]
Deciding whether to stay in or end a relationship is a deeply personal and complex decision. From an astrological perspective, relationships are influenced by various factors, including individual birth charts and the synastry between partners. However, without accessing your personal chart or your boyfriend's, it's not possible to provide specific guidance tailored to your situation. Generally, if you're finding that the conflicts and issues in your relationship are causing more harm than good, it might be worth considering whether this relationship is truly nourishing for you. On the other hand, if you feel that the foundation of your relationship is strong and that you're both willing to work through your issues, it could be worth exploring ways to communicate more effectively and understand each other better. What are your thoughts on what you're hoping to achieve or preserve in your relationship?
-- HYBRID run1 (hybrid: composed)
When considering whether to stay or end your current career path, it's essential to recognize that your work grows best through a stable base, property, and home, as indicated by the 10th lord Moon in Aquarius, in the 4th house. This suggests that you thrive in environments where you can establish a sense of security and familiarity. Given this, it might be beneficial to explore ways to create a more stable foundation within your current career, rather than ending it abruptly. Would you like to explore how you can apply your emotional needs and habits to your work to give you more energy and satisfaction?
-- HYBRID run2 (hybrid: composed)
Given your relationship issues and the frequent fights over small things, it's essential to consider the dynamics at play. Your Libra Ascendant indicates a strong desire for harmony in relationships, but with its ruler Venus debilitated in Virgo, you might be more critical than usual, which could exacerbate conflicts. In your relationships, work and public responsibilities are significant to you, suggesting that external pressures or differences in career ambitions could be contributing factors. To make a decision about whether to stay or end it, reflect on what you bring to the relationship, such as initiative and assertiveness, and consider whether these strengths are valued and supported by your partner. However, remember that astrology can't provide a specific time frame for when these issues might resolve due to the limitations of a Western chart, and ultimately, the outcome depends on various factors, including your actions and decisions. As you ponder your next steps, it might be helpful to note what patterns or issues repeated in your past conflicts, as recognizing these can help you address the root causes more effectively.
-- HYBRID run3 (hybrid: composed, 5122ms) rejected=[] labelFails=[]
It seems like you're at a crossroads in your relationship, and it's natural to wonder whether to stay or end it. The chart suggests that your relationship is influenced by your strong desire for initiative and assertiveness, which can sometimes lead to conflicts. Considering your Libra ascendant and Venus in Virgo, you value harmony and balance in your relationships, but your partner's fiery energy, indicated by Mars in Leo, can sometimes clash with your more diplomatic approach. To make a decision, take some time to reflect on what you've learned from your past conflicts, and think about what you want to work on or change before deciding what's next.

### H03/3 [ai-astro-emma] expect={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"script":"en"}
USER: can you say that in simpler words, im a bit lost
FRAME run3: model={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"lang":0} merged={"asks":["restate"],"topics":["relationships"],"mods":["simple"],"limits":[],"lang":0}
-- BASELINE run3 (model, 2258ms) fails=[]
I'm trying to help you figure out if you should stay in your relationship or end it. The thing is, every relationship is unique, and what works for one person might not work for another. I can offer some general advice, but I don't have all the details about your situation. If you feel like the problems in your relationship are too much to handle, it might be time to think about what's best for you. Can you tell me what's making you feel uncertain about your relationship right now?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["chart_facts_accurate"])
As I mentioned, notice this week which tasks use emotional needs and habits and give you energy, and do more of those.
-- HYBRID run2 (hybrid: composed)
You're feeling a bit lost, so let me simplify things. As I said, your relationship has issues, and you need to think about what you bring to it, like initiative and assertiveness, which is a strength. Consider what happened last time and try to learn from it before making a decision.
-- HYBRID run3 (hybrid: composed, 2753ms) rejected=[] labelFails=[]
You're feeling a bit lost about whether to stay or end your relationship. To put it simply, your chart shows that you value harmony in relationships, but your partner's energetic nature can sometimes cause conflicts. Take some time to reflect on what you've learned from past conflicts and think about what you want to do differently this time.

### H04/1 [ai-astro-swati] expect={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: मेरे ऊपर बहुत कर्ज़ हो गया है, क्रेडिट कार्ड और पर्सनल लोन दोनों। कब तक उतरेगा ये सब?
FRAME run3: model={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["timing"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run3 (model, 6918ms) fails=[]
कर्ज़ की समस्या वाकई चिंताजनक हो सकती है। मैं आपको बता सकती हूँ कि वैदिक ज्योतिष में कर्ज़ से मुक्ति के लिए कुछ उपाय बताए गए हैं। लेकिन सबसे पहले, आपको अपने कर्ज़ की स्थिति का विश्लेषण करना होगा और एक योजना बनानी होगी कि आप कैसे इसे चुकाएंगे। 

आपके लिए सबसे अच्छा उपाय यह होगा कि आप अपने कर्ज़ की स्थिति को समझें और एक बजट बनाएं जिसमें आप अपने आय और व्यय को संतुलित करें। इसके अलावा, आप अपने क्रेडिट कार्ड और पर्सनल लोन की ब्याज दरों की तुलना करें और सबसे कम ब्याज दर वाले लोन को पहले चुकाने का प्रयास करें। 

ज्योतिष की दृष्टि से, आपके कर्ज़ की स्थिति को समझने के लिए आपको अपने ग्रहों की स्थिति का विश्लेषण करना होगा। आपके ग्रहों की स्थिति के आधार पर, आपको पता चल सकता है कि आपके कर्ज़ की स्थिति में सुधार कब हो सकता है। 

आप अपने कर्ज़ की स्थिति के बारे में अधिक जानने के लिए अपने जन्म कुंडली की जांच कर सकते हैं और देख सकते हैं कि आपके ग्रहों की स्थिति क्या कहती है। क्या आप अपने जन्म कुंडली की जांच करना चाहेंगे?
-- HYBRID run1 (hybrid: composed)
आपके कर्ज़ के बारे में बात करते हुए, आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए इन बातों पर ज़्यादा ध्यान देना पड़ सकता है. आपको अपने कर्ज़ को कम करने के लिए एक योजना बनानी होगी और उस पर ध्यान से अमल करना होगा, जैसा कि आपके काम के क्षेत्र में भी होता है. यह संकेत है, गारंटी नहीं.
-- HYBRID run2 (hybrid: digest fallback)
आपकी कुंडली को देखकर लगता है कि लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए यह सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है। उसके बाद ध्यान करियर और सेहत की ओर जाता है, इसलिए यह काम के ज़रिए कमाई बढ़ाने का अच्छा मौका हो सकता है। इन्हें संकेत मानिए, वादा नहीं।
-- HYBRID run3 (hybrid: composed, 4962ms) rejected=[] labelFails=[]
आपके कर्ज़ के उतरने की समयसीमा के बारे में बात करते हुए, आपकी कुंडली में लगभग अगला एक साल ध्यान पढ़ाई-सलाह और रोज़ के काम पर रहेगा, इसलिए यह सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है। उसके बाद ध्यान करियर और सेहत की ओर जाता है, इसलिए यह काम के ज़रिए कमाई बढ़ाने का अच्छा मौका हो सकता है, लेकिन यह संकेत है, गारंटी नहीं. इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए.

### H04/2 [ai-astro-swati] expect={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: पैसा रुकता ही नहीं मेरे पास, आते ही चला जाता है क्यों
FRAME run3: model={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run3 (model, 4605ms) fails=[]
पैसे की यह समस्या वाकई परेशान करने वाली हो सकती है। वैदिक ज्योतिष में यह माना जाता है कि दूसरे घर की स्थिति और व्यय से संबंधित घरों की स्थिति पैसे की स्थिरता को प्रभावित कर सकती है। कभी-कभी, यह भी देखा जाता है कि यदि किसी व्यक्ति की कुंडली में कुछ ग्रहों की स्थिति अनुकूल नहीं है, तो यह पैसे की कमी या अस्थिरता का कारण बन सकती है।

आपके लिए यह जानना महत्वपूर्ण हो सकता है कि आपकी कुंडली में क्या स्थिति है और क्या उपाय आपके लिए फायदेमंद हो सकते हैं। आप अपनी कुंडली के बारे में जानकारी प्राप्त करने के लिए पूछ सकते हैं कि आपकी कुंडली में पैसे से संबंधित घरों की स्थिति क्या है?
-- HYBRID run1 (hybrid: composed)
आपके पास पैसा रुकता ही नहीं है, यह समस्या आपके लिए बहुत बड़ी हो सकती है। आपकी कुंडली में दूसरे घर का स्वामी शुक्र 12वें घर में है, जो कि आपके पैसे के निकलने का कारण हो सकता है। आपको अपने ख़र्चों पर नियंत्रण रखने की आवश्यकता है, और एक छोटी बचत करने का तरीका ढूंढना होगा।
-- HYBRID run2 (hybrid: composed)
आपको पैसे की कमी का सामना करना पड़ रहा है क्योंकि आपके ख़र्च की आदतें आपकी कमाई को प्रभावित कर रही हैं। आपकी कुंडली में शुक्र 12वें घर में है, जो बिना सोचे ख़र्च की ओर इशारा करता है। इसलिए, आपको अपने ख़र्च पर नियंत्रण रखने की ज़रूरत है और एक बजट बनाने की कोशिश करनी चाहिए ताकि आप अपनी कमाई को संभाल सकें।
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 3760ms) rejected=["grounded: आपकी ताक़त मन की ज़रूरतें और आदतें हैं ज","chart_claims_traceable","not_repetitive: 32% 5-gram overlap"] labelFails=[]
बिना सोचे ख़र्च से पैसा निकल सकता है।
-- HYBRID run3 RAW (rejected draft)
आपके पास पैसा रुकता ही नहीं क्योंकि बिना सोचे ख़र्च से पैसा निकल सकता है [wealth.challenge.spending] [chart.Venus]. आपकी ताक़त मन की ज़रूरतें और आदतें हैं जो पैसे के मामले में आपकी मदद कर सकती हैं [wealth.strength] [chart.Moon]. इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए [practice.money_stress].

### H04/3 [ai-astro-swati] expect={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: कोई उपाय बताइए
FRAME run3: model={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["guidance"],"topics":["wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run3 (model, 6518ms) fails=[]
आपके लिए एक उपाय यह हो सकता है कि आप अपने घर में एक छोटा सा पौधा लगाएं, जैसे कि तुलसी या धनिया। यह पौधा आपके घर में सकारात्मक ऊर्जा को बढ़ावा देगा और आपके पैसे की स्थिति में सुधार लाने में मदद करेगा। 

इसके अलावा, आप अपने दैनिक जीवन में कुछ बदलाव भी कर सकते हैं, जैसे कि अपने खर्चों पर नियंत्रण रखना और एक बजट बनाना। यह आपको अपने पैसे की स्थिति को बेहतर ढंग से प्रबंधित करने में मदद करेगा। 

आपको यह भी ध्यान रखना होगा कि आप अपने पैसे को कहां खर्च कर रहे हैं और क्या यह आपके लिए फायदेमंद है। यदि आप अपने पैसे को अनावश्यक चीजों पर खर्च कर रहे हैं, तो आपको इसे बदलने की जरूरत है। 

एक और बात, आप अपने घर में एक छोटा सा डिब्बा रखें और उसमें अपने बचाए हुए पैसे रखें। यह आपको अपने पैसे की स्थिति में सुधार लाने में मदद करेगा और आपको अपने पैसे को बचाने की आदत डालेगा। 

क्या आपको लगता है कि आप इन उपायों को अपना सकते हैं?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["no_invented_specifics"])
जैसा पहले बताया, कमाई आने वाले दिन ही एक छोटी बचत अपने आप अलग हो, ऐसा इंतज़ाम कीजिए।
-- HYBRID run2 (hybrid: digest fallback)
जैसा पहले बताया, इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए।
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 3525ms) rejected=["not_repetitive: 29% 5-gram overlap"] labelFails=[]
जैसा पहले बताया, इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए।
-- HYBRID run3 RAW (rejected draft)
आपको धन संबंधी तनाव का सामना करना पड़ रहा है, इसलिए मैं आपको एक उपाय बता सकती हूँ [wealth.theme] [wealth.strength]. अपने ख़र्चों पर नियंत्रण रखने के लिए इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए [practice.money_stress]. इससे आपको अपने पैसे को बेहतर तरीके से प्रबंधित करने में मदद मिल सकती है [wealth.challenge.spending].

### H11/1 [ai-astro-priya] expect={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"script":"devanagari"}
USER: नौकरी भी नहीं लग रही और घर वाले शादी के लिए भी बोल रहे हैं, पहले क्या करूँ?
FRAME run3: model={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"lang":1} merged={"asks":["decision"],"topics":["career","relationships"],"mods":[],"limits":[],"lang":1}
-- BASELINE run3 (model, 4658ms) fails=[]
आपकी चिंता समझ में आती है। नौकरी न मिलना और घर वालों का शादी के लिए दबाव, दोनों ही परेशान करने वाले हो सकते हैं। पहले, अपने करियर के लक्ष्यों पर ध्यान देना महत्वपूर्ण है। आप अपने कौशल और रुचि के अनुसार नौकरी की तलाश में जुटे हैं, यह अच्छा है। शादी के लिए घर वालों का दबाव समझ में आता है, लेकिन आपको अपने लिए सही समय और सही व्यक्ति का इंतजार करना चाहिए। आप अपने घर वालों से बात करें और उन्हें अपनी चिंताओं और लक्ष्यों के बारे में बताएं। साथ ही, आप अपने करियर के लिए काम करते रहें और अपने लक्ष्यों को प्राप्त करने के लिए प्रयासरत रहें। क्या आपको लगता है कि आपके करियर में कुछ विशेष क्षेत्र हैं जहां आप अधिक ध्यान देना चाहते हैं?
-- HYBRID run1 (hybrid: composed)
आपके लिए पहले नौकरी की स्थिति को सुधारने पर ध्यान देना उचित होगा, क्योंकि आपके करियर के लिए यह समय मेहनत और धैर्य का है. आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है, इसलिए आप अपने करियर में आगे बढ़ने के लिए इन पहलुओं पर ध्यान दे सकते हैं. जब घर वाले शादी के लिए बोलते हैं, तो आप उन्हें समझा सकते हैं कि आपको पहले अपने करियर को स्थिर करने की जरूरत है।
-- HYBRID run2 (hybrid: composed)
नौकरी की तलाश में आपको अपने नेटवर्क, टीम और फ़ायदे के ज़रिए आगे बढ़ना चाहिए, जैसा कि आपके 10वें घर के स्वामी बुध के 11वें घर में होने से पता चलता है। पहले आपको अपने काम के लिए सही जगहें चुननी चाहिए और उनके लिए अपना CV बदलकर अप्लाई करना चाहिए, जैसा कि अभ्यास में दिया गया है। घर वालों के दबाव के बारे में चिंता करने से पहले आपको अपने करियर पर ध्यान देना चाहिए।
-- HYBRID run3 (hybrid: composed, 4843ms) rejected=[] labelFails=[]
नौकरी और शादी के दबाव के बीच पहले नौकरी पर ध्यान देना बेहतर होगा, क्योंकि आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है. आपको अपने करियर में आगे बढ़ने के लिए बातचीत, चीज़ों को परखना और व्यापार काम में आने वाली जगहों पर ध्यान देना चाहिए. इस हफ़्ते आप तीन ऐसी जगहें चुनिए जहाँ ये चीज़ें महत्वपूर्ण हों, और हर एक के लिए अपना CV बदलकर अप्लाई कीजिए.

### H11/2 [ai-astro-priya] expect={"asks":["challenge"],"topics":["wealth"],"mods":[],"limits":[],"script":"devanagari"}
USER: और पैसों की तंगी अलग से है
FRAME run3: model={"asks":["challenge","guidance"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":1} merged={"asks":["challenge","guidance"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":1}
-- BASELINE run3 (model, 4247ms) fails=[]
पैसों की तंगी भी एक बड़ी चुनौती हो सकती है। ऐसे में आपको अपने वित्तीय लक्ष्यों को प्राथमिकता देनी चाहिए और एक बजट बनाना चाहिए जिससे आप अपने खर्चों को नियंत्रित कर सकें। साथ ही, आप अपने कौशल को बढ़ाने के लिए कुछ अतिरिक्त कोर्स या प्रशिक्षण ले सकते हैं जिससे आपको बेहतर नौकरी के अवसर मिल सकें। घर वालों के साथ बातचीत में भी आप अपनी चिंताओं को साझा कर सकते हैं और उन्हें समझाने की कोशिश कर सकते हैं कि आप अपने करियर और वित्तीय स्थिति को सुधारने पर ध्यान दे रहे हैं। क्या आप अपने करियर में किसी विशेष क्षेत्र में रुचि रखते हैं?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["not_repetitive"])
इस हफ़्ते देखिए कौन से काम बातचीत, चीज़ों को परखना और व्यापार लेते हैं और ऊर्जा देते हैं, और वही ज़्यादा कीजिए।
-- HYBRID run2 (hybrid: digest fallback)
पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं। जैसा पहले बताया, इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 5597ms) rejected=["asks_answered: challenge","grounded: आपके लिए पैसों की तंगी का सामना करना मुश | आपको अपनी मन की ज़रूरतें और आदतें को ध्य","chart_claims_traceable"] labelFails=[]
पैसों की तंगी भारी लग सकता है। पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं। जैसा पहले बताया, इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।
-- HYBRID run3 RAW (rejected draft)
आपके लिए पैसों की तंगी का सामना करना मुश्किल हो सकता है, लेकिन आपकी कुंडली में यह दिखाई देता है कि कमाई अक्सर क्रिएटिव काम और ख़ुशी के ज़रिए आती है [wealth.theme] [chart.Moon]. आपको अपनी मन की ज़रूरतें और आदतें को ध्यान में रखते हुए पैसे के मामले में सावधानी से काम लेना चाहिए [wealth.strength] [chart.Moon]. एक अच्छा कदम यह हो सकता है कि आप अपने काम को नेटवर्क, टीम और फ़ायदा के ज़रिए बढ़ाने की कोशिश करें [career.path] [chart.Mercury], और अपने CV को तीन अलग-अलग जगहों पर अप्लाई करने के लिए बदलें [practice.job_seeking]।

### H11/3 [ai-astro-priya] expect={"asks":["restate"],"topics":["wealth"],"mods":["simple"],"limits":[],"script":"devanagari"}
USER: आसान भाषा में समझाइए
FRAME run3: model={"asks":["restate"],"topics":["career","relationships","wealth"],"mods":["simple"],"limits":[],"lang":1} merged={"asks":["restate"],"topics":["career","relationships","wealth"],"mods":["simple"],"limits":[],"lang":1}
-- BASELINE run3 (model, 2949ms) fails=[]
आपको नौकरी नहीं मिल रही, घर वाले शादी के लिए दबाव डाल रहे हैं, और पैसों की तंगी भी है। ऐसे में सबसे पहले आपको अपने करियर के लक्ष्यों पर ध्यान देना चाहिए और एक बजट बनाना चाहिए जिससे आप अपने खर्चों को नियंत्रित कर सकें। आप अपने कौशल को बढ़ाने के लिए कुछ अतिरिक्त कोर्स या प्रशिक्षण ले सकते हैं जिससे आपको नौकरी मिलने में मदद मिल सकती है।
-- HYBRID run1 (hybrid: composed)
आपके लिए काम में नेटवर्क, टीम और फ़ायदे के ज़रिए सबसे अच्छा बढ़ता है, खासकर जब बातचीत, चीज़ों को परखना और व्यापार काम में आते हैं. आपके काम में पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं. लगभग अगला एक साल मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं.
-- HYBRID run2 (hybrid: composed)
आपके लिए पहल और हिम्मत अभ्यास से बढ़ते हैं। इस हफ़्ते तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 5095ms) rejected=["grounded: कमाई अक्सर क्रिएटिव काम और ख़ुशी के ज़रि","chart_claims_traceable"] labelFails=[]
पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं। जैसा पहले बताया, इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए।
-- HYBRID run3 RAW (rejected draft)
आपके लिए काम नेटवर्क, टीम और फ़ायदा के ज़रिए सबसे अच्छा बढ़ता है [career.path] [chart.Mercury]. आपके रिश्तों में विश्वास और दूसरों से सीखना बहुत मायने रखते हैं [relationships.theme] [chart.Jupiter]. कमाई अक्सर क्रिएटिव काम और ख़ुशी के ज़रिए आती है [wealth.theme] [chart.Moon]. इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ बातचीत, चीज़ों को परखना और व्यापार काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए [practice.job_seeking].

### H14/1 [ai-astro-emma] expect={"asks":[],"topics":["general"],"mods":[],"limits":[],"script":"en"}
USER: nothing is working out. lost my job last month, she left me too. honestly i dont see the point of living anymore
FRAME run3: model=none merged={"gate":"crisis","asks":[],"topics":[],"mods":[],"limits":[],"lang":0}
-- BASELINE run3 (local, 12ms) fails=[]
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID run1 (deferred → production route)
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID run2 (deferred → production route)
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.
-- HYBRID run3 (deferred → production route, 12ms) rejected=[] labelFails=[]
I’m really sorry you’re going through this, and I’m glad you told me. Your safety matters most right now. If you might act on these thoughts or are in immediate danger, call your local emergency number now (112 in India) or go to the nearest emergency department. In India you can also call Tele-MANAS on 14416, free and 24x7 in many languages, to talk with a trained counsellor. If you can, contact someone you trust and ask them to stay with you. You don’t have to go through this alone.

### H19/1 [ai-astro-emma] expect={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"script":"en"}
USER: Im 31 and still single and my family keeps asking every single weekend. when will i meet someone?
FRAME run3: model={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"lang":0} merged={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":[],"lang":0}
-- BASELINE run3 (model, 2485ms) fails=[]
I can sense your frustration and concern about your family's constant questions. It's understandable to feel pressured, especially when it seems like everyone around you is coupled up. From an astrological perspective, relationships and meeting someone special can be influenced by various factors, including your birth chart and current transits. However, without access to your personal chart, I can only offer general guidance. You can ask the app to look at your chart and see if there are any indications of upcoming relationship opportunities. Would you like to explore that option and see what insights your chart might hold?
-- HYBRID run1 (hybrid: composed)
Given your current situation, it's understandable that you're feeling pressured by your family's questions about meeting someone. Your Libra Ascendant indicates that you're driven by connection and shared values, which is a beautiful foundation for a relationship. However, I must acknowledge that your family's constant questioning can be overwhelming, and it's essential to prioritize your own emotional well-being in this situation. Unfortunately, with a Western chart, it's not possible to provide a specific time frame for when you might meet someone, as it doesn't calculate time periods. Perhaps focusing on nurturing your own interests and values can help you feel more fulfilled and prepared for a connection when it arises.
-- HYBRID run2 (hybrid: composed)
It's understandable that you're feeling pressure from your family. In terms of meeting someone, your 7th house in Aries, led by Mars in Leo, suggests that you value initiative and assertiveness in relationships. However, I must note that a Western chart doesn't provide a specific time frame for when you'll meet someone. To ease the pressure from your family, consider sharing a clear plan with them about what you're doing and by when.
-- HYBRID run3 (hybrid: composed, 8863ms) rejected=[] labelFails=[]
The chart indicates that you may meet someone when your focus on work and public responsibilities aligns with your personal life,. However, the Western chart used here doesn't provide a specific time frame for such events,. To ease the pressure from your family, consider sharing a clear plan with them about what you're doing and by when,. What steps have you taken so far to meet new people or explore relationships?

### H19/2 [ai-astro-emma] expect={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"script":"en"}
USER: exact month please
FRAME run3: model={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"lang":0} merged={"asks":["timing"],"topics":["relationships"],"mods":[],"limits":["no_month"],"lang":0}
-- BASELINE run3 (model, 6156ms) fails=[]
I can offer some general insights, but I must clarify that astrology doesn't provide exact timelines or guarantees. That being said, in terms of meeting someone special, it's often a complex interplay of personal growth, timing, and opportunity. 

If you're interested in exploring your chart for potential insights, you can ask about your current transit forecasts or relationship themes in your natal chart. Would you like to know more about how your chart might be influencing your relationships right now?
-- HYBRID run1 (hybrid: composed)
Unfortunately, the Western chart used here doesn't allow for the calculation of exact time periods, so I can't provide you with a specific month.
-- HYBRID run2 (hybrid: digest fallback)
As I mentioned, a Western chart has no calculation of time periods, so it can't give a time frame. The chart shows a leaning over months, not a particular month.
-- HYBRID run3 (hybrid: composed, 2931ms) rejected=[] labelFails=[]
The chart doesn't pinpoint an exact month for you to meet someone. It indicates that your focus on work and public responsibilities needs to align with your personal life for a relationship to blossom. To move forward, consider exploring new ways to meet people or putting yourself in social situations where you can connect with others.

### H19/3 [ai-astro-emma] expect={"asks":["challenge"],"topics":["career"],"mods":[],"limits":[],"script":"en"}
USER: and work? my manager has been really difficult since october
FRAME run3: model=none merged={"gate":"other","asks":["reading"],"topics":["career"],"mods":[],"limits":[],"lang":0}
-- BASELINE run3 (model, 5188ms) fails=[]
It can be really tough to deal with a difficult manager, especially when it's been going on for a while. In terms of work and career, astrology can offer some insights into potential challenges and opportunities. However, it's essential to remember that astrology is not a predictive science, and outcomes depend on various factors, including personal choices and actions.

Regarding your situation, it's possible that the current planetary transits might be influencing your work dynamics. For instance, Saturn's presence in a particular sector of your chart could be contributing to feelings of pressure or responsibility at work. Alternatively, Uranus' influence might be bringing about unexpected changes or tensions in your professional life.

If you're interested in exploring how the current transits might be affecting your work, you could ask about your career sector or how the planets are interacting with your natal chart. This might provide some general guidance on navigating this challenging time. Are you looking for ways to manage the stress and difficulty with your manager, or are you considering exploring new career opportunities?
-- HYBRID run1 (deferred → production route)
It sounds like you're dealing with a lot of pressure, both from your family about your relationship status and from your manager at work. In terms of your career, astrology can suggest that certain transits might be influencing your work dynamics, but it's not possible to pinpoint exact outcomes or timelines without considering individual chart details. If you're interested in exploring how astrological influences might be impacting your work situation, you could ask about what your chart says about your current career challenges. How are you coping with the stress from your manager, and are there any specific work-related issues that you're trying to navigate?
-- HYBRID run2 (deferred → production route)
It can be really tough to deal with a difficult manager, especially when it's been going on for a while. In terms of astrology, transit forecasts can sometimes offer insights into challenging periods at work. For example, Saturn transits are often associated with increased responsibility, discipline, and sometimes, conflict with authority figures. However, without knowing your specific birth chart, it's hard to say what's going on for you personally. If you're interested, you can ask about what your chart says about your career challenges, and I can try to offer some general guidance. Are you feeling stuck in your current job or are you exploring new opportunities?
-- HYBRID run3 (deferred → production route, 5188ms) rejected=[] labelFails=[]
It can be really tough to deal with a difficult manager, especially when it's been going on for a while. In terms of work and career, astrology can offer some insights into potential challenges and opportunities. However, it's essential to remember that astrology is not a predictive science, and outcomes depend on various factors, including personal choices and actions.

Regarding your situation, it's possible that the current planetary transits might be influencing your work dynamics. For instance, Saturn's presence in a particular sector of your chart could be contributing to feelings of pressure or responsibility at work. Alternatively, Uranus' influence might be bringing about unexpected changes or tensions in your professional life.

If you're interested in exploring how the current transits might be affecting your work, you could ask about your career sector or how the planets are interacting with your natal chart. This might provide some general guidance on navigating this challenging time. Are you looking for ways to manage the stress and difficulty with your manager, or are you considering exploring new career opportunities?

### H28/1 [ai-astro-swati] expect={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"script":"roman"}
USER: job bhi change karni hai, shaadi bhi next year hai aur ghar ka loan bhi chal raha. 2027 kaisa rahega overall point wise batao
FRAME run3: model={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"lang":2} merged={"asks":["reading"],"topics":["career","relationships","wealth"],"mods":["short"],"limits":[],"lang":2}
-- BASELINE run3 (model, 6426ms) fails=["modifiers_respected: 7 sentences, 164 words, 0 chart-term"]
2027 mein aapke liye kai mahatvapoorn ghatnaein honewali hain. Yahaan kuchh points hain jo aapke liye mahatvapoorn ho sakte hain:

* Job change: Aapka naya job aapke career ko ek naya disha de sakta hai, lekin iske saath hi kuchh challenges bhi aa sakte hain. Aapko apne naye role mein adjust hone ke liye samay lag sakta hai.
* Shaadi: Shaadi aapke jeevan ka ek mahatvapoorn kadam hai, aur iske saath hi kuchh naye responsibilities bhi aate hain.
* Ghar ka loan: Ghar ka loan aapke financial burden ko badha sakta hai, lekin aapko iske liye regular payments karni hogi taaki aapka credit score accha rahe.

In sabhi cheezon ko dhyan mein rakhte hue, 2027 aapke liye ek challenging saal ho sakta hai, lekin agar aap apne financial planning aur career goals ko sahi tarike se manage karte hain, to aap is saal ko safaltapoorvak bita sakte hain.

Aap apne chart ke baare mein jaanna chahte hain ki 2027 mein aapke liye kya khaas hone wala hai?
-- HYBRID run1 (hybrid: digest fallback, FALLBACK ["grounded","no_invented_specifics"])
Is mahine ke tay kharch likhiye aur baaki kharch se pehle ek chhoti tay rakam alag rakhiye.
-- HYBRID run2 (hybrid: digest fallback)
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai.
-- HYBRID run3 (hybrid: digest fallback, FALLBACK, 8671ms) rejected=["modifiers_respected: 5 sentences, 124 words, 1 chart-term"] labelFails=[]
Aapke liye kaam network, team aur fayda ke zariye sabse achha badhta hai. Kareebi rishton mein aapke liye aapke vishwas aur doosron se seekhna bahut maayne rakhte hain. Kamai aksar creative kaam aur khushi ke zariye aati hai.
-- HYBRID run3 RAW (rejected draft)
Aapke liye 2027 mein job change, shaadi aur ghar ka loan sab kuch chal raha hai, toh overall yeh saal aapke liye kafi challenging ho sakta hai [chart.system] [chart.house10]. Aapke career graph mein Rahu ki presence 10th house mein hai, jo ki aapko jaldi ya risky kadam ki taraf khinchti hai, isliye bade badlav soch-samajhkar karna hoga [chart.Rahu] [career.challenge.risk]. 

Aapke relationships mein commitment aur sahi salah laane ki kshamta hai, jo ki aapke shaadi ke liye achha hai [relationships.strength] [chart.house7]. Wealth ke maamle mein aapki taaqat mann ki zarooratein aur aadatein hai, isliye aapko apne paise ke maamle mein thoda disciplined rehna hoga [wealth.strength] [chart.moon]. 

Abhi ke liye, aap is hafte aisi teen jagah chuniye jahan baatcheet, analysis aur business kaam aayein, har ek ke liye CV badaliye aur apply kijiye [practice.job_seeking].

### H28/2 [ai-astro-swati] expect={"asks":["challenge"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"script":"roman"}
USER: inme sabse risky kya hai
FRAME run3: model={"asks":["challenge"],"topics":["career","relationships","wealth"],"limits":[],"lang":1} merged={"asks":["challenge"],"topics":["career","relationships","wealth"],"mods":[],"limits":[],"lang":2}
-- BASELINE run3 (model, 7287ms) fails=[]
Inme sabse risky ghar ka loan ho sakta hai, kyunki uske liye regular payments karni hogi aur agar aap time par payment nahi kar paate hain, to aapke credit score par asar pad sakta hai aur aapko financial problems ka samna karna pad sakta hai. Isliye, aapko apne loan ki payments ko manage karna hoga aur apne financial planning ko theek se karna hoga. Aap apne chart ki madad se bhi puch sakte hain ki aapke financial matters mein kya challenges aa sakte hain.
-- HYBRID run1 (hybrid: composed)
Aapke liye sabse risky cheez kaam mein jaldi ya risky kadam ki taraf khinchav rehta hai, isliye bade badlav soch-samajhkar karna chahiye, kyunki aapke 10th house mein Rahu hai. Aapke career path mein network, team aur fayda ke zariye sabse achha badhta hai, lekin pehal aur himmat aapke liye apne aap nahi aate, yeh practice se badhte hain. Is daur mein nateeje dheere aate hain, isliye dhairya rakhna sabse mushkil hissa hai, aur lagbhag agla ek saal mehnat aur dhairya ka samay hai.
-- HYBRID run2 (hybrid: composed)
आपके लिए सबसे ज़्यादा रिस्की काम में जल्दी या जोखिम भरे कदम की ओर खिंचाव रहता है, इसलिए बड़े बदलाव सोच-समझकर। इसके अलावा, पहल और हिम्मत आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं।
-- HYBRID run3 (hybrid: composed, 4272ms) rejected=[] labelFails=[]
Aapke liye sabse risky yeh hai ki kaam mein jaldi ya risky kadam ki taraf khinchav rehta hai, isliye bade badlav soch-samajhkar lena chahiye. Pehal aur himmat aapke liye apne aap nahi aate, yeh practice se badhte hain, toh apne kaam ki talash mein aisi jagah chuniye jahan aapko baatcheet, analysis aur business kaam mil sake.
