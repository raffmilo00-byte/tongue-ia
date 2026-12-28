import {
  INTERPRETATION_PROMPT,
  RELEVANCE_PROMPT,
  NEWS_SUMMARY_PROMPT
} from "../prompts/aiPrompts.js";

import {
  classifyIntent,
  extractSearchTopic,
  isFollowUpRequest
} from "../utils/intent.js";

import logger from "../utils/logger.js";

const MODEL = "@cf/zai-org/glm-4.7-flash";

const STOP_WORDS = new Set([
  "quali", "quale", "sono", "della", "delle", "dello",
  "degli", "del", "dei", "che", "cosa", "come", "quando",
  "dove", "perche", "oggi", "ieri", "notizie", "notizia",
  "articoli", "articolo", "news", "principali", "principale",
  "ultime", "ultimi", "sulle", "sulla", "sullo", "sugli",
  "per", "con", "tra", "fra", "gli", "dalla", "dalle",
  "dallo", "italia", "italiano", "italiana", "italiani",
  "italiane", "puoi", "potresti", "cerca", "cercare",
  "cercami", "trova", "trovare", "anche", "precedenti",
  "precedente", "passati", "passate", "giorni", "date",
  "data", "pubblicati", "pubblicate", "parlami", "dimmi",
  "fammi", "spiega", "spiegami", "vorrei", "sapere",
  "recenti", "recente", "attuali", "attuale", "aggiornate",
  "aggiornati", "e", "in", "su", "sul", "sulla", "altre",
  "altri", "altro", "altra"
]);

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fallbackRelevantArticles(query, articles) {
  const keywords = normalizeText(query)
    .split(" ")
    .filter(word => word.length > 2 && !STOP_WORDS.has(word));

  if (keywords.length === 0) {
    return [];
  }

  const scoredArticles = articles.map(article => {
    const title = normalizeText(article.title);
    const description = normalizeText(article.description);
    const searchableText = `${title} ${description}`;

    const matchedKeywords = keywords.filter(keyword =>
      searchableText.includes(keyword)
    );

    const titleMatches = keywords.filter(keyword =>
      title.includes(keyword)
    );

    return {
      article,
      score: matchedKeywords.length + titleMatches.length
    };
  });

  return scoredArticles
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(item => item.article);
}

function removeDuplicateArticles(articles) {
  const seenTitles = new Set();
  const uniqueArticles = [];

  for (const article of articles) {
    const normalizedTitle = normalizeText(article.title)
      .split(" ")
      .filter(word => word.length > 2)
      .sort()
      .join(" ");

    if (!normalizedTitle || seenTitles.has(normalizedTitle)) {
      continue;
    }

    seenTitles.add(normalizedTitle);
    uniqueArticles.push(article);
  }

  return uniqueArticles;
}

function extractJson(text) {
  const cleaned = String(text || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    throw new Error("Risposta AI priva di JSON valido.");
  }

  return JSON.parse(jsonMatch[0]);
}

// Invio delle richieste a Cloudflare Workers AI.
export async function askCloudflare(messages) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error("Credenziali Cloudflare mancanti.");
  }

  const cloudflareUrl =
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`;

  const requestBody = {
    messages,
    stream: false,
    max_completion_tokens: 2048,
    temperature: 0.2,
    chat_template_kwargs: {
      enable_thinking: false
    }
  };

  const response = await fetch(cloudflareUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(90000)
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `Cloudflare ha restituito una risposta non JSON (HTTP ${response.status}).`
    );
  }

  if (!response.ok || data.success === false) {
    logger.error(
      {
        statusCode: response.status,
        errors: data.errors?.map(item => ({
          code: item.code,
          message: item.message
        }))
      },
      "Richiesta Cloudflare non riuscita"
    );

    throw new Error(`Errore Cloudflare AI (${response.status}).`);
  }

  const result = data.result || {};

  const content =
    result.choices?.[0]?.message?.content ??
    result.response ??
    data.response ??
    null;

  if (typeof content === "string" && content.trim()) {
    return content;
  }

  logger.error(
    {
      resultKeys: Object.keys(result),
      responseKeys: Object.keys(data),
      choiceKeys: Object.keys(result.choices?.[0] || {}),
      messageKeys: Object.keys(result.choices?.[0]?.message || {}),
      finishReason: result.choices?.[0]?.finish_reason,
      contentType: typeof content,
      contentKeys:
        content && typeof content === "object"
          ? Object.keys(content)
          : []
    },
    "Formato della risposta Cloudflare non riconosciuto"
  );

  throw new Error("Cloudflare non ha restituito una risposta valida.");
}

// Interpreta la richiesta considerando anche la cronologia.
export async function interpretUserRequest(message, history = []) {
  const recentHistory = Array.isArray(history)
    ? history.slice(-8).filter(item =>
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      )
    : [];

  // Prima si applica il riconoscimento deterministico.
  // Se la richiesta è NEWS, non si rischia che l'AI la classifichi GENERAL.
  const localIntent = classifyIntent(message, history);

  if (localIntent === "NEWS") {
    const searchQuery = extractSearchTopic(message, history);

    if (searchQuery) {
      return {
        intent: "NEWS",
        searchQuery
      };
    }
  }

  // Per le richieste non riconosciute localmente si utilizza Cloudflare.
  try {
    const result = await askCloudflare([
      {
        role: "system",
        content: `${INTERPRETATION_PROMPT}

