import { countryCodes, FORMS, languageCode, REGIONS, topicWords, TRAITS, type BookCheck, type Form } from "./book-check";

/** What we know about a finished book, for deciding which bingo squares it can fill. */
export type BookFacts = {
  title: string;
  pages: number | null;
  /** First published. */
  year: number | null;
  subjects: string[];
  /** Language of the edition read, as Open Library codes it ("eng", "ger", …). */
  language: string | null;
  /** When the reader added their first copy (ms), null if they don't own it. */
  ownedSince: number | null;
  /** When they finished it (ISO date). */
  finishedOn: string;
  authorCount: number;
  binding: "hardcover" | "paperback" | "ebook" | "audio" | "unknown";
  /** They finished it once before this read. */
  readBefore: boolean;
  /** They gave up on it once before this read. */
  gaveUpBefore: boolean;
  /** Days from starting it to finishing it, if both are known. */
  daysToRead: number | null;
  /** A Readmoth friend has lent it to them. */
  borrowed: boolean;
  /** They found it in one of their shelf photos. */
  fromPhoto: boolean;
  /** Other books by the same author they finished before, and how many of those they rated four stars or more. */
  byAuthor: { read: number; loved: number };
  /** Other books they finished before: too few, and "never read this author" would only be a guess. */
  readSoFar: number;
  /** What Claude knows about it, once it's been asked. */
  check: BookCheck | null;
};

/** For judging a book by its details alone. */
export const NO_HISTORY = {
  authorCount: 1,
  binding: "unknown",
  readBefore: false,
  gaveUpBefore: false,
  daysToRead: null,
  borrowed: false,
  fromPhoto: false,
  byAuthor: { read: 0, loved: 0 },
  readSoFar: 0,
  check: null,
} as const satisfies Partial<BookFacts>;

export type Category = {
  id: string;
  label: string;
  /** Squares in one group overlap too much to share a card. */
  group?: string;
  /** Without a rule the reader decides; with one, Readmoth suggests books that fit. */
  rule?: (b: BookFacts) => boolean;
  /** The rule is only a hint: good enough to suggest a book, not to put it on the card unasked. */
  hint?: true;
};

/** What a reader's own square or theme asks for. Everything given has to hold; within a list, any one will do. */
export type Rule = {
  forms?: Form[];
  /** Where the author is from, and where it's set: two-letter country codes. */
  authorFrom?: string[];
  setIn?: string[];
  /** The language it was written in. */
  writtenIn?: string[];
  yearFrom?: number;
  yearTo?: number;
  minPages?: number;
  maxPages?: number;
  topics?: string[];
  /** Readmoth's own squares that say the same. */
  squares?: string[];
};

/** Fits beyond doubt, might fit, or doesn't as far as we know. */
export type Verdict = "yes" | "maybe" | "no";

export type ThemeId = "classic" | "time" | "world" | "genre" | "size" | "shelves" | "voices";

export type Theme = { id: ThemeId; name: string; blurb: string; categories: string[] };

