/**
 * Per-leaf notes for content files, by bare leaf path. They travel to the model as
 * the request field `meta` (and to the judge as `ruMeta`) — context for the translator,
 * never part of the translation.
 */
import { PRONOUN_REQUIRED } from './openings.js';

/**
 * Russian prompt text: how a chip avoids a leading first-person subject pronoun.
 * The pronoun is not deleted (a deleted subject reads as a telegram note or an
 * order to the assistant: «Start today by tracking my anxiety») — another word
 * goes first and the pronoun stays inside the sentence.
 */
const PRONOUN_RULE =
  'Первым словом не ставь подлежащее-местоимение первого лица («я»): поставь первым другое слово, ' +
  'а «я» оставь внутри предложения. ';

/**
 * Russian prompt text: the same for languages where the subject cannot be
 * dropped (see PRONOUN_REQUIRED in openings.ts) — there the pronoun is an
 * ordinary opening, so it may head at most ONE chip of a group.
 */
const PRONOUN_RULE_ONCE =
  'Подлежащее-местоимение первого лица («я») может стоять первым словом не более чем ' +
  'в одной реплике группы; в остальных поставь первым другое слово, а «я» оставь внутри предложения. ';

/**
 * Russian prompt text. A chip is a ready-made user line shown as a button next
 * to the other chips of its group; chips of one group must start differently,
 * so every chip names the kind of word its translation must start with.
 */
function chipNote(group: string, openingHint: string, pronounOnce: boolean): string {
  return (
    'Готовая реплика пользователя: показывается кнопкой рядом с другими репликами той же группы ' +
    `(${group}). Реплики одной группы обязаны начинаться по-разному, поэтому начало перевода задано: ${openingHint}. ` +
    (pronounOnce ? PRONOUN_RULE_ONCE : PRONOUN_RULE) +
    'Смысл, тон и длину сохраняй.'
  );
}

/** Russian prompt text: `{name}` placeholder and `**{name}**` bold markup. */
const GREETING_NAMED_NOTE =
  '{name} — плейсхолдер имени пользователя, переносится символ в ' +
  'символ. **{name}** — выделение имени жирным: ровно две звёздочки с каждой стороны, внутри только ' +
  '{name}.';

/**
 * Russian prompt text: how a chip's translation must open, keyed by the first words
 * of the Russian chip (longer keys win). A generic hint covers unknown openings.
 * English examples are inline: «begin with a verb without a subject» alone made
 * the model write orders to the assistant in English.
 */
