
const STOP_WORDS = new Set([
  "quali", "quale", "sono", "della", "delle", "dello",
  "degli", "del", "dei", "che", "cosa", "come", "quando",
  "dove", "perche", "oggi", "ieri", "domani", "notizie",
  "notizia", "articoli", "articolo", "news", "principali",
  "principale", "ultime", "ultimi", "sulle", "sulla",
  "sullo", "sugli", "per", "con", "tra", "fra", "gli",
  "dalla", "dalle", "dallo", "italia", "italiano",
  "italiana", "italiani", "italiane", "puoi", "potresti",
  "cerca", "cercare", "cercami", "trovare", "trova",
  "anche", "precedenti", "precedente", "passati", "passate",
  "giorni", "date", "data", "pubblicati", "pubblicate",
  "parlami", "dimmi", "fammi", "spiega", "spiegami",
  "vorrei", "sapere", "informazioni", "aggiornamenti",
  "pertinenti", "riguardo", "riguardanti", "argomento",
  "approfondisci", "approfondire", "puoi", "per favore"
]);

function normalizeText(message) {
  return String(message || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[?!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NEWS_KEYWORDS = [
  "notizie", "news", "attualita", "politica", "economia",
  "cronaca", "sport", "esteri", "guerra", "elezioni",
  "governo", "calcio", "tecnologia", "ambiente", "finanza",
  "mercati", "italia", "mondo", "articoli", "giornalismo"
];

const NEWS_PATTERNS = [
  /cosa e successo/,
  /cosa succede/,
  /ultime notizie/,
  /notizie di oggi/,
  /parlami di/,
  /aggiornamenti su/,
  /novita su/,
  /che cosa e successo/,
  /cerca(le)? notizie/,
  /cerca(re)? articoli/,
  /cercami articoli/,
  /trova(re)? articoli/,
  /cerca informazioni su/,
  /cerca notizie pertinenti/,
  /cerca notizie su/
];

const FOLLOW_UP_PATTERNS = [
  /puoi cercare/,
  /cerca anche/,
  /anche in date/,
  /date precedenti/,
  /giorni precedenti/,
  /altre fonti/,
  /altri articoli/,
  /altre notizie/,
  /e ieri/,
  /e l.altro ieri/,
  /nei giorni precedenti/,
  /approfondisci/,
  /approfondire/,
  /dimmi di piu/,
  /cos.altro/,
  /ci sono altri/,
  /senza limitarti/,
  /senza limite/,
  /date passate/,
  /giorni passati/,
  /qualsiasi data/
];

export function isFollowUpRequest(message) {
  const text = normalizeText(message);
  return FOLLOW_UP_PATTERNS.some(pattern => pattern.test(text));
}

function extractTopicFromMessage(message) {
  let text = normalizeText(message);

  // Rimuove le formule introduttive più comuni.
  text = text
    .replace(/parlami di/g, " ")
    .replace(/cerca notizie pertinenti/g, " ")
    .replace(/cerca notizie/g, " ")
    .replace(/cerca articoli/g, " ")
    .replace(/trovami news/g, " ")
    .replace(/trovami notizie/g, " ")
    .replace(/notizie pertinenti/g, " ")
    .replace(/informazioni su/g, " ")
    .replace(/aggiornamenti su/g, " ");

  return text
    .split(" ")
    .filter(word =>
      word.length > 2 &&
      !STOP_WORDS.has(word) &&
      !/^\d+$/.test(word)
    )
    .join(" ")
    .trim();
}

function hasExplicitNewsIntent(message) {
  const text = normalizeText(message);

  return NEWS_KEYWORDS.some(keyword =>
    text.includes(keyword)
  ) || NEWS_PATTERNS.some(pattern => pattern.test(text));
}

function getPreviousNewsQuery(history = []) {
  if (!Array.isArray(history)) {
    return "";
  }

  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];

    if (item?.role !== "user" || !item.content) {
      continue;
    }

    const previousMessage = String(item.content).trim();

    if (isFollowUpRequest(previousMessage)) {
      continue;
    }

    if (hasExplicitNewsIntent(previousMessage)) {
      const topic = extractTopicFromMessage(previousMessage);

      if (topic) {
        return topic;
      }
    }
  }

  return "";
}

export function classifyIntent(message, history = []) {
  if (hasExplicitNewsIntent(message)) {
    return "NEWS";
  }

  if (isFollowUpRequest(message) && getPreviousNewsQuery(history)) {
    return "NEWS";
  }

  return "GENERAL";
}

export function extractSearchTopic(message, history = []) {
  if (isFollowUpRequest(message)) {
    const previousTopic = getPreviousNewsQuery(history);

    if (previousTopic) {
      return previousTopic;
    }
  }

  return extractTopicFromMessage(message);
}