/** Whole words or phrases, singular or plural: "ships" is in "Ships and shipping", not in "Relationships", and "angel" isn't in "Los Angeles". */
const wordsIn = (words: string[]) => {
  const forms = words.map((w) => {
    const word = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (/y$/i.test(word)) return word.replace(/y$/i, "(?:y|ys|ies)");
    return word + (/(s|x|z|ch|sh|o)$/i.test(word) ? "(?:s|es)?" : "s?");
  });
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join("|")})(?![\\p{L}\\p{N}])`, "iu");
};
const subject = (...words: string[]) => {
  const re = wordsIn(words);
  return (b: BookFacts) => b.subjects.some((s) => re.test(s));
};
const yearBetween = (from: number, to: number) => (b: BookFacts) => b.year !== null && b.year >= from && b.year <= to;
const pagesAtLeast = (n: number) => (b: BookFacts) => b.pages !== null && b.pages >= n;
const pagesAtMost = (n: number) => (b: BookFacts) => b.pages !== null && b.pages <= n;
const titleWords = (b: BookFacts) => b.title.replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter(Boolean);
const titleHas = (re: RegExp) => (b: BookFacts) => re.test(b.title);
type Lang = "en" | "de" | "no";
const LANGS: Record<string, Lang> = { eng: "en", en: "en", ger: "de", deu: "de", de: "de", nor: "no", nob: "no", nno: "no", no: "no", nb: "no", nn: "no" };
/** Words in the title, in the book's own language: "to" is a number in Norwegian, not in "To the Lighthouse". */
const titleWord = (words: Record<Lang, string>) => {
  const res = Object.fromEntries(Object.entries(words).map(([l, w]) => [l, new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu")])) as Record<Lang, RegExp>;
  return (b: BookFacts) => res[b.language === null ? "en" : LANGS[b.language] ?? "en"].test(b.title);
};
const finishedYear = (b: BookFacts) => Number(b.finishedOn.slice(0, 4));
const ownedForYears = (years: number) => (b: BookFacts) =>
  b.ownedSince !== null && Date.parse(`${b.finishedOn}T12:00:00Z`) - b.ownedSince >= years * 365.25 * 86_400_000;

const COLOURS = {
  en: "red|blue|green|yellow|black|white|gold(?:en)?|silver|purple|violet|orange|pink|grey|gray|scarlet|crimson|amber|indigo",
  de: "(?:rot|blau|grün|gelb|schwarz|weiß|weiss|golden|silbern|grau|violett)(?:e|er|es|en|em)?|rosa|orange|gold|silber",
  no: "rød(?:e|t)?|blå|grønn(?:e)?|grønt|gul(?:e|t)?|svart(?:e)?|hvit(?:e|t)?|grå|rosa|gull|sølv|lilla",
};
const NUMBERS = {
  en: "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|first|second|third",
  de: "\\d+|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|hundert|tausend|erste[rsn]?|zweite[rsn]?|dritte[rsn]?",
  no: "\\d+|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|elleve|tolv|hundre|tusen|første|tredje",
};
const ANIMALS = {
  en: "(?:cat|dog|bird|horse|fox|bear|whale|lion|tiger|owl|crow|raven|moth|snake|rabbit|hare|rat|elephant|monkey|pig|goat|cow|bee|spider|shark|dragon)s?|wolf|wolves|fish(?:es)?|butterfl(?:y|ies)|deer|mouse|mice|sheep",
  de: "katzen?|hunde?|vögel|vogel|pferde?|wolf|wölfe|fuchs|bären?|wal|löwen?|tiger|eulen?|raben?|schlangen?|hasen?|maus|mäuse|drachen?|spinnen?|bienen?",
  no: "katt(?:en)?|hund(?:en)?|fugl(?:en|er)?|hest(?:en|er)?|ulv(?:en|er)?|rev(?:en)?|bjørn(?:en)?|hval(?:en)?|løve|ugle|ravn|slange|hare|mus|drage",
};
const NATURE = {
  en: "(?:sea|ocean|river|lake|mountain|forest|wood|tree|garden|island|desert|storm|moon|star|wind)s?|snow|rain|sky|skies|sun",
  de: "meer|see|fluss|berge?|wald|wälder|baum|bäume|garten|insel|schnee|regen|himmel|sonne|mond|sterne?|wind|sturm",
  no: "hav(?:et)?|elv(?:a|en)?|fjell(?:et)?|skog(?:en)?|tre(?:et)?|hage(?:n)?|øy(?:a|en)?|snø(?:en)?|regn(?:et)?|vind(?:en)?|himmel(?:en)?|sol(?:a|en)?|måne(?:n)?|storm(?:en)?",
};
const FAMILY = {
  en: "(?:mother|father|daughter|son|sister|brother|husband|uncle|aunt|cousin|grandmother|grandfather)s?|wife|wives",
  de: "mutter|mütter|vater|väter|tochter|töchter|sohn|söhne|schwestern?|bruder|brüder|ehefrau|onkel|tante",
  no: "mor|mødre|far|fedre|datter|døtre|sønn(?:er)?|søster|søstre|bror|brødre|kone|onkel|tante",
};
const PLACE_WORDS = {
  en: "city|town|street|road|house|home|hotel|station|harbour|harbor|london|paris|new york|berlin|rome|tokyo|oslo|venice",
  de: "stadt|straße|strasse|haus|hotel|bahnhof|hafen|london|paris|new york|berlin|rom|wien|tokio|oslo|venedig",
  no: "by|byen|gate|gata|gaten|hus|huset|hjem|hotell|stasjon|havn|london|paris|new york|berlin|roma|tokyo|oslo|bergen|venezia",
};
const TIME_WORDS = {
  en: "days?|nights?|morning|evening|summer|winter|spring|autumn|years?|hours?|tomorrow|yesterday|midnight",
  de: "tage?|nacht|nächte|morgen|abend|sommer|winter|frühling|herbst|jahre?|stunden?|gestern|mitternacht",
  no: "dag(?:en|er)?|natt(?:en)?|morgen|kveld|sommer(?:en)?|vinter(?:en)?|vår|høst(?:en)?|år(?:et)?|time|midnatt",
};

export const CATEGORIES: Category[] = [
  // Time Traveller
  { id: "before-1700", label: "Written before 1700", group: "era-old", rule: yearBetween(-3000, 1699) },
  { id: "1700s", label: "Written in the 1700s", group: "era-1700", rule: yearBetween(1700, 1799) },
  { id: "1800-1849", label: "Written 1800–1849", group: "era-1800a", rule: yearBetween(1800, 1849) },
  { id: "1850-1899", label: "Written 1850–1899", group: "era-1800b", rule: yearBetween(1850, 1899) },
  { id: "1900-1929", label: "Written 1900–1929", group: "era-1900", rule: yearBetween(1900, 1929) },
  { id: "1930s-40s", label: "Written in the 30s or 40s", group: "era-1930", rule: yearBetween(1930, 1949) },
  { id: "1950s", label: "Written in the 50s", group: "era-1950", rule: yearBetween(1950, 1959) },
  { id: "1960s", label: "Written in the 60s", group: "era-1960", rule: yearBetween(1960, 1969) },
  { id: "1970s", label: "Written in the 70s", group: "era-1970", rule: yearBetween(1970, 1979) },
  { id: "1980s", label: "Written in the 80s", group: "era-1980", rule: yearBetween(1980, 1989) },
  { id: "1990s", label: "Written in the 90s", group: "era-1990", rule: yearBetween(1990, 1999) },
  { id: "2000s", label: "Written in the 2000s", group: "era-2000", rule: yearBetween(2000, 2009) },
  { id: "2010s", label: "Written in the 2010s", group: "era-2010", rule: yearBetween(2010, 2019) },
  { id: "this-year", label: "Published this year", group: "era-now", rule: (b) => b.year !== null && b.year >= finishedYear(b) },
  { id: "birth-year", label: "Published the year you were born", group: "era-personal" },
  { id: "century-old", label: "Over 100 years old", group: "era-old2", rule: (b) => b.year !== null && finishedYear(b) - b.year >= 100 },
  { id: "decade-old", label: "Exactly a decade old", group: "era-now2", rule: (b) => b.year !== null && finishedYear(b) - b.year === 10 },
  { id: "set-in-past", label: "Set more than 100 years before it was written" },
  { id: "set-in-future", label: "Set in the future", rule: subject("future", "dystopia", "dystopian"), hint: true },
  { id: "historical-fiction", label: "Historical fiction", rule: subject("historical fiction", "historical novel") },
  { id: "classic-unread", label: "A classic you always pretended to have read" },
  { id: "ancient-world", label: "Set in the ancient world", rule: subject("ancient", "rome", "greece", "egypt"), hint: true },
  { id: "war-time", label: "Set during a war", rule: subject("war", "wartime"), hint: true },
  { id: "year-you-were-10", label: "Published the year you turned ten", group: "era-personal" },
  { id: "turn-of-century", label: "Set around 1900", rule: subject("19th century", "20th century"), hint: true },
  { id: "medieval", label: "Set in the Middle Ages", rule: subject("middle ages", "medieval") },
  { id: "parents-era", label: "A book your parents read when they were young" },

  // Around the World
  { id: "translated", label: "Read in translation" },
  { id: "not-english", label: "Read in a language other than English", rule: (b) => b.language !== null && !["eng", "en"].includes(b.language) },
  { id: "nordic-author", label: "Nordic author" },
  { id: "african-author", label: "Author from Africa" },
  { id: "latin-american-author", label: "Latin American author" },
  { id: "asian-author", label: "Author from Asia" },
  { id: "middle-east-author", label: "Author from the Middle East" },
  { id: "oceania-author", label: "Author from Australia or the Pacific" },
  { id: "eastern-europe-author", label: "Author from Eastern Europe" },
  { id: "new-country", label: "From a country you've never read before" },
  { id: "island-setting", label: "Set on an island", rule: subject("island", "islander") },
  { id: "city-visited", label: "Set in a city you've visited" },
  { id: "dream-trip", label: "Set somewhere you want to travel" },
  { id: "home-town", label: "Set where you grew up" },
  { id: "cold-place", label: "Set somewhere cold", rule: subject("arctic", "antarctic", "polar", "siberia", "greenland") },
  { id: "desert-setting", label: "Set in a desert", rule: subject("desert"), hint: true },
  { id: "at-sea", label: "Set at sea", rule: subject("sea stories", "seafaring", "voyages", "ships", "whaling"), hint: true },
  { id: "travel-writing", label: "Travel writing", rule: subject("travel", "description and travel"), hint: true },
  { id: "two-countries", label: "A story across two or more countries" },
  { id: "south-america-setting", label: "Set in South America", rule: subject("south america", "brazil", "argentina", "chile", "peru", "colombia"), hint: true },
  { id: "africa-setting", label: "Set in Africa", rule: subject("africa", "nigeria", "kenya", "south africa", "ghana"), hint: true },
  { id: "asia-setting", label: "Set in Asia", rule: subject("japan", "china", "india", "korea", "vietnam", "asia"), hint: true },
  { id: "scandinavia-setting", label: "Set in Scandinavia", rule: subject("norway", "sweden", "denmark", "finland", "iceland", "scandinavia"), hint: true },
  { id: "small-town", label: "Set in a small town" },
  { id: "train-journey", label: "A journey by train", rule: subject("railroad", "railway", "train", "railroad travel") },
  { id: "immigrant-story", label: "An immigrant's story", rule: subject("immigrants", "emigration and immigration") },
  { id: "place-in-title", label: "A place in the title", rule: titleWord(PLACE_WORDS), hint: true },

  // Genre Hopper
  { id: "poetry", label: "Poetry", group: "poetry", rule: subject("poetry", "poems", "gedichte", "dikt") },
  { id: "science-fiction", label: "Science fiction", rule: subject("science fiction") },
  { id: "fantasy", label: "Fantasy", rule: subject("fantasy", "fantastic fiction") },
  { id: "crime", label: "Crime or mystery", rule: subject("detective", "mystery", "crime", "murder", "krimi", "kriminalroman", "kriminalromane", "kriminalgeschichte") },
  { id: "thriller", label: "Thriller", rule: subject("thriller", "suspense") },
  { id: "horror", label: "Horror", rule: subject("horror", "ghost stories", "supernatural") },
  { id: "romance", label: "Romance", rule: subject("romance", "love stories") },
  { id: "graphic-novel", label: "Graphic novel or comic", rule: subject("graphic novel", "comic", "comics") },
  { id: "essays", label: "Essays", rule: subject("essays") },
  { id: "short-stories", label: "Short stories", rule: subject("short stories") },
  { id: "biography", label: "Biography", group: "life", rule: subject("biography") },
  { id: "memoir", label: "Memoir", group: "life", rule: subject("memoir", "autobiography") },
  { id: "history", label: "History", rule: subject("history"), hint: true },
  { id: "philosophy", label: "Philosophy", rule: subject("philosophy") },
  { id: "science", label: "Popular science", rule: (b) => subject("popular works", "physics", "biology", "evolution")(b) || b.subjects.some((s) => /(?<![\p{L}\p{N}])science(?! fiction)(?![\p{L}\p{N}])/iu.test(s)), hint: true },
  { id: "nature-writing", label: "Nature writing", rule: subject("nature", "natural history", "ecology", "wildlife"), hint: true },
  { id: "art-book", label: "A book about art", rule: subject("art", "artists", "painting", "painters"), hint: true },
  { id: "music-book", label: "A book about music", rule: subject("music", "musicians") },
  { id: "food-book", label: "A book about food", rule: subject("cooking", "food", "cookery") },
  { id: "play", label: "A play", rule: subject("drama", "plays") },
  { id: "satire", label: "Satire", rule: subject("satire", "humorous", "humor", "humour") },
  { id: "childrens-classic", label: "A children's classic", rule: subject("children's fiction", "juvenile fiction", "children's stories"), hint: true },
  { id: "young-adult", label: "Young adult", rule: subject("young adult") },
  { id: "true-crime", label: "True crime", rule: subject("true crime") },
  { id: "self-help", label: "A book that promises to improve you", rule: subject("self-help", "self-actualization", "success"), hint: true },
  { id: "business", label: "Work or business", rule: subject("management", "business", "economics", "leadership"), hint: true },
  { id: "politics", label: "Politics", rule: subject("politics", "political science") },
  { id: "religion-myth", label: "Myths or religion", rule: subject("mythology", "religion", "legends") },
  { id: "genre-never", label: "A genre you never read" },

  // Chunky & Tiny
  { id: "600-pages", label: "More than 600 pages", group: "long", rule: pagesAtLeast(601) },
  { id: "900-pages", label: "More than 900 pages", group: "very-long", rule: pagesAtLeast(901) },
  { id: "400-pages", label: "400 to 600 pages", group: "mid-long", rule: (b) => b.pages !== null && b.pages >= 400 && b.pages <= 600 },
  { id: "under-150", label: "Under 150 pages", group: "short", rule: pagesAtMost(149) },
  { id: "under-100", label: "Under 100 pages", group: "very-short", rule: pagesAtMost(99) },
  { id: "one-word-title", label: "A one-word title", rule: (b) => titleWords(b).length === 1 },
  { id: "long-title", label: "A title of seven words or more", rule: (b) => titleWords(b).length >= 7 },
  { id: "number-title", label: "A number in the title", rule: titleWord(NUMBERS) },
  { id: "colour-title", label: "A colour in the title", rule: titleWord(COLOURS) },
  { id: "animal-title", label: "An animal in the title", rule: titleWord(ANIMALS) },
  { id: "nature-title", label: "Weather or nature in the title", rule: titleWord(NATURE) },
  { id: "family-title", label: "A family member in the title", rule: titleWord(FAMILY) },
  { id: "time-title", label: "A time of day or year in the title", rule: titleWord(TIME_WORDS) },
  { id: "question-title", label: "A question in the title", rule: titleHas(/\?/) },
  { id: "name-title", label: "A person's name in the title" },
  { id: "series-start", label: "First book in a series" },
  { id: "series-end", label: "Finish a series" },
  { id: "one-sitting", label: "Read in one sitting" },
  { id: "300-pages", label: "Around 300 pages", group: "mid", rule: (b) => b.pages !== null && b.pages >= 280 && b.pages <= 320 },
  { id: "title-a", label: "A title starting with A", rule: (b) => /^(the\s+)?a/i.test(b.title) },
  { id: "title-z", label: "A title with a Z, Q or X", rule: titleHas(/[zqx]/i) },
  { id: "two-word-title", label: "A two-word title", rule: (b) => titleWords(b).length === 2 },
  { id: "food-title", label: "Food or drink in the title", rule: titleHas(/\b(bread|wine|tea|coffee|apple|orange|lemon|honey|salt|sugar|milk|cake|soup|feast|dinner|supper|breakfast|brot|wein|kaffee|apfel|brød|vin|kaffe|eple)\b/i) },
  { id: "big-cover", label: "A hardback", rule: (b) => b.binding === "hardcover" },
  { id: "audiobook", label: "An audiobook", rule: (b) => b.binding === "audio" },
  { id: "tiny-font", label: "Tiny print, thin paper" },
  { id: "doorstop-month", label: "A book that took you a month", rule: (b) => b.daysToRead !== null && b.daysToRead >= 28 },

  // From My Shelves
  { id: "owned-year", label: "On your shelf for over a year", group: "tbr", rule: ownedForYears(1) },
  { id: "owned-five", label: "On your shelf for over five years", group: "tbr-long", rule: ownedForYears(5) },
  { id: "gift", label: "A book you were given" },
  { id: "second-hand", label: "Bought second-hand" },
  { id: "dustiest", label: "The dustiest book on your shelf" },
  { id: "borrowed", label: "Borrowed from a friend", rule: (b) => b.borrowed },
  { id: "library-book", label: "From the library" },
  { id: "inscription", label: "A copy with an inscription" },
  { id: "top-shelf", label: "From the highest shelf" },
  { id: "bottom-shelf", label: "From the lowest shelf" },
  { id: "cover-buy", label: "Bought for the cover" },
  { id: "bookshop-holiday", label: "Bought on holiday" },
  { id: "recommended", label: "A friend's pick" },
  { id: "reread", label: "A reread", rule: (b) => b.readBefore },
  { id: "abandoned-before", label: "One you gave up on before", rule: (b) => b.gaveUpBefore },
  { id: "shortest-on-shelf", label: "The shortest unread book you own" },
  { id: "random-spine", label: "Close your eyes, pick a spine" },
  { id: "matching-cover", label: "A cover that matches your room" },
  { id: "unread-gift", label: "A gift you never got round to" },
  { id: "impulse-buy", label: "An impulse buy" },
  { id: "signed-copy", label: "A signed copy" },
  { id: "spine-colour", label: "The spine colour you have most of" },
  { id: "inherited", label: "A book you inherited" },
  { id: "from-snap", label: "One Readmoth found on a shelf photo", rule: (b) => b.fromPhoto },
  { id: "owned-year-3", label: "On your shelf for over three years", group: "tbr-mid", rule: ownedForYears(3) },
  { id: "lent-back", label: "One that came back after lending it out" },
  { id: "bookplate", label: "Your oldest book" },

  // Voices
  { id: "author-of-colour", label: "An author of colour" },
  { id: "debut", label: "A debut" },
  { id: "woman-before-1900", label: "A woman writing before 1900" },
  { id: "indigenous-author", label: "An Indigenous author" },
  { id: "lgbtq-author", label: "An LGBTQ+ author or story", rule: subject("lgbt", "lgbtq", "lgbtqia", "gay", "lesbian", "queer", "transgender"), hint: true },
  { id: "disabled-author", label: "A disabled author or narrator" },
  { id: "under-30", label: "An author under 30 when it came out" },
  { id: "over-70", label: "An author over 70 when it came out" },
  { id: "initials", label: "An author who shares your initials" },
  { id: "banned", label: "A book banned somewhere", rule: subject("censorship", "banned"), hint: true },
  { id: "prize-winner", label: "A prize winner", rule: subject("award", "prize", "winner"), hint: true },
  { id: "two-authors", label: "Written by two or more people", rule: (b) => b.authorCount >= 2, hint: true },
  { id: "new-author", label: "An author you've never read", rule: (b) => b.byAuthor.read === 0 && b.readSoFar >= 20 },
  { id: "favourite-author", label: "A favourite author", rule: (b) => b.byAuthor.loved >= 3 },
  { id: "dead-author", label: "An author who died before you were born" },
  { id: "small-press", label: "From an independent publisher" },
  { id: "translator-name", label: "One where you noticed the translator" },
  { id: "letters", label: "Letters or diaries", rule: subject("correspondence", "letters", "diaries"), hint: true },
  { id: "unreliable", label: "An unreliable narrator" },
  { id: "working-class", label: "A working-class story" },
  { id: "elder-narrator", label: "A narrator over 60", rule: subject("older people", "aging", "old age"), hint: true },
  { id: "child-narrator", label: "A child narrator" },
  { id: "neurodivergent", label: "A neurodivergent author or narrator", rule: subject("autism", "adhd", "neurodiversity"), hint: true },
  { id: "refugee-story", label: "A refugee's story", rule: subject("refugees") },
  { id: "local-author", label: "An author from your country" },
  { id: "non-binary-author", label: "A non-binary author" },
  { id: "multiple-narrators", label: "Several narrators" },
];

/** Squares that follow from where an author is from, where a book is set or what language it was written in. */
const DERIVED: Record<string, (k: BookCheck, b: BookFacts) => boolean> = {
  translated: (k, b) => {
    const read = languageCode(b.language);
    return read !== null && k.originalLanguage !== null && read !== k.originalLanguage;
  },
  "nordic-author": (k) => within(k.authorCountries, REGIONS.nordic),
  "african-author": (k) => within(k.authorCountries, REGIONS.africa),
  "latin-american-author": (k) => within(k.authorCountries, REGIONS.latinAmerica),
  "asian-author": (k) => within(k.authorCountries, REGIONS.asia),
  "middle-east-author": (k) => within(k.authorCountries, REGIONS.middleEast),
  "oceania-author": (k) => within(k.authorCountries, REGIONS.oceania),
  "eastern-europe-author": (k) => within(k.authorCountries, REGIONS.easternEurope),
  "two-countries": (k) => k.settings.length >= 2,
  "south-america-setting": (k) => within(k.settings, REGIONS.southAmerica),
  "africa-setting": (k) => within(k.settings, REGIONS.africa),
  "asia-setting": (k) => within(k.settings, REGIONS.asia),
  "scandinavia-setting": (k) => within(k.settings, REGIONS.scandinavia),
};
const within = (codes: string[], region: ReadonlySet<string>) => codes.some((c) => region.has(c));
const TRAIT_IDS = new Set<string>(TRAITS);

// ─── A reader's own squares ──────────────────────────────────────────────────

/** A square a reader wrote is kept on the card whole: its words, and what they mean if that could be worked out. */
const OWN = "own:";
export const MAX_SQUARE = 60;

/** `rule` is what it means: null when it was looked at and only the reader can tell, left out when nobody has looked yet. */
export function ownSquare(label: string, rule?: Rule | null): string {
  const l = label.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, MAX_SQUARE);
  return OWN + JSON.stringify(rule === undefined ? { l } : { l, r: rule });
}
export const isOwnSquare = (id: string) => id.startsWith(OWN);

type OwnCategory = Category & { own: Rule | null; lookedAt: boolean };
const ownCache = new Map<string, OwnCategory | null>();
function readOwn(id: string): OwnCategory | null {
  const known = ownCache.get(id);
  if (known !== undefined) return known;
  let out: OwnCategory | null = null;
  try {
    const { l, r } = JSON.parse(id.slice(OWN.length)) as { l?: unknown; r?: unknown };
    if (typeof l === "string" && l.trim() && l.length <= MAX_SQUARE) out = { id, label: l, own: r ? tidyRule(r) : null, lookedAt: r !== undefined };
  } catch {
    // Not one of ours: treated as unknown.
  }
  if (ownCache.size > 2000) ownCache.clear();
  ownCache.set(id, out);
  return out;
}

/** Keeps only the parts of a rule that mean something; null when nothing is left to go by. */
export function tidyRule(raw: unknown): Rule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const whole = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const rule: Rule = {
    forms: strings(r.forms).filter((f): f is Form => (FORMS as readonly string[]).includes(f)),
    authorFrom: countryCodes(r.authorFrom),
    setIn: countryCodes(r.setIn),
    writtenIn: [...new Set(strings(r.writtenIn).flatMap((l) => languageCode(l) ?? []))],
    yearFrom: whole(r.yearFrom, -3000, 2200),
    yearTo: whole(r.yearTo, -3000, 2200),
    minPages: whole(r.minPages, 1, 20_000),
    maxPages: whole(r.maxPages, 1, 20_000),
    topics: topicWords(r.topics, 30),
    squares: [...new Set(strings(r.squares))].filter((id) => BY_ID.has(id) && !readerDecides(id)).slice(0, 10),
  };
  // Part of it can't be told from a book: without that part the rule would count too much.
  if (strings(r.squares).length > 0 && rule.squares!.length === 0) return null;
  const kept = Object.fromEntries(Object.entries(rule).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== undefined))) as Rule;
  return Object.keys(kept).length > 0 ? kept : null;
}

/**
 * Whether a book is what a rule asks for. `unknown` is what to make of a part that can't be checked, because nobody
 * has looked the book up yet or its details are missing: "no" where only a clear answer will do, "maybe" to go and ask.
 */
export function judgeRule(rule: Rule, b: BookFacts, unknown: "no" | "maybe" = "no"): Verdict {
  const k = b.check?.known ? b.check : null;
  const parts: Verdict[] = [];
  const is = (known: boolean, ok: () => boolean) => parts.push(!known ? unknown : ok() ? "yes" : "no");
  if (rule.yearFrom !== undefined) is(b.year !== null, () => b.year! >= rule.yearFrom!);
  if (rule.yearTo !== undefined) is(b.year !== null, () => b.year! <= rule.yearTo!);
  if (rule.minPages !== undefined) is(b.pages !== null, () => b.pages! >= rule.minPages!);
  if (rule.maxPages !== undefined) is(b.pages !== null, () => b.pages! <= rule.maxPages!);
  if (rule.forms) is(Boolean(k?.form), () => rule.forms!.includes(k!.form!));
  if (rule.authorFrom) is(Boolean(k?.authorCountries.length), () => k!.authorCountries.some((c) => rule.authorFrom!.includes(c)));
  if (rule.setIn) is(k !== null, () => k!.settings.some((c) => rule.setIn!.includes(c)));
  if (rule.writtenIn) is(Boolean(k?.originalLanguage), () => rule.writtenIn!.includes(k!.originalLanguage!));
  if (rule.topics) {
    const re = wordsIn(rule.topics);
    parts.push(k?.topics.some((t) => re.test(t)) ? "yes" : b.subjects.some((s) => re.test(s)) ? "maybe" : k ? "no" : unknown);
  }
  if (rule.squares) {
    const each = rule.squares.map((id) => judge(id, b));
    parts.push(each.includes("yes") ? "yes" : each.includes("maybe") ? "maybe" : k ? "no" : unknown);
  }
  return parts.length === 0 || parts.includes("no") ? "no" : parts.includes("maybe") ? "maybe" : "yes";
}

/** Whether a book fits a square. Claude's answer counts where there is one; a catalogue's subjects are the next best thing. */
export function judge(id: string, b: BookFacts): Verdict {
  const c = category(id);
  if (!c) return "no";
  if (isOwnSquare(id)) {
    const rule = (c as OwnCategory).own;
    return rule ? judgeRule(rule, b) : "no";
  }
  const byDetails = c.rule?.(b) ?? false;
  if (b.check?.known) {
    const derived = DERIVED[id];
    if (derived) return derived(b.check, b) ? "yes" : byDetails ? "maybe" : "no";
    if (TRAIT_IDS.has(id)) return b.check.traits.includes(id) ? "yes" : byDetails ? "maybe" : "no";
  }
  return byDetails ? (c.hint ? "maybe" : "yes") : "no";
}

/** A square in the reader's own words that Claude hasn't worked out yet. */
export const notLookedAt = (id: string) => isOwnSquare(id) && !(category(id) as OwnCategory | undefined)?.lookedAt;

/** Only the reader can say what fits: Readmoth has nothing to go by. */
export function readerDecides(id: string): boolean {
  const c = category(id);
  if (!c) return true;
  if (isOwnSquare(id)) return !(c as OwnCategory).own;
  return !c.rule && !DERIVED[id] && !TRAIT_IDS.has(id);
}

const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} or ${items.at(-1)}` : (items[0] ?? ""));
const some = (items: string[], max = 4) => (items.length > max ? `${items.slice(0, max).join(", ")} and ${items.length - max} more` : list(items));
const nameOf = (type: "region" | "language") => {
  const names = new Intl.DisplayNames(["en"], { type });
  return (code: string) => names.of(code) ?? code;
};
const PLURAL: Record<Form, string> = {
  novel: "novels", novella: "novellas", "short stories": "short stories", poetry: "poetry", play: "plays", "graphic novel": "graphic novels",
  memoir: "memoirs", biography: "biographies", essays: "essays", "other nonfiction": "other nonfiction",
};
const year = (n: number) => (n < 0 ? `${-n} BC` : String(n));

