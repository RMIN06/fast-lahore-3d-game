// What the two commentators say. Both are invented: Edward speaks English,
// Zubair Urdu. `text` is what stands on the screen (Urdu in Roman letters, the
// way students write it), `script` the same words in Devanagari, which the voice
// reads best. The recordings are made from this list (scripts/commentary-lines.mjs
// and build-commentary.py); the id of a line is its place.
//
// A line about a shot ends in dots: the voice stays up, and what comes of the
// shot follows in the same breath.

export type Tongue = 'en' | 'ur';
export const NAMES: Record<Tongue, string> = { en: 'Edward', ur: 'Zubair' };

export interface Line {
  text: string;
  script?: string;
}
const en = (...list: string[]): Line[] => list.map((text) => ({ text }));
const ur = (...list: [text: string, script: string][]): Line[] =>
  list.map(([text, script]) => ({ text, script }));

const EN = {
  intro: en(
    'Good evening from the FAST ground in Lahore! Full house, lovely night, and we have got a game of cricket for you.',
    'Hello and welcome to FAST Lahore! Here come the players, and just listen to that reception!',
  ),
  'intro+': en(
    'It looks a belter of a pitch to me. There are runs out there, if you are brave enough.',
  ),
  toss: en(
    'Good to see that. The captains greet each other, and up goes the coin.',
  ),
  start: en(
    "Right then, the field is set, the umpire is happy. Let's play!",
    'Everybody is ready. Here comes the first ball!',
  ),
  over: en(
    "And that's the end of the over.",
    "That's over. A chance for everybody to catch their breath.",
  ),
  lastover: en(
    'So, it all comes down to this. The last over!',
    'Here we go then. Six balls to settle it!',
  ),
  lastball: en('One ball left! Can you believe it? One ball!'),
  near: en('They can almost touch it now. One good hit will do it.'),
  tight: en(
    'The rate is climbing. Somebody has got to take a risk here.',
    'They need a big one, and they need it soon.',
  ),
  easy: en('No panic needed. Knock it around, and this one is theirs.'),
  fast: en(
    'That was properly quick, that one.',
    'Real pace there. He hardly saw it.',
  ),
  swing: en(
    'Look at that shape. It went away from him at the very last moment.',
  ),
  offspin: en('Nice bit of off spin, and it gripped.'),
  legspin: en('Beautiful leg break. That turned a mile!'),
  yorker: en(
    "What a yorker! Right in the blockhole. You just can't hit those.",
    'Straight at his toes! That is so hard to play.',
  ),
  bouncer: en(
    "Ooh, that's a nasty one! Short, and it flew at him.",
    "He gave him the bouncer, and he didn't fancy it at all.",
  ),
  slower: en(
    "Oh, that's clever. All the arm speed, none of the pace.",
    'The slower ball, and he was through it far too early.',
  ),
  googly: en("It's the googly! He picked the wrong one, completely."),
  drive: en('Drives...', 'Driven, hard...', 'Lovely drive...'),
  cut: en('Cuts...', 'Cracked away square...'),
  pull: en('Pulls it...', 'Swivels and pulls...'),
  sweep: en('Down on one knee, sweeps...'),
  glance: en('Just helps it on its way...'),
  block: en('Solid. Straight bat, no nonsense.', 'Keeps it out.'),
  high: en(
    "Goes for it! It's up in the air...",
    'Oh, he has got hold of that...',
    "That's high, that's very high...",
  ),
  dot: en(
    'Straight to the fielder. No run.',
    'Nothing doing there.',
    "Can't get it away.",
  ),
  'dot+': en(
    "That's good, tight bowling. You have got to respect that.",
    'He is getting stuck here. Just knock it into the gap and run!',
  ),
  one: en(
    'Just the one.',
    'They will take a single.',
    'Good running. One more to the total.',
  ),
  two: en(
    'They come back for a second! Good, sharp running.',
    "Two more. That's well judged.",
  ),
  three: en('They are going to get three! Brilliant running!'),
  four: en(
    "And that's four! No stopping that!",
    'Finds the gap, and it races away for four!',
    "That's in the gap, that's four runs! What a shot!",
    'Four! He has absolutely creamed that!',
    'Away it goes, to the rope! Four more!',
  ),
  'four+': en(
    "You don't have to hit it hard when you time it like that.",
    "That's just gorgeous. I could watch that all day.",
    "He saw that early. That's the key.",
  ),
  six: en(
    "That's gone! That is gone all the way! Six!",
    'Oh, that is massive! Into the trees! Six runs!',
    'Six! What a strike! What a strike!',
    "It's up, it's still going, it's out of here! Six!",
  ),
  'six+': en(
    "I don't think we are getting that ball back!",
    "That's clean. That is as clean as you will ever see it.",
    'The bowler can only stand and watch.',
  ),
  bowled: en(
    'Bowled him! Knocked him over! The stumps are everywhere!',
    "Through the gate, and he's gone! Clean bowled!",
  ),
  caught: en(
    "He's under it... and he takes it! That's out!",
    'In the air... taken! What a catch!',
  ),
  lbw: en("Big shout... and up goes the finger! He's got him, leg before!"),
  runout: en("He's short! He is miles short! Run out!"),
  'wicket+': en(
    'That could be the moment that turns this match.',
    "He'll be so disappointed with that. A long walk back.",
    "Look at the bowler's face! That means everything.",
  ),
  beaten: en(
    'Ooh! Past the outside edge! How did that miss?',
    'Beaten all ends up!',
    'Swing and a miss!',
  ),
  edge: en('Edged...', 'Gets a thick edge on it...'),
  dropped: en("He's put it down! Oh no! That could cost them the match!"),
  noball: en('No-ball! And that means a free hit. Swing away!'),
  wide: en("Wide called. That's a gift."),
  saved: en("But it's a free hit, he can't be out! What a let-off!"),
  break: en(
    "And that's the innings done. We have got a proper chase on our hands.",
  ),
  won: en(
    "They've done it! What a win! Just look at those celebrations!",
    "That's it, that's the match! What a performance!",
  ),
  lost: en("It's all over. They gave it everything, but not today."),
  tie: en("It's a tie! Would you believe it? Nobody can split these two!"),
  'end+': en('What a game of cricket. Thank you for watching, good night.'),
  'by-Danial': en('Danial has the ball now, and he is quick.'),
  'by-Rafay': en("Rafay to bowl. He'll give you nothing for free."),
  'by-Shayan': en("Here's Shayan. Watch it swing."),
  'by-Moiz': en('Moiz comes on. Leg spin, and plenty of tricks.'),
  'in-Taimoor': en('Taimoor on strike. He loves to drive.'),
  'in-Sarim': en('In comes Sarim, so quick between the wickets.'),
  'in-Zohaib': en('Zohaib is in, and he only knows one way to play!'),
  'in-Haris': en("Haris now. Give him room, and he'll cut you all day."),
  'in-Fahad': en('Here is Fahad. Straight, high, and a long way.'),
  'in-Ahsan': en("Ahsan, the last man. It's all on him."),
} satisfies Record<string, readonly Line[]>;