const OPENING_HINTS: Record<string, string> = {
  'сейчас': 'начни с обстоятельства времени («сейчас», «прямо сейчас»; в английском — Right now… / Right now I’m…)',
  'бывают': 'начни со сказуемого без подлежащего («бывают», «случаются»; в английском — There are… / Panic attacks happen…)',
  'совсем': 'начни с наречия степени или именной группы без подлежащего («совсем нет сил»)',
  'сложности': 'начни с именной группы («сложности», «трудности»)',
  'ничего': 'начни с отрицательного местоимения в роли подлежащего («ничего»)',
  'дома': 'начни с обстоятельства места («дома»; в английском — At home…)',
  'плохо': 'начни с наречия образа действия без подлежащего («плохо»)',
  'мне одиноко': 'начни с безличной конструкции, соответствующей «мне одиноко»',
  'мне важно': 'начни с безличной конструкции «мне важно»',
  'мне интересно': 'начни с вводной конструкции «мне интересно»',
  мне: 'начни с конструкции, соответствующей «мне»',
  постоянно: 'начни с наречия частоты («постоянно») без подлежащего',
  утрата: 'начни с именной группы («утрата», «потеря»)',
  часто: 'начни с наречия частоты («часто») без подлежащего',
  'всё время': 'начни с обстоятельства («всё время», «постоянно») без подлежащего',
  всё: 'начни с дополнения («всё») или безличной конструкции, без подлежащего',
  хочу: 'начни с глагола желания («хочу»; в английском — Want to… / Would like to…, без «I»)',
  почему: 'начни с вопросительного слова «почему»',
  постоянная: 'начни с именной группы («постоянная усталость»)',
  мы: 'начни с местоимения «мы»',
  конфликты: 'начни с именной группы («конфликты»)',
  'не могу': 'начни с отрицания при глаголе, без подлежащего (в английском — Can’t…, без «I»)',
  'не знаю': 'начни с отрицания при глаголе «не знаю», без подлежащего (в английском — Not sure… / Don’t know…)',
  не: 'начни с отрицания при глаголе, без подлежащего (в английском — Can’t… / Don’t…)',
  после: 'начни с предлога «после»',
  откуда: 'начни с вопросительного слова «откуда»',
  посоветуй: 'начни с глагола в повелительном наклонении («посоветуй»)',
  'как лучше': 'начни с вопросительного оборота «как лучше»',
  как: 'начни с вопросительного слова «как»',
  'что скажешь': 'начни с вопросительного оборота «что скажешь»',
  что: 'начни с вопросительного местоимения «что»',
  есть: 'начни с вопросительной конструкции «есть ли»',
  подскажи: 'начни с глагола в повелительном наклонении «подскажи»',
  'с чего': 'начни с вопросительного оборота «с чего»',
  'с сегодняшнего': 'начни с обстоятельства времени «с сегодняшнего дня»',
  какие: 'начни с вопросительного слова «какие»',
  чему: 'начни с вопросительного слова «чему»',
  помоги: 'начни с глагола в повелительном наклонении «помоги»',
  научи: 'начни с глагола в повелительном наклонении «научи»',
  может: 'начни с вводного слова («может», «возможно»; в английском — Maybe… / Perhaps…)',
  покажи: 'начни с глагола в повелительном наклонении «покажи»',
  начнём: 'начни с глагола со значением «начнём» (без подлежащего или с «мы»; в английском — Let’s… / Shall we…)',
  буду: 'начни с оборота будущего действия, но не приказом помощнику (в английском — Going to… / From now on I’ll…)',
  давай: 'начни с побуждения, соответствующего «давай» (в английском — Let’s…; это просьба к помощнику, обращение уместно)',
  попробую: 'начни с оборота «попробую», но не приказом помощнику (в английском — Going to try… / Planning to…)',
  нужно: 'начни с модального слова («нужно», «надо»)',
  можно: 'начни с вопросительной конструкции «можно ли»',
  посмотрю: 'начни с оборота «посмотрю», но не приказом помощнику (в английском — Let’s see… / Curious to see…)',
  это: 'начни с указательного местоимения «это»',
  посмотрим: 'начни с глагола со значением «посмотрим» (без подлежащего или с «мы»; в английском — Let’s see… / We’ll see…)',
  начну: 'начни с оборота «начну», но не приказом помощнику (в английском — Starting with… / Let’s start with…)',
  интересно: 'начни с вводного слова «интересно»',
  проверю: 'начни с оборота «проверю», но не приказом помощнику (в английском — Let’s see… / Going to check…)',
  любопытно: 'начни с вводного слова «любопытно»',
  расскажи: 'начни с глагола в повелительном наклонении «расскажи»',
};

const GENERIC_OPENING_HINT =
  'начинай с той же части речи, что первое слово оригинала, и не с подлежащего-местоимения';

/**
 * Russian prompt text (target-language examples inside): live, natural ways a
 * first-person line of the language starts WITHOUT a leading subject pronoun.
 * Used by the repair request (opening-repair.ts); the MAIN stage gets the short
 * per-chip hint only. Languages absent from the map (ja; unknown) → undefined.
 */
