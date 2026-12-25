// What the two commentators say. Both are invented: Edward speaks English,
// Zubair Urdu. `text` is what stands on the screen (Urdu in Roman letters, the
// way students write it), `script` what the voice reads. The recordings are made
// from this list by scripts/build-commentary.py; the id of a line is its place.

export type Tongue = 'en' | 'ur';
export const NAMES: Record<Tongue, string> = { en: 'Edward', ur: 'Zubair' };

/** When something is said. A slot that ends in `+` is the answer of the second man. */
export type Slot =
  | 'intro'
  | 'intro+'
  | 'toss'
  | 'start'
  | 'over'
  | 'lastover'
  | 'lastball'
  | 'near'
  | 'tight'
  | 'easy'
  | 'fast'
  | 'swing'
  | 'offspin'
  | 'legspin'
  | 'yorker'
  | 'bouncer'
  | 'slower'
  | 'googly'
  | 'drive'
  | 'cut'
  | 'pull'
  | 'sweep'
  | 'glance'
  | 'block'
  | 'high'
  | 'dot'
  | 'dot+'
  | 'one'
  | 'two'
  | 'three'
  | 'four'
  | 'four+'
  | 'six'
  | 'six+'
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'runout'
  | 'wicket+'
  | 'beaten'
  | 'edge'
  | 'dropped'
  | 'noball'
  | 'wide'
  | 'saved'
  | 'break'
  | 'won'
  | 'lost'
  | 'tie'
  | 'end+';

export interface Line {
  text: string;
  script?: string;
}
const en = (...list: string[]): Line[] => list.map((text) => ({ text }));
const ur = (...list: [text: string, script: string][]): Line[] =>
  list.map(([text, script]) => ({ text, script }));

