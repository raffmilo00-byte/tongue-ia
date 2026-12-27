
import logger from "./utils/logger.js";

const GNEWS_URL = "https://gnews.io/api/v4/search";

// Converte la query in parole chiave semplici,
// evitando errori di sintassi nell'API GNews.
function normalizeSearchQuery(query) {
  return String(query || "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(AND|OR|NOT)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchArticles(query, from, to) {
  const apiKey = process.env.GNEWS_API_KEY;

  if (!apiKey) {
    throw new Error("Chiave API GNews non configurata.");
  }

  const searchQuery = normalizeSearchQuery(query);

  if (!searchQuery) {
    throw new Error("La query di ricerca è vuota.");
  }

  if (searchQuery.length > 200) {
    throw new Error("La query di ricerca supera i 200 caratteri consentiti da GNews.");
  }

  const params = new URLSearchParams({
    q: searchQuery,
    lang: "it",
    country: "it",
    max: "10",
    sortby: "publishedAt"
  });

  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const response = await fetch(`${GNEWS_URL}?${params}`, {
    method: "GET",
    headers: {
      "X-Api-Key": apiKey
    },
    signal: AbortSignal.timeout(30000)
  });

  const responseText = await response.text();

  let data;

  try {
    data = JSON.parse(responseText);
  } catch {
    data = {};
  }

  if (!response.ok) {
    const providerErrors = data.errors;

    const providerMessage = Array.isArray(providerErrors)
      ? providerErrors.join("; ")
      : typeof providerErrors === "object" && providerErrors !== null
        ? Object.entries(providerErrors)
            .map(([field, message]) => `${field}: ${message}`)
            .join("; ")
        : typeof providerErrors === "string"
          ? providerErrors
          : "GNews non ha fornito ulteriori dettagli.";

    logger.error(
      {
        statusCode: response.status,
        providerMessage,
        queryLength: searchQuery.length
      },
      "Errore nella richiesta a GNews"
    );

    throw new Error(`Errore GNews (${response.status}): ${providerMessage}`);
  }

  return (data.articles || []).map(article => ({
    title: article.title || "",
    description: article.description || "",
    content: article.content || "",
    url: article.url || "",
    publishedAt: article.publishedAt || "",
    source: article.source?.name || "Fonte non disponibile"
  }));
}

function validateDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Formato data non valido. Usa YYYY-MM-DD.");
  }

  const parsedDate = new Date(`${date}T00:00:00Z`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw new Error("La data selezionata non è valida.");
  }
}

function getItalianDate(isoDate) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(isoDate));
}

function getItalianDayRange(date) {
  const [year, month, day] = date.split("-").map(Number);

  const getOffset = timestamp => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Rome",
      timeZoneName: "longOffset"
    }).formatToParts(new Date(timestamp));

    const offset = parts.find(
      part => part.type === "timeZoneName"
    ).value;

    const match = offset.match(/GMT([+-])(\d{2}):(\d{2})/);

    if (!match) return 0;

    const sign = match[1] === "+" ? 1 : -1;

    return sign * (
      Number(match[2]) * 60 + Number(match[3])
    );
  };

  const utcMidnight = Date.UTC(year, month - 1, day);
  const offset = getOffset(utcMidnight);

  const start = utcMidnight - offset * 60 * 1000;
  const end = start + 24 * 60 * 60 * 1000 - 1000;

  return {
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString()
  };
}

export async function searchNews(query, date) {
  if (!process.env.GNEWS_API_KEY) {
    throw new Error("Chiave API GNews non configurata.");
  }

  if (!query || typeof query !== "string" || !query.trim()) {
    throw new Error("Inserisci un argomento da cercare.");
  }

  const searchQuery = normalizeSearchQuery(query);

  if (!searchQuery) {
    throw new Error("Non è stato possibile ricavare parole chiave valide.");
  }

  let articles;

  if (date) {
    validateDate(date);

    const { from, to } = getItalianDayRange(date);

    const results = await fetchArticles(searchQuery, from, to);

    articles = results.filter(article =>
      article.publishedAt &&
      getItalianDate(article.publishedAt) === date
    );
  } else {
    articles = await fetchArticles(searchQuery);
  }

  articles.fallbackUsed = false;

  logger.info(
    {
      articleCount: articles.length,
      dateFiltered: Boolean(date)
    },
    "Ricerca GNews completata"
  );

  return articles;
}
