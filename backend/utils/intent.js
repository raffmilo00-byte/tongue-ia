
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
  "vorrei", "sapere", "informazioni", "aggiornamenti"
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
  /cerca informazioni su/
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
  /ci sono altri/
];

export function isFollowUpRequest(message) {
  const text = normalizeText(message);
  return FOLLOW_UP_PATTERNS.some(pattern => pattern.test(text));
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

function hasExplicitNewsIntent(message) {
  const text = normalizeText(message);

  const hasKeyword = NEWS_KEYWORDS.some(keyword =>
    text.includes(keyword)
  );

  const hasPattern = NEWS_PATTERNS.some(pattern =>
    pattern.test(text)
  );

  return hasKeyword || hasPattern;
}

function extractTopicFromMessage(message) {
  return normalizeText(message)
    .split(" ")
    .filter(word =>
      word.length > 2 &&
      !STOP_WORDS.has(word) &&
      !/^\d+$/.test(word)
    )
    .join(" ")
    .trim();
}

// Classifica il tipo di richiesta, tenendo conto della conversazione.
export function classifyIntent(message, history = []) {
  if (hasExplicitNewsIntent(message)) {
    return "NEWS";
  }

  if (isFollowUpRequest(message) && getPreviousNewsQuery(history)) {
    return "NEWS";
  }

  return "GENERAL";
}

// Estrae l'argomento della ricerca.
// Per una richiesta di continuazione recupera l'argomento precedente.
export function extractSearchTopic(message, history = []) {
  if (isFollowUpRequest(message)) {
    const previousTopic = getPreviousNewsQuery(history);

    if (previousTopic) {
      return previousTopic;
    }
  }

  return extractTopicFromMessage(message);
}