REGOLE AGGIUNTIVE:
- Considera sempre la cronologia della conversazione.
- Se l'utente fa riferimento a una ricerca precedente, mantieni il suo argomento.
- Richieste come "cerca anche in date precedenti", "trova altri articoli",
  "cerca altre fonti" e "approfondisci" sono NEWS se si riferiscono
  a una precedente ricerca di notizie.
- Non classificare come GENERAL una richiesta di continuazione
  soltanto perché non contiene la parola "notizie".
- Per NEWS, searchQuery deve contenere l'argomento della ricerca,
  non istruzioni sulla data o sulla conversazione.
- Per GENERAL, searchQuery deve essere una stringa vuota.
- Restituisci esclusivamente JSON valido nel formato:
  {"intent":"NEWS","searchQuery":"argomento"}
  oppure:
  {"intent":"GENERAL","searchQuery":""}`
      },
      ...recentHistory,
      {
        role: "user",
        content: message
      }
    ]);

    const parsed = extractJson(result);

    if (!["NEWS", "GENERAL"].includes(parsed.intent)) {
      throw new Error("Tipo di richiesta non riconosciuto.");
    }

    if (
      parsed.intent === "NEWS" &&
      (
        typeof parsed.searchQuery !== "string" ||
        !parsed.searchQuery.trim()
      )
    ) {
      throw new Error("Argomento di ricerca non valido.");
    }

    let searchQuery =
      parsed.intent === "NEWS"
        ? parsed.searchQuery.trim()
        : "";

    if (
      parsed.intent === "NEWS" &&
      isFollowUpRequest(message)
    ) {
      const previousTopic = extractSearchTopic(message, history);

      if (previousTopic) {
        searchQuery = previousTopic;
      }
    }

    return {
      intent: parsed.intent,
      searchQuery
    };

  } catch (error) {
    logger.warn(
      { error: error.message },
      "Interpretazione AI non riuscita: utilizzo il sistema di ripiego."
    );

    const fallbackIntent = classifyIntent(message, history);

    return {
      intent: fallbackIntent,
      searchQuery:
        fallbackIntent === "NEWS"
          ? extractSearchTopic(message, history)
          : ""
    };
  }
}

// Seleziona gli articoli realmente pertinenti.
export async function filterRelevantArticles(query, articles) {
  if (!Array.isArray(articles) || articles.length === 0) {
    return [];
  }

  const localArticles = fallbackRelevantArticles(query, articles);

  logger.info(
    {
      localArticleCount: localArticles.length,
      totalArticles: articles.length
    },
    "Controllo locale degli articoli completato"
  );

  const articleDescriptions = articles.map((article, index) => `
ARTICOLO ${index + 1}
Titolo: ${article.title || "Non disponibile"}
Descrizione: ${article.description || "Non disponibile"}
Fonte: ${article.source || "Non disponibile"}
Data: ${article.publishedAt || "Non disponibile"}
  `).join("\n");

  try {
    const selection = await askCloudflare([
      {
        role: "system",
        content: RELEVANCE_PROMPT
      },
      {
        role: "user",
        content: `Argomento richiesto: ${query}

Seleziona esclusivamente gli articoli realmente pertinenti
all'argomento richiesto.

REGOLE:
- Valuta sia il titolo sia la descrizione.
- Considera il significato complessivo della notizia.
- Non richiedere che le parole della ricerca siano presenti
  esattamente nel titolo.
