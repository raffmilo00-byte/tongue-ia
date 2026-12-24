
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import pool from "./db.js";
import { searchNews } from "./news.js";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

const CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;

const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

const CLOUDFLARE_URL = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${MODEL}`;

// Verifica backend e connessione database
app.get("/", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      message: "Tongue API funzionante!",
      database: "MySQL connesso correttamente"
    });
  } catch (error) {
    console.error("Errore database:", error.message);

    res.status(500).json({
      message: "Errore di connessione al database"
    });
  }
});

// Ricerca notizie tramite GNews
app.get("/api/news", async (req, res) => {
  try {
    const { q } = req.query;

    if (!q || typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        error: "Inserisci un argomento da cercare."
      });
    }

    const articles = await searchNews(q.trim());

    res.json({
      query: q,
      totalArticles: articles.length,
      articles
    });
  } catch (error) {
    console.error("Errore ricerca notizie:", error.message);

    res.status(500).json({
      error: "Impossibile recuperare le notizie."
    });
  }
});

// Classificazione di ripiego se l'interpretazione AI non funziona
function classifyIntent(message) {
  const text = message
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[?!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const generalPatterns = [
    /^cos e /,
    /^che cos e /,
    /^cosa significa /,
    /^cosa vuol dire /,
    /^spiegami /,
    /^mi spieghi /,
    /^puoi spiegarmi /,
    /^come funziona /,
    /^come si fa /,
    /^perche /,
    /^definisci /,
    /^qual e la differenza /,
    /^differenza tra /
  ];

  if (generalPatterns.some(pattern => pattern.test(text))) {
    return "GENERAL";
  }

  const newsPatterns = [
    /\bnotizie\b/,
    /\bnews\b/,
    /\battualita\b/,
    /\bultime\b/,
    /\bcosa e successo\b/,
    /\bcosa succede\b/,
    /\baggiornamenti\b/,
    /\bcronaca\b/,
    /\bavvenimenti\b/,
    /\bnotizia\b/,
    /\boggi\b/,
    /\bieri\b/,
    /\bquesta settimana\b/,
    /\bultimi giorni\b/,
    /\bfammi un riepilogo\b/,
    /\bfammi un riassunto\b/,
    /\bcerca le notizie\b/,
    /\btrova le notizie\b/,
    /\bcercami\b/,
    /\btrovami\b/,
    /\baggiornami\b/
  ];

  if (newsPatterns.some(pattern => pattern.test(text))) {
    return "NEWS";
  }

  const words = text.split(" ").filter(Boolean);

  if (words.length <= 5 && !text.endsWith("?")) {
    return "NEWS";
  }

  return "GENERAL";
}

// Estrae l'argomento dalla richiesta se l'AI non è disponibile
function extractSearchTopic(message) {
  let query = message
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[?!.,;:]/g, " ");

  const phrasesToRemove = [
    /\b(per favore|per piacere)\b/g,
    /\b(cercami|cerca|trovami|trova|ricerca|ricercami)\b/g,
    /\b(vorrei sapere|vorrei conoscere|voglio sapere|voglio conoscere)\b/g,
    /\b(mi puoi dire|puoi dirmi|mi dici|dimmi)\b/g,
    /\b(fammi un riepilogo|fammi un riassunto|fammi sapere)\b/g,
    /\b(le principali notizie|le ultime notizie|le notizie principali)\b/g,
    /\b(le notizie|la notizia|gli aggiornamenti|gli sviluppi)\b/g,
    /\b(principali|importanti|ultime|recenti|attuali)\b/g,
    /\b(sulla|sulle|sullo|sugli|sul|sui|del|della|delle|dello|degli|dei)\b/g,
    /\b(il|lo|la|i|gli|le|un|una|uno|di|da|in|su|per|a|e|che)\b/g,
    /\b(ad esempio|per esempio)\b/g
  ];

  for (const phrase of phrasesToRemove) {
    query = query.replace(phrase, " ");
  }

  query = query
    .replace(/\s+/g, " ")
    .trim();

  return query || message.trim();
}

// Funzione per inviare richieste a Cloudflare Workers AI
async function askCloudflare(messages, format = null) {
  if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
    throw new Error("Credenziali Cloudflare mancanti nel file .env");
  }

  const requestBody = {
    messages,
    stream: false,
    max_tokens: 2048,
    temperature: 0.2
  };

  if (format === "json") {
    requestBody.response_format = {
      type: "json_object"
    };
  }

  const response = await fetch(CLOUDFLARE_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${CLOUDFLARE_API_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(90000)
  });

  const data = await response.json();

  if (!response.ok || data.success === false) {
    const errorMessage = data.errors
      ?.map(error => error.message)
      .join("; ");

    throw new Error(
      `Errore Cloudflare AI (${response.status}): ${errorMessage || "Richiesta non riuscita"}`
    );
  }

  const content =
    data.result?.choices?.[0]?.message?.content ||
    data.result?.response ||
    data.response;

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Cloudflare non ha restituito una risposta valida.");
  }

  return content;
}

// Interpreta la richiesta e ricava l'argomento da cercare
async function interpretUserRequest(message) {
  try {
    const result = await askCloudflare([
      {
        role: "system",
        content: `Sei il sistema che interpreta le richieste degli utenti di Tongue.

