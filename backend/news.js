
const GNEWS_URL = "https://gnews.io/api/v4/search";

// Prepara la richiesta eliminando le espressioni introduttive.
function cleanSearchQuery(query) {
  return query
    .trim()
    .replace(/^(quali sono|quali erano|dimmi|mostrami|cerca|trova|fammi vedere)\s+/i, "")
    .replace(/[?!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

  if (from) {
    params.set("from", from);
  }

  if (to) {
    params.set("to", to);
  }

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

  console.log(
    "ARTICOLI TROVATI:",
    data.articles?.length ?? 0
  );

  const articles = (data.articles || []).map(article => ({
    title: article.title || "",
    description: article.description || "",
    content: article.content || "",
    url: article.url || "",
    publishedAt: article.publishedAt || "",
    source: article.source?.name || "Fonte non disponibile"
  }));

  // Mostra nel terminale i titoli ricevuti per facilitare i controlli.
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

  console.log("ARGOMENTO GNEWS:", searchQuery);

  // Se non viene specificata una data, cerca le notizie più recenti.
  if (!date) {
    const articles = await fetchArticles(searchQuery);

    articles.fallbackUsed = false;

    return articles;
  }

  validateDate(date);

  // Prima ricerca: soltanto la data selezionata.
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
    "Nessun articolo trovato nella data selezionata. Cerco nei 7 giorni precedenti."
  );

  // Calcola l'inizio dell'intervallo precedente.
  const selectedDate = new Date(`${date}T00:00:00Z`);

  const previousDate = new Date(selectedDate);
  previousDate.setUTCDate(previousDate.getUTCDate() - 7);

  const previousDateString = previousDate
    .toISOString()
    .slice(0, 10);

  // Rispetta il limite di richieste di GNews.
  await new Promise(resolve => setTimeout(resolve, 1200));

  // Seconda ricerca: esclusivamente i 7 giorni precedenti.
  const previousArticles = await fetchArticles(
    searchQuery,
    `${previousDateString}T00:00:00Z`,
    `${date}T00:00:00Z`
  );

  // Controllo ulteriore delle date.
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