export const LINES: Record<Tongue, Record<Slot, readonly Line[]>> = {
  en: {
    intro: en(
      'Hello from FAST Lahore! What a crowd we have for this one.',
      'Welcome to the FAST cricket ground. The players are on their way out.',
    ),
    'intro+': en('It is a lovely pitch, Zubair. Runs for the brave today.'),
    toss: en('The captains shake hands, and up goes the coin.'),
    start: en(
      'Everybody is in place. Here we go!',
      'The umpire is ready. Let us play!',
    ),
    over: en(
      'That is the end of the over.',
      'End of the over. Time for a new bowler.',
    ),
    lastover: en('This is it, the last over!'),
    lastball: en('One ball to go! Nobody is sitting down now.'),
    near: en('They are so close now. One good shot could do it.'),
    tight: en(
      'They need boundaries from here.',
      'The pressure is building, and the rate is climbing.',
    ),
    easy: en('No need to hurry. Singles will do the job.'),
    fast: en('Good pace on that one.', 'Quick, and right on the money.'),
    swing: en('That one swung away late.', 'Lovely shape through the air.'),
    offspin: en('Off spin, turning in to the batter.'),
    legspin: en('Leg spin, and it turned away sharply.'),
    yorker: en(
      'A yorker, right at the toes!',
      'That is the yorker. So hard to hit.',
    ),
    bouncer: en(
      'Short, and it climbed on him.',
      'The bouncer! That is a message.',
    ),
    slower: en(
      'The slower ball. Very clever.',
      'He took the pace off that one.',
    ),
    googly: en('The googly! It turned the other way.'),
    drive: en('Driven!', 'Lovely drive!'),
    cut: en('Cut away!'),
    pull: en('He pulls it!'),
    sweep: en('Swept away!'),
    glance: en('Just a little touch.'),
    block: en('Solid defence.', 'He blocks it.'),
    high: en('In the air!', 'That has gone up high!', 'He goes big!'),
    dot: en('No run.', 'Straight to the fielder.', 'Nothing from that ball.'),
    'dot+': en(
      'Good bowling. He gave him no room at all.',
      'He has to turn those into singles.',
    ),
    one: en('They take the single.', 'Quick single, well run.'),
    two: en('They come back for the second!', 'Two more to the total.'),
    three: en('Three! Superb running.'),
    four: en(
      'Four! He found the gap perfectly.',
      'That is four! No need to run for those.',
      'Beautiful shot, and it races away for four!',
      'Four more! The fielder just watched it go.',
    ),
    'four+': en(
      'The timing, not the power. That is what I love.',
      'He saw it early and picked his side.',
    ),
    six: en(
      'Six! That is enormous!',
      'It is up, it is over, it is six!',
      'Oh, what a hit! Six runs!',
      'Into the crowd! Six!',
    ),
    'six+': en(
      'Somebody will have to go and find that ball.',
      'You will not see a cleaner hit than that.',
    ),
    bowled: en(
      'Bowled him! The stumps are all over the place!',
      'Clean bowled! What a delivery!',
    ),
    caught: en(
      'Caught! He has got him!',
      'In the air, and taken! That is out!',
    ),
    lbw: en('Big appeal, and up goes the finger! Leg before!'),
    runout: en('Direct hit, and he is gone! Run out!'),
    'wicket+': en(
      'That is exactly what they needed.',
      'He will not want to watch that one again.',
    ),
    beaten: en('Beaten! That went past the bat.', 'Oh, so close to the edge!'),
    edge: en('Off the edge!', 'He got a thick edge on that.'),
    dropped: en('Dropped! That could be the match.'),
    noball: en('No-ball! And a free hit to come.'),
    wide: en('Wide. That is a free run.'),
    saved: en('Not out! He gets away with it.'),
    break: en('That is the innings. A good target to chase.'),
    won: en(
      'They have done it! What a win!',
      'That is the match! The crowd goes wild!',
    ),
    lost: en('It is all over. So close, but not today.'),
    tie: en('It is a tie! You could not write it better.'),
    'end+': en('What a game of cricket. Thank you for being with us.'),
  },
  ur: {
    intro: ur(
      [
        'Assalam o alaikum FAST Lahore se! Kya mahaul hai aaj, kya mahaul hai!',
        'السلام علیکم فاسٹ لاہور سے! کیا ماحول ہے آج، کیا ماحول ہے!',
      ],
      [
        'Khush aamdeed! Khilari maidan mein aa rahe hain, aur josh dekhiye!',
        'خوش آمدید! کھلاڑی میدان میں آ رہے ہیں، اور جوش دیکھیے!',
      ],
    ),
    'intro+': ur([
      'Pitch bohat achi lag rahi hai. Aaj runs banenge!',
      'پچ بہت اچھی لگ رہی ہے۔ آج رنز بنیں گے!',
    ]),
    toss: ur([
      'Dono kaptaan haath mila rahe hain, aur ab sikka uchhla!',
      'دونوں کپتان ہاتھ ملا رہے ہیں، اور اب سکہ اچھلا!',
    ]),
    start: ur(
      [
        'Sab tayyar hain. Chaliye, shuru karte hain!',
        'سب تیار ہیں۔ چلیے، شروع کرتے ہیں!',
      ],
      [
        'Umpire tayyar, bowler tayyar. Khel shuru!',
        'امپائر تیار، بولر تیار۔ کھیل شروع!',
      ],
    ),
    over: ur(
      ['Over khatam hua.', 'اوور ختم ہوا۔'],
      [
        'Aur isi ke saath over mukammal. Ab naya bowler aayega.',
        'اور اسی کے ساتھ اوور مکمل۔ اب نیا بولر آئے گا۔',
      ],
    ),
    lastover: ur([
      'Aakhri over! Dil thaam ke baithiye!',
      'آخری اوور! دل تھام کے بیٹھیے!',
    ]),
    lastball: ur([
      'Sirf ek gend baqi! Kya hoga ab?',
      'صرف ایک گیند باقی! کیا ہوگا اب؟',
    ]),
    near: ur([
      'Manzil bohat qareeb hai. Bas ek acha shot!',
      'منزل بہت قریب ہے۔ بس ایک اچھا شاٹ!',
    ]),
    tight: ur(
      [
        'Ab chauke chahiye, singles se kaam nahi chalega.',
        'اب چوکے چاہییں، سنگلز سے کام نہیں چلے گا۔',
      ],
      ['Dabao barhta ja raha hai.', 'دباؤ بڑھتا جا رہا ہے۔'],
    ),
    easy: ur([
      'Koi jaldi nahi. Aaram se ek ek run lein.',
      'کوئی جلدی نہیں۔ آرام سے ایک ایک رن لیں۔',
    ]),
    fast: ur(
      ['Kya raftaar thi is gend mein!', 'کیا رفتار تھی اس گیند میں!'],
      ['Tez gend, bilkul nishane par.', 'تیز گیند، بالکل نشانے پر۔'],
    ),
    swing: ur([
      'Hawa mein ghoom gayi! Kamaal ki swing.',
      'ہوا میں گھوم گئی! کمال کی سوئنگ۔',
    ]),
    offspin: ur([
      'Off spin, gend andar ki taraf aayi.',
      'آف اسپن، گیند اندر کی طرف آئی۔',
    ]),
    legspin: ur([
      'Leg spin! Gend bahar nikal gayi.',
      'لیگ اسپن! گیند باہر نکل گئی۔',
    ]),
    yorker: ur(
      ['Yorker! Seedhi pairon mein!', 'یارکر! سیدھی پیروں میں!'],
      [
        'Yeh hai yorker. Khelna bohat mushkil.',
        'یہ ہے یارکر۔ کھیلنا بہت مشکل۔',
      ],
    ),
    bouncer: ur([
      'Bouncer! Sar ke paas se guzri!',
      'باؤنسر! سر کے پاس سے گزری!',
    ]),
    slower: ur([
      'Slower ball! Bohat chalaki se ki.',
      'سلوور بال! بہت چالاکی سے کی۔',
    ]),
    googly: ur(['Googly! Ulti taraf ghoom gayi.', 'گوگلی! الٹی طرف گھوم گئی۔']),
    drive: ur(
      ['Kya drive hai!', 'کیا ڈرائیو ہے!'],
      ['Khoobsurat drive!', 'خوبصورت ڈرائیو!'],
    ),
    cut: ur(['Cut kar diya!', 'کٹ کر دیا!']),
    pull: ur(['Pull shot!', 'پل شاٹ!']),
    sweep: ur(['Sweep khela!', 'سویپ کھیلا!']),
    glance: ur(['Halka sa haath lagaya.', 'ہلکا سا ہاتھ لگایا۔']),
    block: ur(['Mazboot difaa.', 'مضبوط دفاع۔'], ['Rok liya.', 'روک لیا۔']),
    high: ur(
      ['Hawa mein!', 'ہوا میں!'],
      ['Uthaa ke maara!', 'اٹھا کے مارا!'],
      ['Bohat ooncha gaya hai!', 'بہت اونچا گیا ہے!'],
    ),
    dot: ur(
      ['Koi run nahi.', 'کوئی رن نہیں۔'],
      ['Seedha fielder ke paas.', 'سیدھا فیلڈر کے پاس۔'],
      ['Is gend par kuch nahi mila.', 'اس گیند پر کچھ نہیں ملا۔'],
    ),
    'dot+': ur(
      [
        'Bohat achi bowling! Jagah hi nahi di.',
        'بہت اچھی بولنگ! جگہ ہی نہیں دی۔',
      ],
      [
        'Aisi gendon par single lena chahiye.',
        'ایسی گیندوں پر سنگل لینا چاہیے۔',
      ],
    ),
    one: ur(
      ['Ek run le liya.', 'ایک رن لے لیا۔'],
      ['Tez daure, aur ek run mil gaya.', 'تیز دوڑے، اور ایک رن مل گیا۔'],
    ),
    two: ur([
      'Doosre ke liye bhi aa gaye! Do run.',
      'دوسرے کے لیے بھی آ گئے! دو رن۔',
    ]),
    three: ur(['Teen run! Kya daur lagayi hai!', 'تین رن! کیا دوڑ لگائی ہے!']),
    four: ur(
      ['Chauka! Kya shot hai, kya shot hai!', 'چوکا! کیا شاٹ ہے، کیا شاٹ ہے!'],
      [
        'Aur yeh lagaa chaar runs ke liye! Zabardast!',
        'اور یہ لگا چار رنز کے لیے! زبردست!',
      ],
      [
        'Gap mil gaya, aur gend boundary ke bahar! Chauka!',
        'گیپ مل گیا، اور گیند باؤنڈری کے باہر! چوکا!',
      ],
      ['Fielder dekhta reh gaya! Chaar run!', 'فیلڈر دیکھتا رہ گیا! چار رن!'],
    ),
    'four+': ur(
      [
        'Taaqat nahi, timing! Yehi to khoobsurti hai.',
        'طاقت نہیں، ٹائمنگ! یہی تو خوبصورتی ہے۔',
      ],
      ['Pehle se parh liya tha is gend ko.', 'پہلے سے پڑھ لیا تھا اس گیند کو۔'],
    ),
    six: ur(
      ['Chhakka! Aasmaan mein pohancha diya!', 'چھکا! آسمان میں پہنچا دیا!'],
      [
        'Yeh gaya, yeh gaya, aur yeh gaya! Chhay run!',
        'یہ گیا، یہ گیا، اور یہ گیا! چھ رن!',
      ],
      ['O ho ho! Kya chhakka maara hai!', 'اوہو ہو! کیا چھکا مارا ہے!'],
      ['Gend tamashaiyon mein! Chhakka!', 'گیند تماشائیوں میں! چھکا!'],
    ),
    'six+': ur(
      [
        'Ab gend dhoondne jana parega bhai!',
        'اب گیند ڈھونڈنے جانا پڑے گا بھائی!',
      ],
      ['Is se saaf hit aap nahi dekhenge.', 'اس سے صاف ہٹ آپ نہیں دیکھیں گے۔'],
    ),
    bowled: ur(
      ['Bowled! Wickets bikhar gayin!', 'بولڈ! وکٹیں بکھر گئیں!'],
      [
        'Uraa ke rakh di wickets! Kya gend thi!',
        'اڑا کے رکھ دیں وکٹیں! کیا گیند تھی!',
      ],
    ),
    caught: ur(
      ['Hawa mein, aur catch! Out ho gaye!', 'ہوا میں، اور کیچ! آؤٹ ہو گئے!'],
      ['Pakar liya! Zabardast catch!', 'پکڑ لیا! زبردست کیچ!'],
    ),
    lbw: ur([
      'Zor ki appeal, aur umpire ki ungli uth gayi! Out!',
      'زور کی اپیل، اور امپائر کی انگلی اٹھ گئی! آؤٹ!',
    ]),
    runout: ur([
      'Seedha nishana! Run out! Wapas jana parega!',
      'سیدھا نشانہ! رن آؤٹ! واپس جانا پڑے گا!',
    ]),
    'wicket+': ur(
      ['Isi wicket ki talaash thi inhein.', 'اسی وکٹ کی تلاش تھی انہیں۔'],
      ['Yeh wicket match badal sakti hai.', 'یہ وکٹ میچ بدل سکتی ہے۔'],
    ),
    beaten: ur(
      [
        'Beat ho gaye! Balle ke paas se nikli!',
        'بیٹ ہو گئے! بلے کے پاس سے نکلی!',
      ],
      ['Baal baal bache!', 'بال بال بچے!'],
    ),
    edge: ur(
      ['Kinara laga!', 'کنارہ لگا!'],
      ['Balle ka kinara le gayi gend.', 'بلے کا کنارہ لے گئی گیند۔'],
    ),
    dropped: ur([
      'Catch chhoot gaya! Yeh mehnga par sakta hai.',
      'کیچ چھوٹ گیا! یہ مہنگا پڑ سکتا ہے۔',
    ]),
    noball: ur([
      'No ball! Aur agli gend free hit hai.',
      'نو بال! اور اگلی گیند فری ہٹ ہے۔',
    ]),
    wide: ur(['Wide! Ek run muft mein.', 'وائیڈ! ایک رن مفت میں۔']),
    saved: ur(['Not out! Bach gaye!', 'ناٹ آؤٹ! بچ گئے!']),
    break: ur([
      'Innings khatam. Ab dekhte hain hadaf mil pata hai ya nahi.',
      'اننگز ختم۔ اب دیکھتے ہیں ہدف مل پاتا ہے یا نہیں۔',
    ]),
    won: ur(
      [
        'Jeet gaye! Kya match tha, kya match tha!',
        'جیت گئے! کیا میچ تھا، کیا میچ تھا!',
      ],
      [
        'Aur match jeet liya! Tamashai jhoom uthe!',
        'اور میچ جیت لیا! تماشائی جھوم اٹھے!',
      ],
    ),
    lost: ur([
      'Match khatam. Bohat qareeb aaye, magar aaj nahi.',
      'میچ ختم۔ بہت قریب آئے، مگر آج نہیں۔',
    ]),
    tie: ur(['Match barabar! Yaqeen nahi aata!', 'میچ برابر! یقین نہیں آتا!']),
    'end+': ur([
      'Lajawab cricket dekhne ko mili. Allah Hafiz!',
      'لاجواب کرکٹ دیکھنے کو ملی۔ اللہ حافظ!',
    ]),
  },
};

/** "12 runs needed" and "from 9 balls": two recordings behind each other. */
export const MOST_RUNS = 36,
  MOST_BALLS = 24;
export const needText: Record<Tongue, (runs: number, balls: number) => string> =
  {
    en: (r, b) =>
      `${r} run${r === 1 ? '' : 's'} needed from ${b} ball${b === 1 ? '' : 's'}.`,
    ur: (r, b) => `${b} ${b === 1 ? 'gend' : 'gendon'} par ${r} run darkaar.`,
  };