Devi capire se l'utente vuole cercare notizie oppure ricevere una spiegazione generale.

REGOLE:
- NEWS: quando l'utente chiede notizie, aggiornamenti, avvenimenti, sviluppi recenti o informazioni di attualità.
- GENERAL: quando l'utente chiede spiegazioni, definizioni o informazioni generali non legate a una ricerca giornalistica.
- Interpreta il significato della frase, non limitarti a cercare parole specifiche.
- Per NEWS, estrai un argomento breve e concreto da utilizzare su un motore di ricerca giornalistico.
- Elimina formule introduttive come "cercami", "vorrei sapere", "fammi un riepilogo".
- Mantieni il tema centrale e i riferimenti geografici.
- Non inventare argomenti.

ESEMPI:

"Cercami le principali notizie sulla politica italiana"
{"intent":"NEWS","searchQuery":"politica italiana"}

"Vorrei sapere gli ultimi sviluppi del governo"
{"intent":"NEWS","searchQuery":"governo italiano"}

"Che cosa è successo oggi in Italia?"
{"intent":"NEWS","searchQuery":"notizie Italia"}

"Spiegami come funziona il Parlamento"
{"intent":"GENERAL","searchQuery":""}

"Qual è la differenza tra Camera e Senato?"
{"intent":"GENERAL","searchQuery":""}

Restituisci esclusivamente JSON valido:
{"intent":"NEWS oppure GENERAL","searchQuery":"argomento"}`
      },
      {
        role: "user",
        content: message
      }
    ], "json");

    const jsonMatch = result.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      throw new Error("Risposta AI priva di JSON valido.");
    }

    const parsed = JSON.parse(jsonMatch[0]);

    if (!["NEWS", "GENERAL"].includes(parsed.intent)) {
      throw new Error("Tipo di richiesta non riconosciuto.");
    }

    if (
      parsed.intent === "NEWS" &&
      (typeof parsed.searchQuery !== "string" ||
        !parsed.searchQuery.trim())
    ) {
      throw new Error("Argomento di ricerca non valido.");
    }

    return {
      intent: parsed.intent,
      searchQuery:
        parsed.intent === "NEWS"
          ? parsed.searchQuery.trim()
          : ""
    };

  } catch (error) {
    console.error(
      "Interpretazione AI non riuscita, utilizzo il sistema di ripiego:",
      error.message
    );

    const fallbackIntent = classifyIntent(message);

    return {
      intent: fallbackIntent,
      searchQuery:
        fallbackIntent === "NEWS"
          ? extractSearchTopic(message)
          : ""
    };
  }
}

// Seleziona esclusivamente gli articoli realmente pertinenti
async function filterRelevantArticles(query, articles) {
  if (!Array.isArray(articles) || articles.length === 0) {
    return [];
  }

  const articleDescriptions = articles.map((article, index) => `
