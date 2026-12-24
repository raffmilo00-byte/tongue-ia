
const GNEWS_URL = "https://gnews.io/api/v4/search";

// Parole che non aiutano a identificare l'argomento della notizia.
const STOP_WORDS = new Set([
  "quali", "quale", "sono", "era", "erano", "stato", "stata",
  "stati", "state", "della", "delle", "dello", "degli",
  "delle", "del", "dei", "dai", "dalle", "dagli",
  "che", "cosa", "come", "quando", "dove", "perche",
  "perché", "oggi", "ieri", "ultime", "ultimi",
  "notizie", "notizia", "principali", "principale",
  "aggiornamenti", "aggiornamento", "succede", "successo",
  "accaduto", "accadute", "accaduti", "spiegami",
  "raccontami", "dimmi", "mostrami", "cerca", "trova",
  "fammi", "vedere", "vorrei", "sapere", "parlami",
  "approfondisci", "approfondire", "informazioni",
  "informazione", "relative", "relativi", "riguardo",
  "sulle", "sulla", "sullo", "sugli", "sui",
  "della", "nell", "nella", "nelle", "nello",
  "degli", "degli", "italiana", "italiano"
]);

// Normalizza il testo e rimuove le espressioni introduttive.
function cleanSearchQuery(query) {
  let cleaned = query
    .trim()
    .toLowerCase()
    .replace(/[?!.,;:()"'“”]/g, " ")
    .replace(/\s+/g, " ")
    .replace(
      /^(quali sono|quali erano|quali|dimmi|mostrami|cerca|trova|fammi vedere|spiegami|raccontami|parlami di|vorrei sapere|puoi dirmi|mi puoi dire)\s+/i,
      ""
    );

  const words = cleaned
    .split(" ")
    .filter(word => word.length > 2 && !STOP_WORDS.has(word));

  // Se la domanda è breve, conserva l'intero argomento.
  if (words.length <= 4) {
    return words.join(" ").trim();
  }

  // Per domande lunghe conserva le parole più significative.
  return words.slice(0, 6).join(" ").trim();
}

// Recupera gli articoli da GNews.
async function fetchArticles(query, from, to) {
  const apiKey = process.env.GNEWS_API_KEY;

  const params = new URLSearchParams({
    q: query,
    lang: "it",
    country: "it",
    max: "10",
    sortby: "publishedAt"
  });

  if (from) params.set("from", from);
  if (to) params.set("to", to);

  console.log("URL GNEWS:", `${GNEWS_URL}?${params}`);

  const response = await fetch(`${GNEWS_URL}?${params}`, {
    headers: {
      "X-Api-Key": apiKey
    }
  });

  if (!response.ok) {
    const errorBody = await response.text();

    if (response.status === 429) {
      throw new Error(
        "GNews ha raggiunto il limite di richieste. Attendi qualche secondo e riprova."
      );
    }

    console.error("Risposta GNews:", errorBody);
    throw new Error(`Errore GNews: ${response.status}`);
  }

  const data = await response.json();

  console.log("ARTICOLI TROVATI:", data.articles?.length ?? 0);

  const articles = (data.articles || []).map(article => ({
    title: article.title || "",
    description: article.description || "",
    content: article.content || "",
    url: article.url || "",
    publishedAt: article.publishedAt || "",
    source: article.source?.name || "Fonte non disponibile"
  }));

  articles.forEach((article, index) => {
    console.log(
      `ARTICOLO ${index + 1}: ${article.title} | ${article.publishedAt}`
    );
  });

  return articles;
}

// Verifica una data nel formato YYYY-MM-DD.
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

// Ricerca delle notizie.
export async function searchNews(query, date) {
  const apiKey = process.env.GNEWS_API_KEY;

  if (!apiKey) {
    throw new Error("Chiave API GNews non configurata.");
  }

  if (!query || typeof query !== "string" || !query.trim()) {
    throw new Error("Inserisci un argomento da cercare.");
  }

  const searchQuery = cleanSearchQuery(query);

  if (!searchQuery) {
    throw new Error("Inserisci un argomento valido da cercare.");
  }

  console.log("DOMANDA ORIGINALE:", query);
  console.log("ARGOMENTO GNEWS:", searchQuery);

  // Ricerca senza data.
  if (!date) {
    const articles = await fetchArticles(searchQuery);
    articles.fallbackUsed = false;
    return articles;
  }

  validateDate(date);

  // Prima ricerca: data selezionata.
  const exactArticles = await fetchArticles(
    searchQuery,
    `${date}T00:00:00Z`,
    `${date}T23:59:59Z`
  );

  if (exactArticles.length > 0) {
    exactArticles.fallbackUsed = false;
    return exactArticles;
  }

  console.log(
    "Nessun articolo nella data selezionata. Cerco nei 7 giorni precedenti."
  );

  const selectedDate = new Date(`${date}T00:00:00Z`);
  const previousDate = new Date(selectedDate);

  previousDate.setUTCDate(previousDate.getUTCDate() - 7);

  const previousDateString = previousDate.toISOString().slice(0, 10);

  await new Promise(resolve => setTimeout(resolve, 1200));

  // Seconda ricerca: sette giorni precedenti.
  const previousArticles = await fetchArticles(
    searchQuery,
    `${previousDateString}T00:00:00Z`,
    `${date}T00:00:00Z`
  );

  const filteredArticles = previousArticles.filter(article => {
    const articleDate = article.publishedAt?.slice(0, 10);

    return (
      articleDate &&
      articleDate >= previousDateString &&
      articleDate < date
    );
  });

  filteredArticles.fallbackUsed = filteredArticles.length > 0;

  console.log(
    "ARTICOLI PRECEDENTI UTILIZZABILI:",
    filteredArticles.length
  );

  return filteredArticles;
}