/** What a rule counts, in words: "Novels or novellas, by an author from Japan". */
export function describeRule(rule: Rule): string {
  const country = nameOf("region");
  const parts = [rule.forms ? list(rule.forms.map((f) => PLURAL[f])) : "books"];
  if (rule.squares) parts.push(rule.squares.map((id) => `“${category(id)?.label}”`).join(" or "));
  if (rule.authorFrom) parts.push(`by an author from ${some(rule.authorFrom.map(country))}`);
  if (rule.setIn) parts.push(`set in ${some(rule.setIn.map(country))}`);
  if (rule.writtenIn) parts.push(`written in ${list(rule.writtenIn.map(nameOf("language")))}`);
  if (rule.topics) parts.push(`about ${some(rule.topics)}`);
  const { yearFrom: from, yearTo: to, minPages: min, maxPages: max } = rule;
  if (from !== undefined && to !== undefined) parts.push(from === to ? `from ${year(from)}` : `from ${year(from)} to ${year(to)}`);
  else if (from !== undefined) parts.push(`from ${year(from)} or later`);
  else if (to !== undefined) parts.push(`from ${year(to)} or earlier`);
  if (min !== undefined && max !== undefined) parts.push(`${min} to ${max} pages`);
  else if (min !== undefined) parts.push(`${min} pages or more`);
  else if (max !== undefined) parts.push(`${max} pages or fewer`);
  const text = parts.join(", ");
  return text[0]!.toUpperCase() + text.slice(1);
}

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export const FREE = "free";