ARTICOLO ${index + 1}
Titolo: ${article.title || "Non disponibile"}
Descrizione: ${article.description || "Non disponibile"}
Contenuto: ${article.content || "Non disponibile"}
Fonte: ${article.source || "Non disponibile"}
Data: ${article.publishedAt || "Non disponibile"}
  `).join("\n");

  try {
    const selection = await askCloudflare([
      {
        role: "system",
        content: `Sei un sistema di verifica della pertinenza delle notizie.

Il tuo compito è selezionare soltanto gli articoli che trattano realmente l'argomento richiesto.

REGOLE OBBLIGATORIE:
- Valuta il titolo, la descrizione e il contenuto.
- Il collegamento con la richiesta deve essere concreto e dimostrabile.
- Non considerare sufficiente la presenza di una singola parola in comune.
- Non selezionare articoli che parlano di argomenti completamente diversi.
- Se titolo e contenuto descrivono argomenti differenti, considera l'articolo inaffidabile ed escludilo.
- Se il contenuto contraddice il titolo, escludi l'articolo.
- Se le informazioni disponibili sono insufficienti per verificare la pertinenza, escludi l'articolo.
- Per una richiesta come "politica italiana", seleziona articoli relativi direttamente alla politica, alle istituzioni, all'economia politica o agli avvenimenti italiani.
- Gli articoli su altri Paesi sono pertinenti soltanto se presentano un collegamento concreto e importante con l'Italia.
- Non cercare di raggiungere un numero minimo di articoli.
- È meglio non selezionare nessun articolo piuttosto che selezionare una notizia fuori tema.

Restituisci esclusivamente JSON nel formato:
{"relevant":[1,2]}

Se nessun articolo è sufficientemente pertinente:
{"relevant":[]}

Non aggiungere spiegazioni o testo al di fuori del JSON.`
      },
      {
        role: "user",
        content: `Argomento richiesto: ${query}

ARTICOLI DA VALUTARE:
${articleDescriptions}`
      }
    ], "json");

    const jsonMatch = selection.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      throw new Error("La risposta AI non contiene JSON valido.");
    }

    const parsedSelection = JSON.parse(jsonMatch[0]);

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

    const selectedArticles = validIndexes.map(
      index => articles[index - 1]
    );

    console.log(
      `Articoli pertinenti selezionati: ${selectedArticles.length}/${articles.length}`
    );

    return selectedArticles.slice(0, 3);

  } catch (error) {
    console.error(
      "Errore nella selezione degli articoli:",
      error.message
    );

    return [];
  }
}

// Costruisce il contesto degli articoli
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

// Genera un riepilogo rigoroso degli articoli
async function generateNewsSummary(query, date, articles, fallbackUsed) {
  const articleContext = buildArticleContext(articles);

  const dateNotice = fallbackUsed
    ? `Non sono state trovate notizie pertinenti pubblicate il ${date}. Gli articoli recuperati sono precedenti a questa data.`
    : `Gli articoli recuperati sono relativi alla data selezionata: ${date}.`;

  const summary = await askCloudflare([
    {
      role: "system",
      content: `Sei Tongue, un assistente giornalistico italiano.

Il tuo compito è riassumere le notizie fornite in modo chiaro, semplice, neutrale e rigoroso.

REGOLE OBBLIGATORIE:

1. UTILIZZO DELLE FONTI
- Utilizza esclusivamente le informazioni presenti nell'articolo corrispondente.
- Non utilizzare conoscenze generali o informazioni esterne.
- Non inventare nomi, ruoli, dichiarazioni, date, numeri o avvenimenti.
- Non aggiungere dettagli che non compaiono nella fonte.
- Non trasferire informazioni da un articolo all'altro.