- Per una ricerca sulla politica italiana, considera le notizie
  relative a partiti, governo, Parlamento, elezioni, decisioni
  politiche e politica estera italiana.
- Non selezionare articoli che parlano di argomenti diversi,
  anche se contengono riferimenti occasionali alle parole cercate.
- Non confondere la politica sportiva con la politica nazionale.
- Se nessun articolo è pertinente, restituisci un array vuoto.

Restituisci esclusivamente un JSON valido con questa struttura:
{"relevant":[1,2]}

Usa gli indici degli articoli qui sotto. Non aggiungere testo
prima o dopo il JSON.

ARTICOLI:
${articleDescriptions}`
      }
    ]);

    const parsedSelection = extractJson(selection);

    if (!Array.isArray(parsedSelection.relevant)) {
      throw new Error("Formato della selezione AI non valido.");
    }

    const validIndexes = [
      ...new Set(
        parsedSelection.relevant.filter(
          index =>
            Number.isInteger(index) &&
            index >= 1 &&
            index <= articles.length
        )
      )
    ];

    const aiArticles = validIndexes.map(
      index => articles[index - 1]
    );

    if (aiArticles.length === 0) {
      logger.info("Nessun articolo confermato dall'AI.");
      return [];
    }

    const uniqueArticles = removeDuplicateArticles(aiArticles);

    logger.info(
      { relevantArticleCount: uniqueArticles.length },
      "Selezione degli articoli AI completata"
    );

    return uniqueArticles;

  } catch (error) {
    logger.warn(
      { error: error.message },
      "Selezione AI non riuscita: utilizzo il controllo locale."
    );

    const fallbackArticles = removeDuplicateArticles(localArticles);

    logger.info(
      { fallbackArticleCount: fallbackArticles.length },
      "Controllo locale di ripiego completato"
    );

    return fallbackArticles;
  }
}

// Costruisce il contesto degli articoli.
function buildArticleContext(articles) {
  return articles.map((article, index) => `
ARTICOLO [${index + 1}]

Titolo: ${article.title || "Titolo non disponibile"}
Fonte: ${article.source || "Fonte non disponibile"}
Data: ${article.publishedAt || "Data non disponibile"}
Descrizione: ${article.description || "Descrizione non disponibile"}
Contenuto: ${article.content || "Contenuto non disponibile"}
  `).join("\n\n");
}

// Genera il riepilogo delle notizie.
export async function generateNewsSummary(
  query,
  date,
  articles,
  fallbackUsed
) {
  if (!Array.isArray(articles) || articles.length === 0) {
    return "Non sono state trovate notizie sufficientemente pertinenti.";
  }

  const uniqueArticles = removeDuplicateArticles(articles);
  const articleContext = buildArticleContext(uniqueArticles);

  let dateNotice;

  if (!date) {
    dateNotice = "La ricerca non è limitata a una data specifica.";
  } else if (fallbackUsed) {
    dateNotice =
      `Non sono state trovate notizie pertinenti pubblicate il ${date}. Gli articoli recuperati sono precedenti a questa data.`;
  } else {
    dateNotice =
      `Gli articoli recuperati sono relativi alla data selezionata: ${date}.`;
  }

  const summary = await askCloudflare([
    {
      role: "system",
      content: NEWS_SUMMARY_PROMPT
    },
    {
      role: "user",
      content: `Argomento richiesto: ${query}

Data selezionata: ${date || "Nessun filtro: qualsiasi data"}

${dateNotice}

ISTRUZIONI AGGIUNTIVE:
- Individua eventuali articoli che raccontano la stessa vicenda.
- Non ripetere le stesse informazioni.
- Se più fonti riportano lo stesso fatto, puoi riunirle in un unico punto, citando tutte le fonti pertinenti.
- Mantieni distinti gli eventi realmente diversi.
- Non confondere dichiarazioni personali e fatti accertati.
- Non attribuire a una fonte informazioni contenute soltanto in un'altra.
- Mantieni una sintesi concisa e informativa.
- Non inventare titoli, date, fatti o fonti.
- Basa la risposta esclusivamente sugli articoli forniti.

ARTICOLI:
${articleContext}`
    }
  ]);

  if (fallbackUsed && date) {
    return `Nota importante: non sono state trovate notizie pertinenti pubblicate il ${date}. Gli articoli seguenti sono precedenti a questa data.\n\n${summary}`;
  }

  return summary;
}