export function category(id: string): Category | null {
  return id.startsWith(OWN) ? readOwn(id) : (BY_ID.get(id) ?? null);
}

const between = (from: string, to: string) => {
  const ids = CATEGORIES.map((c) => c.id);
  return ids.slice(ids.indexOf(from), ids.indexOf(to) + 1);
};

export const THEMES: Theme[] = [
  {
    id: "classic",
    name: "Classic Bingo",
    blurb: "A bit of everything: old and new, near and far, doorstops and slim ones.",
    categories: [
      "before-1700", "1800-1849", "1990s", "this-year", "century-old", "translated", "nordic-author", "african-author",
      "island-setting", "poetry", "science-fiction", "crime", "graphic-novel", "memoir", "nature-writing", "600-pages",
      "under-150", "colour-title", "animal-title", "owned-year", "gift", "second-hand", "author-of-colour", "debut",
      "prize-winner", "new-author", "reread", "recommended", "short-stories", "set-in-future", "number-title", "play",
    ],
  },
  { id: "time", name: "Time Traveller", blurb: "A square for every era, from before 1700 to this year.", categories: between("before-1700", "parents-era") },
  { id: "world", name: "Around the World", blurb: "Authors and settings from every corner of the map.", categories: between("translated", "place-in-title") },
  { id: "genre", name: "Genre Hopper", blurb: "Out of your comfort zone, one shelf at a time.", categories: between("poetry", "genre-never") },
  { id: "size", name: "Chunky & Tiny", blurb: "Doorstops, slim volumes and titles with a twist.", categories: between("600-pages", "doorstop-month") },
  { id: "shelves", name: "From My Shelves", blurb: "Read what you already own.", categories: between("owned-year", "bookplate") },
  { id: "voices", name: "Voices", blurb: "Read wider: whose stories, and who tells them.", categories: between("author-of-colour", "multiple-narrators") },
];