const OPENING_PATTERNS: Record<string, string> = {
  en: 'первым словом ставь не «I», а другое слово: обстоятельство, дополнение, «there is», вопросительное слово, герундий или вспомогательный глагол; «I» внутри предложения вполне допустимо и естественно: Right now I feel really anxious; At home there’s constant tension; Nothing brings me joy; Today I’d like to start tracking my anxiety; Can I track…?; Not sure where to start; Need to vent; Can’t sleep properly; Feeling lonely — just stay with me',
  de: 'stell ein Adverbial, ein Objekt, ein «es», ein Frage- oder Imperativwort an den Anfang; «Ich» darf im Satz stehen: Gerade jetzt geht es mir nicht gut; Bei uns zuhause gibt es ständig Streit; Nichts macht mir mehr Freude; Heute möchte ich anfangen, meine Angst zu notieren; Kann ich…?; Nur eine Zeile der Gruppe darf mit «Ich» beginnen',
  nl: 'zet een bijwoordelijke bepaling, een lijdend voorwerp, «er», een vraag- of gebiedend woord voorop; «ik» mag in de zin staan: Nu voel ik me erg eenzaam; Thuis is het steeds gespannen; Er is thuis voortdurend spanning; Niets maakt me blij; Vandaag wil ik beginnen met het bijhouden van mijn angst; Kan ik…?; Met «Ik» mag maar één zin van de groep beginnen',
  sv: 'satstillägg, objekt, «det», fråge- eller imperativord först; «jag» får stå i meningen: Just nu känner jag mig väldigt orolig; Hemma är det ständigt spänt; Det är ständigt spänt hemma; Inget gläder mig; Idag vill jag börja notera min ångest; Kan jag…?; Bara en replik i gruppen får börja med «Jag»',
  fr: 'mets en tête un complément, un objet, «il y a», un mot interrogatif ou un impératif; «je» peut rester dans la phrase: Là tout de suite, je vais très mal; Chez moi, c’est tendu en permanence; Il y a des tensions constantes à la maison; Rien ne me fait plaisir; Aujourd’hui, j’aimerais commencer à noter mon angoisse; Puis-je…?; «Je / J’» en tête pour une seule réplique du groupe',
  es: 'el pronombre «yo» se omite: Ahora mismo estoy muy ansioso; Me siento solo; Tengo ataques de pánico; No consigo dormir; Necesito desahogarme; Hoy quiero empezar a anotar mi ansiedad; ¿Puedo…?; ¿Por qué…?; ¿Cómo…?; ¿Existe alguna…?; Ayúdame…',
  it: 'il pronome «io» si omette: In questo momento sono molto in ansia; Mi sento solo; Ho attacchi di panico; Non riesco a dormire; Devo sfogarmi; Oggi voglio iniziare a segnare la mia ansia; Posso…?; Perché…?; Come…?; C’è un modo…?; Aiutami…',
  pt: 'o pronome «eu» omite-se: Neste momento estou muito ansioso; Sinto-me sozinho; Tenho ataques de pânico; Não consigo dormir; Preciso de desabafar; Hoje quero começar a registar a minha ansiedade; Posso…?; Por que…?; Como…?; Existe alguma…?; Ajuda-me…',
  pt_br: 'o pronome «eu» se omite: Agora estou muito ansioso; Me sinto sozinho; Tenho crises de pânico; Não consigo dormir; Preciso desabafar; Hoje quero começar a registrar minha ansiedade; Posso…?; Por que…?; Como…?; Existe alguma…?; Me ajuda…',
  pl: 'zaimek «ja» się pomija: Teraz jest mi bardzo ciężko; Czuję się samotny; Mam ataki paniki; Nie mogę spać; Muszę się wygadać; Dziś chcę zacząć zapisywać swój lęk; Czy mogę…?; Dlaczego…?; Jak…?; Czy jest jakiś…?; Pomóż mi…',
  cs: 'zájmeno «já» se vynechává: Teď je mi úzko; Cítím se sám; Mám panické záchvaty; Nemůžu spát; Potřebuju se vymluvit; Dnes chci začít zapisovat svou úzkost; Můžu…?; Proč…?; Jak…?; Existuje nějaký…?; Pomoz mi…',
  uk: 'займенник «я» опускається: Зараз дуже тривожно; Почуваюся самотнім; У мене панічні атаки; Не можу спати; Потрібно виговоритися; Сьогодні хочу почати записувати свій тривожний стан; Чи можу я…?; Чому…?; Як…?; Чи є якийсь…?; Допоможи…',
  tr: '«ben» çoğu zaman düşer: Şu an çok kaygılıyım; Kendimi yalnız hissediyorum; Panik ataklarım oluyor; Uyuyamıyorum; İçimi dökmem gerekiyor; Bugün kaygımı not etmeye başlamak istiyorum; …abilir miyim?; Neden…?; Nasıl…?; Bunun bir yolu var mı?; Bana yardım et…',
  id: '«saya/aku» sering dihilangkan: Sekarang saya sangat cemas; Merasa kesepian; Sering panik; Tidak bisa tidur; Ingin curhat saja; Hari ini ingin mulai mencatat kecemasan saya; Bolehkah…?; Mengapa…?; Bagaimana…?; Apakah ada…?; Bantu saya…',
  ar: 'قد يُحذف ضمير «أنا»: أشعر بالقلق الشديد الآن; أشعر بالوحدة; تصيبني نوبات هلع; لا أستطيع النوم; أحتاج أن أفضفض; أريد أن أبدأ اليوم بتتبع قلقي; هل يمكنني…؟; لماذا…؟; كيف…؟; هل هناك…؟; ساعدني…',
  he: 'אפשר להתחיל בפועל, בתיאור או במילת שאלה, בלי «אני» בהתחלה: מרגיש בודד עכשיו; יש לי התקפי פאניקה; לא מצליח לישון; צריך לשפוך הכול; רוצה להתחיל לסמן את החרדה; אפשר…?; למה…?; איך…?; יש דרך…?; תעזור לי…',
  ko: '«저/나»를 생략해도 자연스럽습니다: 지금 많이 불안해요; 요즘 외로워요; 공황 발작이 자주 있어요; 잠을 잘 못 자요; 그냥 털어놓고 싶어요; 오늘부터 불안을 기록해 보고 싶어요; …해도 될까요?; 왜…?; 어떻게…?; …방법이 있을까요?; 도와주세요',
};