2. CONTROLLO DELLA COERENZA
- Prima di riassumere un articolo, confronta titolo, descrizione e contenuto.
- Se queste informazioni sono in contraddizione, segnala che la fonte presenta informazioni incoerenti.
- Non utilizzare informazioni del contenuto che non siano coerenti con il titolo e la descrizione.
- Se le informazioni sono insufficienti, dichiaralo apertamente.
- Non trasformare supposizioni in fatti.

3. STRUTTURA
Per ogni articolo indica:
- Il fatto principale, soltanto se verificabile.
- I dettagli più importanti, soltanto se presenti nella fonte.
- La rilevanza della notizia, soltanto quando è possibile ricavarla dalle informazioni disponibili.

Concludi con una breve sintesi generale basata esclusivamente sugli articoli.

4. DATA
- Se non sono state trovate notizie nella data selezionata, dichiaralo chiaramente.
- Non presentare articoli precedenti come notizie del giorno selezionato.
- Non modificare o inventare le date degli articoli.

5. STILE
- Scrivi in italiano.
- Usa un linguaggio accessibile.
- Usa Markdown per titoli ed elenchi.
- Indica i riferimenti [1], [2] e [3] vicino alle informazioni corrispondenti.

È fondamentale privilegiare l'accuratezza rispetto alla quantità di informazioni.`
    },
    {
      role: "user",
      content: `Argomento richiesto: ${query}

Data selezionata: ${date}

${dateNotice}

Riassumi esclusivamente gli articoli seguenti, mantenendo separate le informazioni di ogni fonte.

${articleContext}`
    }
  ]);

  return fallbackUsed
    ? `Nota importante: non sono state trovate notizie pertinenti pubblicate il ${date}. Gli articoli seguenti sono precedenti a questa data.\n\n${summary}`
    : summary;
}

// Prepara le fonti della risposta
function buildSources(articles) {
  return articles.map((article, index) => ({
    number: index + 1,
    title: article.title,
    source: article.source,
    publishedAt: article.publishedAt,
    url: article.url
  }));
}