export function theme(id: string | null | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}

export type Rng = () => number;

/** A small seeded generator, so a card can be reproduced in tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CARD_SIZES = [3, 4, 5] as const;
export type CardSize = (typeof CARD_SIZES)[number];

/** Rows (and columns) of a card, from how many squares it has. */
export function cardSize(card: readonly string[]): CardSize {
  const n = Math.round(Math.sqrt(card.length));
  return (CARD_SIZES as readonly number[]).includes(n) && n * n === card.length ? (n as CardSize) : 5;
}

/** Odd cards have a free space in the middle; a 4×4 card has none. */
export function freeSquare(size: number): number | null {
  return size % 2 === 1 ? (size * size - 1) / 2 : null;
}

/** Squares that need a book. */
export function squaresToFill(card: readonly string[]) {
  return card.filter((id) => id !== FREE).length;
}

function pickFrom(pool: string[], taken: string[], rng: Rng): string | null {
  const usedGroups = new Set(taken.map((id) => category(id)?.group).filter(Boolean));
  const usedLabels = new Set(taken.map((id) => category(id)?.label.toLowerCase()));
  const options = pool.filter((id) => !taken.includes(id) && !usedLabels.has(category(id)?.label.toLowerCase()) && !usedGroups.has(category(id)?.group ?? `#${id}`));
  if (options.length === 0) return null;
  return options[Math.floor(rng() * options.length)]!;
}

