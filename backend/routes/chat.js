import { Router } from "express";
import { randomUUID } from "node:crypto";
import pool from "../db.js";
import { searchNews } from "../news.js";

import {
  askCloudflare,
  interpretUserRequest,
  filterRelevantArticles,
  generateNewsSummary
} from "../services/ai.js";

import { buildSources } from "../utils/articles.js";

import {
  classifyIntent,
  extractSearchTopic,
  isFollowUpRequest,
  isAnyDateRequest
} from "../utils/intent.js";

import logger from "../utils/logger.js";

const router = Router();

const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile",
  "maggio", "giugno", "luglio", "agosto",
  "settembre", "ottobre", "novembre", "dicembre"
];

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Rimuove dalla query eventuali riferimenti alla data
// e le parole che non descrivono l'argomento.
function cleanSearchQuery(query) {
  let cleaned = normalizeText(query);

  const months = MONTHS.join("|");

  cleaned = cleaned
    .replace(
      new RegExp(`\\b\\d{1,2}\\s+(?:${months})\\s+\\d{4}\\b`, "gi"),
      " "
    )
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g, " ");

  cleaned = cleaned.replace(
    new RegExp(`\\b(?:${months})\\s+\\d{4}\\b`, "gi"),
    " "
  );

  cleaned = cleaned
    .replace(new RegExp(`\\b(?:${months})\\b`, "gi"), " ")
    .replace(/\b20\d{2}\b/g, " ");

  cleaned = cleaned
    .replace(/\b(notizie|notizia|news|aggiornamenti|articoli|articolo)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned;
}

router.post("/", async (req, res) => {
  try {
    const { message, conversation_id, date } = req.body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Il messaggio è obbligatorio."
      });
    }

    const currentMessage = message.trim();

    let currentConversationId = conversation_id;

    // Crea una nuova conversazione oppure verifica quella esistente.
    if (!currentConversationId) {
      currentConversationId = randomUUID();

      await pool.execute(
        "INSERT INTO conversations (conversation_id) VALUES (?)",
        [currentConversationId]
      );
    } else {
      const [existingConversation] = await pool.execute(
        "SELECT id FROM conversations WHERE conversation_id = ?",
        [currentConversationId]
      );

      if (existingConversation.length === 0) {
        return res.status(404).json({
          error: "Conversazione non trovata."
        });
      }
    }

    // Salva il messaggio dell'utente.
    await pool.execute(
      "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)",
      [currentConversationId, currentMessage]
    );

    // Recupera la cronologia completa.
    const [history] = await pool.execute(
      `SELECT role, content
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC, id ASC`,
      [currentConversationId]
    );

    // Esclude il messaggio appena inviato: viene passato separatamente.
    const previousHistory = history.slice(0, -1);

    // Prima verifica deterministica dell'intento.
    const localIntent = classifyIntent(
      currentMessage,
      previousHistory
    );

    // L'AI interpreta le richieste non riconosciute localmente
    // e fornisce comunque una seconda valutazione.
    const interpretation = await interpretUserRequest(
      currentMessage,
      previousHistory
    );

    // Se il sistema locale riconosce NEWS, questa classificazione
    // ha la precedenza su un eventuale errore dell'AI.
    const mode =
      localIntent === "NEWS"
        ? "NEWS"
        : interpretation.intent;

    let reply = "";
    let sources = [];

    if (mode === "NEWS") {
      // Recupera l'argomento corrente oppure quello della ricerca precedente.
      const localQuery = extractSearchTopic(
        currentMessage,
        previousHistory
      );

      const originalQuery =
        localQuery || interpretation.searchQuery || "";

      const searchQuery = cleanSearchQuery(originalQuery);

      // La data viene rimossa soltanto quando l'utente chiede
      // esplicitamente di cercare anche in altre date.
      const removeDateFilter =
        isFollowUpRequest(currentMessage) &&
        isAnyDateRequest(currentMessage);

      const selectedDate =
        removeDateFilter
          ? null
          : typeof date === "string" && date.trim()
            ? date.trim()
            : null;

      if (!searchQuery) {
        return res.status(400).json({
          error: "Non è stato possibile individuare un argomento di ricerca."
        });
      }

      // Recupera gli articoli da GNews.
      const searchResult = await searchNews(
        searchQuery,
        selectedDate
      );

      const articles = Array.isArray(searchResult)
        ? searchResult
        : searchResult?.articles || [];

      const fallbackUsed = searchResult?.fallbackUsed === true;

      logger.info(
        {
          articleCount: articles.length,
          dateFilterApplied: Boolean(selectedDate)
        },
        "Articoli ricevuti dalla ricerca"
      );

      // Seleziona soltanto gli articoli pertinenti.
      const relevantArticles = articles.length > 0
        ? await filterRelevantArticles(searchQuery, articles)
        : [];

      logger.info(
        { relevantArticleCount: relevantArticles.length },
        "Selezione degli articoli completata"
      );

      if (relevantArticles.length === 0) {
        reply = selectedDate
          ? `Non sono state trovate notizie pertinenti pubblicate il ${selectedDate}. Prova un'altra data o un argomento diverso.`
          : "Non sono state trovate notizie sufficientemente pertinenti per questo argomento. Prova a formulare diversamente la ricerca.";
      } else {
        reply = await generateNewsSummary(
          searchQuery,
          selectedDate,
          relevantArticles,
          fallbackUsed
        );
      }

      sources = buildSources(relevantArticles);

    } else {
      // Gestione delle richieste informative generali.
      const systemPrompt = `
Sei Tongue, un assistente informativo italiano.

Il tuo obiettivo è rendere l'informazione accessibile, chiara e comprensibile.
Aiuta l'utente a comprendere concetti, termini e argomenti di attualità.

Rispondi sempre in italiano, con un linguaggio semplice, preciso e naturale.
Non inventare fatti, dati o fonti.
Se non conosci una risposta, dichiaralo chiaramente.
Quando una domanda richiede informazioni aggiornate, suggerisci di effettuare una ricerca delle notizie.
Mantieni un tono informativo e imparziale.
Non limitarti a risposte di una sola frase quando serve una spiegazione.
`;

      reply = await askCloudflare([
        {
          role: "system",
          content: systemPrompt
        },
        ...history.map(item => ({
          role: item.role,
          content: item.content
        }))
      ]);
    }

    // Salva la risposta dell'assistente.
    await pool.execute(
      "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
      [currentConversationId, reply]
    );

    // Aggiorna la data di modifica della conversazione.
    await pool.execute(
      "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE conversation_id = ?",
      [currentConversationId]
    );

    return res.json({
      conversation_id: currentConversationId,
      reply,
      mode,
      sources
    });

  } catch (error) {
    logger.error(
      { error: error.message },
      "Errore durante l'elaborazione della richiesta chat"
    );

    return res.status(500).json({
      error: "Errore durante l'elaborazione del messaggio."
    });
  }
});

export default router;