/**
 * When something is said. A slot that ends in `+` is the answer of the second
 * man; `by-` a bowler who begins, `in-` a batter of theirs who comes in.
 */
export type Slot = keyof typeof EN;

const UR = {
  intro: ur(
    [
      'Assalam o alaikum! FAST Lahore ke maidan se Zubair aap ke saath, aur tamashaiyon ka josh dekhne wala hai!',
      'अस्सलाम अलैकुम! फ़ास्ट लाहौर के मैदान से ज़ुबैर आपके साथ, और तमाशाइयों का जोश देखने वाला है!',
    ],
    [
      'Khush aamdeed nazreen! Dono teamein maidan mein utar rahi hain, aur mahaul bilkul garam hai!',
      'ख़ुश आमदीद नाज़रीन! दोनों टीमें मैदान में उतर रही हैं, और माहौल बिल्कुल गरम है!',
    ],
  ),
  'intro+': ur([
    'Pitch dekh kar lagta hai aaj runs ki barsaat hogi!',
    'पिच देख कर लगता है, आज रनों की बरसात होगी!',
  ]),
  toss: ur([
    'Dono kaptaan aamne saamne, aur sikka hawa mein!',
    'दोनों कप्तान आमने सामने, और सिक्का हवा में!',
  ]),
  start: ur(
    [
      'Field set hai, umpire ka ishara ho gaya. Khel shuru!',
      'फ़ील्ड सेट है, अम्पायर का इशारा हो गया। खेल शुरू!',
    ],
    [
      'Sab tayyar, aur yeh match ki pehli gend!',
      'सब तैयार, और ये मैच की पहली गेंद!',
    ],
  ),
  over: ur(
    ['Aur isi ke saath over mukammal.', 'और इसी के साथ ओवर मुकम्मल।'],
    ['Over khatam. Zara saans le lein!', 'ओवर ख़त्म। ज़रा साँस ले लें!'],
  ),
  lastover: ur(
    [
      'Aur ab aakhri over! Dil thaam ke baithiye!',
      'और अब आख़िरी ओवर! दिल थाम के बैठिए!',
    ],
    [
      'Sirf chhay gendein, aur faisla ho jayega!',
      'सिर्फ़ छह गेंदें, और फ़ैसला हो जाएगा!',
    ],
  ),
  lastball: ur([
    'Aakhri gend! Sirf aur sirf ek gend baqi hai!',
    'आख़िरी गेंद! सिर्फ़ और सिर्फ़ एक गेंद बाक़ी है!',
  ]),
  near: ur([
    'Manzil saamne hai! Bas ek achi hit chahiye!',
    'मंज़िल सामने है! बस एक अच्छी हिट चाहिए!',
  ]),
  tight: ur(
    [
      'Run rate barhta ja raha hai, ab khatra to mol lena parega!',
      'रन रेट बढ़ता जा रहा है, अब ख़तरा तो मोल लेना पड़ेगा!',
    ],
    [
      'Ab ek bara shot chahiye, aur jaldi chahiye!',
      'अब एक बड़ा शॉट चाहिए, और जल्दी चाहिए!',
    ],
  ),
  easy: ur([
    'Koi jaldi nahi. Aaram se khelein, match haath mein hai.',
    'कोई जल्दी नहीं। आराम से खेलें, मैच हाथ में है।',
  ]),
  fast: ur(
    [
      'Kya raftaar thi! Balle baaz ko sambhalne ka mauqa hi nahi mila.',
      'क्या रफ़्तार थी! बल्लेबाज़ को सँभलने का मौक़ा ही नहीं मिला।',
    ],
    ['Bohat tez gend thi yeh!', 'बहुत तेज़ गेंद थी ये!'],
  ),
  swing: ur([
    'Hawa mein lehrai aur bahar nikal gayi! Kamaal ki swing!',
    'हवा में लहराई और बाहर निकल गई! कमाल की स्विंग!',
  ]),
  offspin: ur([
    'Off spin, aur gend andar ki taraf ghoomi.',
    'ऑफ़ स्पिन, और गेंद अंदर की तरफ़ घूमी।',
  ]),
  legspin: ur([
    'Leg spin! Dekhiye kitna ghoomi hai yeh gend!',
    'लेग स्पिन! देखिए कितना घूमी है ये गेंद!',
  ]),
  yorker: ur(
    [
      'Yorker! Seedhi pairon mein! Is ka koi jawab nahi!',
      'यॉर्कर! सीधी पैरों में! इसका कोई जवाब नहीं!',
    ],
    ['Kya nishana hai! Bilkul jarr mein!', 'क्या निशाना है! बिल्कुल जड़ में!'],
  ),
  bouncer: ur(
    [
      'Bouncer! Sar ke bilkul paas se guzri!',
      'बाउंसर! सर के बिल्कुल पास से गुज़री!',
    ],
    [
      'Khatarnaak gend! Balle baaz hil ke reh gaya!',
      'ख़तरनाक गेंद! बल्लेबाज़ हिल के रह गया!',
    ],
  ),
  slower: ur([
    'Slower ball! Bohat chalaki se dhoka diya!',
    'स्लोअर बॉल! बहुत चालाकी से धोका दिया!',
  ]),
  googly: ur([
    'Googly! Samajh hi nahi aayi ke kahan ja rahi hai!',
    'गूगली! समझ ही नहीं आई कि कहाँ जा रही है!',
  ]),
  drive: ur(
    ['Drive kiya...', 'ड्राइव किया...'],
    ['Aur yeh khoobsurat drive...', 'और ये ख़ूबसूरत ड्राइव...'],
  ),
  cut: ur(['Cut kiya...', 'कट किया...']),
  pull: ur(
    ['Pull kiya...', 'पुल किया...'],
    ['Zor se ghumaya...', 'ज़ोर से घुमाया...'],
  ),
  sweep: ur(['Ghutne par baith ke sweep...', 'घुटने पर बैठ के स्वीप...']),
  glance: ur(['Halke haath se khela...', 'हल्के हाथ से खेला...']),
  block: ur(
    ['Seedhe balle se rok liya.', 'सीधे बल्ले से रोक लिया।'],
    ['Mazboot difaa!', 'मज़बूत दिफ़ा!'],
  ),
  high: ur(
    ['Uthaa ke maara! Gend hawa mein...', 'उठा के मारा! गेंद हवा में...'],
    ['Bohat ooncha! Bohat ooncha...', 'बहुत ऊँचा! बहुत ऊँचा...'],
    ['Yeh khela bara shot...', 'ये खेला बड़ा शॉट...'],
  ),
  dot: ur(
    [
      'Seedha fielder ke haath mein. Koi run nahi.',
      'सीधा फ़ील्डर के हाथ में। कोई रन नहीं।',
    ],
    ['Is par kuch nahi mila.', 'इस पर कुछ नहीं मिला।'],
    ['Koi run nahi.', 'कोई रन नहीं।'],
  ),
  'dot+': ur(
    [
      'Bohat umda bowling! Haath kholne ka mauqa hi nahi de raha.',
      'बहुत उम्दा बॉलिंग! हाथ खोलने का मौक़ा ही नहीं दे रहा।',
    ],
    [
      'Aisi gend par single lena seekhna hoga!',
      'ऐसी गेंद पर सिंगल लेना सीखना होगा!',
    ],
  ),
  one: ur(
    ['Aur ek run.', 'और एक रन।'],
    ['Tezi se daure, ek run mukammal.', 'तेज़ी से दौड़े, एक रन मुकम्मल।'],
    ['Aaram se ek run.', 'आराम से एक रन।'],
  ),
  two: ur(
    ['Doosra bhi le liya! Kya tezi hai!', 'दूसरा भी ले लिया! क्या तेज़ी है!'],
    ['Do run! Bohat achi daur.', 'दो रन! बहुत अच्छी दौड़।'],
  ),
  three: ur([
    'Teen run! Kya daur lagayi hai dono ne!',
    'तीन रन! क्या दौड़ लगाई है दोनों ने!',
  ]),
  four: ur(
    [
      'Aur yeh chauka! Kya shaandaar shot hai!',
      'और ये चौका! क्या शानदार शॉट है!',
    ],
    [
      'Gap mil gaya! Gend boundary ke bahar! Chaar run!',
      'गैप मिल गया! गेंद बाउंड्री के बाहर! चार रन!',
    ],
    [
      'Fielder dekhta reh gaya! Zabardast chauka!',
      'फ़ील्डर देखता रह गया! ज़बरदस्त चौका!',
    ],
    ['Goli ki tarah nikli gend! Chaar run!', 'गोली की तरह निकली गेंद! चार रन!'],
  ),
  'four+': ur(
    [
      'Taaqat nahi, sirf timing! Yahi hai asal khoobsurti!',
      'ताक़त नहीं, सिर्फ़ टाइमिंग! यही है असल ख़ूबसूरती!',
    ],
    [
      'Aisa shot roz roz dekhne ko nahi milta!',
      'ऐसा शॉट रोज़ रोज़ देखने को नहीं मिलता!',
    ],
    ['Wah wah wah! Dil khush kar diya!', 'वाह वाह वाह! दिल ख़ुश कर दिया!'],
  ),
  six: ur(
    [
      'Aur yeh gaya! Boundary ke bahar! Chhakka!',
      'और ये गया! बाउंड्री के बाहर! छक्का!',
    ],
    [
      'Chhakka! Kya zabardast chhakka maara hai!',
      'छक्का! क्या ज़बरदस्त छक्का मारा है!',
    ],
    ['Bohat lamba! Bohat bara! Chhay run!', 'बहुत लम्बा! बहुत बड़ा! छह रन!'],
    [
      'Gend gayi darakhton mein! Chhakka! Maza aa gaya!',
      'गेंद गई दरख़्तों में! छक्का! मज़ा आ गया!',
    ],
  ),
  'six+': ur(
    ['Koi jaaye aur gend dhoond ke laaye!', 'कोई जाए और गेंद ढूँढ के लाए!'],
    [
      'Bowler ka chehra dekhiye! Yaqeen nahi aa raha!',
      'बॉलर का चेहरा देखिए! यक़ीन नहीं आ रहा!',
    ],
    ['Is ko kehte hain asal taaqat!', 'इसको कहते हैं असल ताक़त!'],
  ),
  bowled: ur(
    [
      'Bowled! Uraa ke rakh di wickets! Kya gend thi!',
      'बोल्ड! उड़ा के रख दीं विकेटें! क्या गेंद थी!',
    ],
    ['Danda ukhaar diya! Clean bowled!', 'डंडा उखाड़ दिया! क्लीन बोल्ड!'],
  ),
  caught: ur(
    [
      'Fielder neeche... aur pakar liya! Out!',
      'फ़ील्डर नीचे... और पकड़ लिया! आउट!',
    ],
    [
      'Catch! Kya zabardast catch hai! Jaana parega!',
      'कैच! क्या ज़बरदस्त कैच है! जाना पड़ेगा!',
    ],
  ),
  lbw: ur([
    'Zor ki appeal... aur ungli uth gayi! Out!',
    'ज़ोर की अपील... और उँगली उठ गई! आउट!',
  ]),
  runout: ur([
    'Seedha nishana! Aur woh bahar hai! Run out!',
    'सीधा निशाना! और वो बाहर है! रन आउट!',
  ]),
  'wicket+': ur(
    [
      'Yeh wicket match ka rukh badal sakti hai!',
      'ये विकेट मैच का रुख़ बदल सकती है!',
    ],
    [
      'Bohat maayoos hoga woh. Lamba safar hai wapsi ka.',
      'बहुत मायूस होगा वो। लम्बा सफ़र है वापसी का।',
    ],
    ['Dekhiye bowler ki khushi!', 'देखिए बॉलर की ख़ुशी!'],
  ),
  beaten: ur(
    [
      'Beat ho gaye! Balle ke bilkul paas se nikli!',
      'बीट हो गए! बल्ले के बिल्कुल पास से निकली!',
    ],
    ['Oho! Baal baal bache!', 'ओहो! बाल बाल बचे!'],
    ['Ghumaya, magar kuch nahi laga!', 'घुमाया, मगर कुछ नहीं लगा!'],
  ),
  edge: ur(['Kinara laga...', 'किनारा लगा...']),
  dropped: ur([
    'Catch chhoot gaya! Ohoho! Yeh bohat mehnga par sakta hai!',
    'कैच छूट गया! ओहो हो! ये बहुत महँगा पड़ सकता है!',
  ]),
  noball: ur([
    'No ball! Aur ab free hit! Khul ke maarein!',
    'नो बॉल! और अब फ़्री हिट! खुल के मारें!',
  ]),
  wide: ur(['Wide! Ek run tohfe mein.', 'वाइड! एक रन तोहफ़े में।']),
  saved: ur([
    'Magar free hit hai! Bach gaye, bach gaye!',
    'मगर फ़्री हिट है! बच गए, बच गए!',
  ]),
  break: ur([
    'Innings khatam! Ab asal imtihaan shuru hoga!',
    'इनिंग्स ख़त्म! अब असल इम्तिहान शुरू होगा!',
  ]),
  won: ur(
    ['Jeet gaye! Jeet gaye! Kya match tha!', 'जीत गए! जीत गए! क्या मैच था!'],
    [
      'Aur yeh match apne naam kar liya! Mubarak ho!',
      'और ये मैच अपने नाम कर लिया! मुबारक हो!',
    ],
  ),
  lost: ur([
    'Match khatam. Jaan laga di, magar aaj qismat saath nahi thi.',
    'मैच ख़त्म। जान लगा दी, मगर आज क़िस्मत साथ नहीं थी।',
  ]),
  tie: ur([
    'Match barabar! Yaqeen nahi aata! Barabar!',
    'मैच बराबर! यक़ीन नहीं आता! बराबर!',
  ]),
  'end+': ur([
    'Yaadgaar match tha. Apna khayal rakhiye, Allah Hafiz!',
    'यादगार मैच था। अपना ख़याल रखिए, अल्लाह हाफ़िज़!',
  ]),
  'by-Danial': ur([
    'Danial gend ke saath, aur raftaar in ki pehchaan hai.',
    'दानियाल गेंद के साथ, और रफ़्तार इनकी पहचान है।',
  ]),
  'by-Rafay': ur([
    'Ab Rafay aaye hain, apni off spin ke saath.',
    'अब राफ़े आए हैं, अपनी ऑफ़ स्पिन के साथ।',
  ]),
  'by-Shayan': ur([
    'Shayan aa rahe hain. In ki swing se bach ke!',
    'शायान आ रहे हैं। इनकी स्विंग से बच के!',
  ]),
  'by-Moiz': ur([
    'Ab Moiz ki baari. Leg spin aur googly ke ustaad!',
    'अब मोइज़ की बारी। लेग स्पिन और गूगली के उस्ताद!',
  ]),
  'in-Taimoor': ur([
    'Saamne Taimoor hain. Drive in ka pasandeeda shot hai.',
    'सामने तैमूर हैं। ड्राइव इनका पसंदीदा शॉट है।',
  ]),
  'in-Sarim': ur([
    'Sarim aaye hain. Bijli ki tarah daurte hain!',
    'सारिम आए हैं। बिजली की तरह दौड़ते हैं!',
  ]),
  'in-Zohaib': ur([
    'Zohaib maidan mein! Yeh rukne wale nahi!',
    'ज़ोहैब मैदान में! ये रुकने वाले नहीं!',
  ]),
  'in-Haris': ur([
    'Ab Haris. In ko jagah di, to cut kar denge!',
    'अब हारिस। इनको जगह दी, तो कट कर देंगे!',
  ]),
  'in-Fahad': ur([
    'Fahad aa gaye! Seedhe aur lambe chhakke maarte hain!',
    'फ़हद आ गए! सीधे और लम्बे छक्के मारते हैं!',
  ]),
  'in-Ahsan': ur([
    'Aakhri balle baaz Ahsan. Ab sab kuch in par hai!',
    'आख़िरी बल्लेबाज़ अहसन। अब सब कुछ इन पर है!',
  ]),
} satisfies Record<Slot, readonly Line[]>;

export const LINES: Record<Tongue, Record<Slot, readonly Line[]>> = {
  en: EN,
  ur: UR,
};

/** What is needed is said in the last over: a whole sentence for every case. */
export const MOST_RUNS = 12,
  MOST_BALLS = 6;
export const canSay = (runs: number, balls: number) =>
  runs >= 1 &&
  balls >= 1 &&
  balls <= MOST_BALLS &&
  runs <= Math.min(MOST_RUNS, balls * 6);
export const needText: Record<Tongue, (runs: number, balls: number) => string> =
  {
    en: (r, b) =>
      b === 1
        ? `${r} needed off the last ball!`
        : `${r} needed from ${b} balls.`,
    ur: (r, b) =>
      b === 1
        ? `Aakhri gend par ${r} run chahiye!`
        : `${b} gendon par ${r} run chahiye.`,
  };