/** Different squares from the theme, no two from the same group, with a free middle on odd sizes. */
export function randomCard(themeId: ThemeId, size: CardSize = 5, rng: Rng = Math.random): string[] {
  const pool = theme(themeId).categories;
  // Top up from everything else if a theme is ever smaller than a card.
  const fallback = CATEGORIES.map((c) => c.id);
  const free = freeSquare(size);
  const card: string[] = [];
  for (let i = 0; i < size * size; i++) {
    if (i === free) {
      card.push(FREE);
      continue;
    }
    const id = pickFrom(pool, card, rng) ?? pickFrom(fallback, card, rng);
    if (!id) throw new Error("Not enough bingo categories");
    card.push(id);
  }
  return card;
}

/** Deals a card that keeps some squares and fills up from a pool, then from everything else. */
export function dealCard(keep: string[], pool: string[], size: CardSize, rng: Rng = Math.random): string[] {
  const need = size * size - (freeSquare(size) === null ? 0 : 1);
  // When not all of them fit, the reader's own squares are the last to go.
  const kept = keep.filter((id) => id !== FREE);
  const stay = kept.length > need ? new Set([...kept].sort((a, b) => Number(isOwnSquare(b)) - Number(isOwnSquare(a))).slice(0, need)) : new Set(kept);
  const squares = kept.filter((id) => stay.has(id));
  while (squares.length < need) {
    const id = pickFrom(pool, squares, rng) ?? pickFrom(CATEGORIES.map((c) => c.id), squares, rng);
    if (!id) throw new Error("Not enough bingo categories");
    squares.push(id);
  }
  const free = freeSquare(size);
  return free === null ? squares : [...squares.slice(0, free), FREE, ...squares.slice(free)];
}