// Chatbot AI con memoria delle conversazioni
app.post("/api/chat", async (req, res) => {
  try {
    const { message, conversation_id, date } = req.body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Inserisci un messaggio valido."
      });
    }

    const userMessage = message.trim();

    let currentConversationId = conversation_id;

    if (!currentConversationId) {
      currentConversationId = randomUUID();

      await pool.query(
        "INSERT INTO conversations (conversation_id) VALUES (?)",
        [currentConversationId]
      );
    } else {
      const [rows] = await pool.query(
        "SELECT id FROM conversations WHERE conversation_id = ?",
        [currentConversationId]
      );

      if (rows.length === 0) {
        return res.status(404).json({
          error: "Conversazione non trovata."
        });
      }
    }

    await pool.query(
      "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)",
      [currentConversationId, userMessage]
    );

    const [history] = await pool.query(
      `SELECT role, content
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC, id ASC`,
      [currentConversationId]
    );

    // Interpreta la richiesta e ricava l'argomento
    const interpretation = await interpretUserRequest(userMessage);
    const intent = interpretation.intent;
    const searchQuery = interpretation.searchQuery;

    console.log("Richiesta originale:", userMessage);
    console.log("Modalità selezionata:", intent);
    console.log("Argomento estratto:", searchQuery);

    let assistantMessage;
    let sources = [];
    let mode = "general";

    if (intent === "NEWS") {
      mode = "news";

      const selectedDate =
        typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? date
          : new Date().toLocaleDateString("en-CA", {
              timeZone: "Europe/Rome"
            });

      // Cerca le notizie usando l'argomento estratto
      const articles = await searchNews(
        searchQuery,
        selectedDate
      );

      const fallbackUsed = articles.fallbackUsed === true;

      console.log("Argomento GNews:", searchQuery);
      console.log("Articoli ricevuti da GNews:", articles.length);
      console.log("Ricerca con articoli precedenti:", fallbackUsed);

      // Verifica la pertinenza rispetto all'argomento estratto
      const relevantArticles = await filterRelevantArticles(
        searchQuery,
        articles
      );

      const selectedArticles = relevantArticles.slice(0, 3);

      if (selectedArticles.length === 0) {
        assistantMessage =
          `Non abbiamo trovato articoli sufficientemente pertinenti e verificabili sull'argomento "${searchQuery}" per la data ${selectedDate} o tra gli articoli precedenti disponibili. Prova a specificare meglio l'argomento.`;
      } else {
        // Mantiene la richiesta originale nel riepilogo
        assistantMessage = await generateNewsSummary(
          userMessage,
          selectedDate,
          selectedArticles,
          fallbackUsed
        );

        sources = buildSources(selectedArticles);
      }

    } else {
      mode = "general";

      assistantMessage = await askCloudflare([
        {
          role: "system",
          content: `Sei Tongue, un assistente informativo italiano.

Il tuo obiettivo è rendere l'informazione accessibile, chiara e comprensibile.

Puoi:
- Spiegare concetti e argomenti.
- Approfondire temi di attualità.
- Chiarire termini e avvenimenti.
- Aiutare l'utente a comprendere notizie e fenomeni.
- Suggerire argomenti da approfondire.

Rispondi in italiano, con un linguaggio semplice e naturale.

Non inventare fatti.
Non presentare informazioni recenti come verificate se non hai consultato fonti aggiornate.
Quando una domanda richiede notizie aggiornate, invita l'utente a richiedere una ricerca di notizie.
Se non conosci un'informazione, dichiaralo apertamente.
Non limitarti a risposte di una sola frase quando serve una spiegazione.`
        },
        ...history.map(item => ({
          role: item.role,
          content: item.content
        }))
      ]);
    }

    await pool.query(
      "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
      [currentConversationId, assistantMessage]
    );

    res.json({
      conversation_id: currentConversationId,
      reply: assistantMessage,
      mode,
      sources
    });

  } catch (error) {
    console.error("Errore chatbot:", error.message);

    res.status(500).json({
      error: "Si è verificato un errore durante la risposta del chatbot."
    });
  }
});

// Endpoint per il riepilogo delle notizie
app.post("/api/news/summary", async (req, res) => {
  try {
    const { q, date } = req.body;

    if (!q || typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        error: "Inserisci un argomento da cercare."
      });
    }

    if (
      !date ||
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      return res.status(400).json({
        error: "Seleziona una data valida."
      });
    }

    const parsedDate = new Date(`${date}T00:00:00Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    ) {
      return res.status(400).json({
        error: "La data selezionata non è valida."
      });
    }

    const articles = await searchNews(q.trim(), date);
    const fallbackUsed = articles.fallbackUsed === true;

    const relevantArticles = await filterRelevantArticles(
      q.trim(),
      articles
    );

    const selectedArticles = relevantArticles.slice(0, 3);

    if (selectedArticles.length === 0) {
      return res.json({
        query: q.trim(),
        date,
        summary: `Non abbiamo trovato articoli sufficientemente pertinenti e verificabili alla tua richiesta per la data ${date} o tra gli articoli precedenti disponibili.`,
        sources: []
      });
    }

    const summary = await generateNewsSummary(
      q.trim(),
      date,
      selectedArticles,
      fallbackUsed
    );

    res.json({
      query: q.trim(),
      date,
      summary,
      sources: buildSources(selectedArticles)
    });

  } catch (error) {
    console.error("Errore riassunto notizie:", error.message);

    res.status(500).json({
      error: "Impossibile elaborare le notizie."
    });
  }
});

// Avvio server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Tongue server attivo sulla porta ${PORT}`);
});