/** Natural openings of `lang` without a leading subject pronoun, or undefined when none are described. */
export function openingPatternsFor(lang: string): string | undefined {
  return OPENING_PATTERNS[lang.toLowerCase()];
}

/**
 * First words of the Russian chips that are a REQUEST TO THE ASSISTANT (an
 * imperative). Such a translation also starts with a request — an imperative is
 * correct there and wrong everywhere else (see PRONOUN_RULE).
 */
const ORDER_FIRST_WORDS = new Set([
  'посоветуй',
  'подскажи',
  'покажи',
  'научи',
  'помоги',
  'расскажи',
  'давай',
]);

/** True when the Russian chip is a request to the assistant (starts with an imperative). */
export function isOrderChip(chip: string): boolean {
  const first = chip.toLowerCase().match(/[\p{L}\p{N}]+/u)?.[0] ?? '';
  return ORDER_FIRST_WORDS.has(first);
}

/** Opening hint for a Russian chip: by its first two words, then by the first one. */
export function openingHintFor(chip: string): string {
  const words = chip.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    OPENING_HINTS[words.slice(0, 2).join(' ')] ??
    OPENING_HINTS[words[0] ?? ''] ??
    GENERIC_OPENING_HINT
  );
}

/** Group of a chip leaf (`quickReplies/goals/<goal>/…` or `quickReplies/fallback/…`). */
function chipGroup(barePath: string): string {
  const parts = barePath.split('/');
  return parts[1] === 'goals' ? `quickReplies/goals/${parts[2]}` : 'quickReplies/fallback';
}

/**
 * Notes for one content file: bare leaf path → note. Only `main_chat/welcome.json`
 * has notes so far; any other file → undefined (no `meta` field in the request).
 * `lang` (optional) picks the pronoun wording: in a PRONOUN_REQUIRED language the
 * pronoun may head one chip of a group, elsewhere none.
 */
export function contentNotesFor(
  relPath: string,
  leaves: Record<string, string>,
  lang = '',
): Record<string, string> | undefined {
  const normalized = relPath.replace(/\\/g, '/');
  if (normalized !== 'main_chat/welcome.json') return undefined;

  const pronounOnce = PRONOUN_REQUIRED.has(lang.toLowerCase());
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(leaves)) {
    if (typeof value !== 'string') continue;
    const bare = key.replace(/^\//, '');
    if (bare.startsWith('quickReplies/')) {
      out[bare] = chipNote(chipGroup(bare), openingHintFor(value), pronounOnce);
    } else if (bare === 'welcome/greetingNamed') {
      out[bare] = GREETING_NAMED_NOTE;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