/** Another square from a pool, for one the reader doesn't want. Null when the pool has nothing new. */
export function otherSquare(card: string[], square: number, pool: string[], rng: Rng = Math.random): string | null {
  return pickFrom(pool.filter((id) => id !== card[square]), card.filter((id, i) => i !== square && id !== FREE), rng);
}

/** A card is 9, 16 or 25 known, different category ids, with the free space in the middle of odd sizes. */
export function isValidCard(card: unknown): card is string[] {
  if (!Array.isArray(card) || !card.every((id) => typeof id === "string")) return false;
  const size = Math.round(Math.sqrt(card.length));
  if (!(CARD_SIZES as readonly number[]).includes(size) || size * size !== card.length) return false;
  const free = freeSquare(size);
  return (
    card.every((id, i) => (i === free ? id === FREE : category(id) !== null)) &&
    new Set(card.map((id) => category(id)?.label.toLowerCase() ?? id)).size === card.length
  );
}

/** Rows, columns and both diagonals of a square card. */
export function cardLines(size: number): number[][] {
  const idx = [...Array(size).keys()];
  return [
    ...idx.map((r) => idx.map((c) => r * size + c)),
    ...idx.map((c) => idx.map((r) => r * size + c)),
    idx.map((i) => i * size + i),
    idx.map((i) => i * size + (size - 1 - i)),
  ];
}

/** Complete lines, given the filled squares (a free middle always counts). */
export function completedLines(filled: Set<number>, size: number = 5): number[][] {
  const free = freeSquare(size);
  return cardLines(size).filter((line) => line.every((i) => i === free || filled.has(i)));
}

/** The theme a square's colour comes from: its own theme, not Classic, which borrows from all of them. */
export function categoryTheme(id: string): ThemeId | null {
  return THEMES.find((t) => t.id !== "classic" && t.categories.includes(id))?.id ?? null;
}

/** Squares on the card this book could fill, as far as we can tell. The rest are the reader's call. */
export function fittingSquares(card: string[], facts: BookFacts): number[] {
  return card.flatMap((id, i) => (judge(id, facts) !== "no" ? [i] : []));
}

/** Squares this book fills beyond doubt, so it can go on the card without asking. */
export function certainSquares(card: string[], facts: BookFacts): number[] {
  return card.flatMap((id, i) => (judge(id, facts) === "yes" ? [i] : []));
}

export type Fill = { workId: string; squares: number[] };

/**
 * Puts books on open squares, as many as will go, earlier ones first. A book that fits several takes the one
 * that completes a line, else the one the fewest other books could fill (`demand`). Books already on the card stay put.
 */
export function assignSquares(size: number, filled: Set<number>, books: Fill[], demand: Map<number, number>): Map<string, number> {
  const on = new Map<number, Fill>();
  const linesWith = (i: number) => {
    const now = new Set([...filled, ...on.keys()]);
    const before = completedLines(now, size).length;
    return completedLines(now.add(i), size).length - before;
  };
  const place = (b: Fill, tried: Set<number>): boolean => {
    const best = b.squares
      .filter((i) => !tried.has(i))
      .map((i) => ({ i, lines: linesWith(i), demand: demand.get(i) ?? 0 }))
      .sort((x, y) => y.lines - x.lines || x.demand - y.demand || x.i - y.i)
      .map((x) => x.i);
    const free = best.find((i) => !on.has(i));
    if (free !== undefined) {
      on.set(free, b);
      return true;
    }
    for (const i of best) {
      // Another of these books is on it: see if that one can go elsewhere.
      tried.add(i);
      if (place(on.get(i)!, tried)) {
        on.set(i, b);
        return true;
      }
    }
    return false;
  };
  for (const b of books) place(b, new Set());
  return new Map([...on].map(([i, b]) => [b.workId, i]));
}
