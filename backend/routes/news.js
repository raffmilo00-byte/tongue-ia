
import { Router } from "express";

import { searchNews } from "../news.js";

import {
  filterRelevantArticles,
  generateNewsSummary
} from "../services/ai.js";

import { buildSources } from "../utils/articles.js";
import logger from "../utils/logger.js";

const router = Router();

// Recupera le notizie
router.get("/", async (req, res) => {
  try {
    const { q, date } = req.query;

    if (!q || typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        error: "Il parametro q è obbligatorio."
      });
    }

    const result = await searchNews(
      q.trim(),
      date || undefined
    );

    return res.json({
      articles: result,
      fallbackUsed: result.fallbackUsed === true
    });

  } catch (error) {
    logger.error("Errore durante la ricerca delle notizie");

    return res.status(500).json({
      error: "Errore durante il recupero delle notizie."
    });
  }
});

// Genera il riepilogo delle notizie
router.post("/summary", async (req, res) => {
  try {
    const { q, date } = req.body;

    if (!q || typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        error: "L'argomento della ricerca è obbligatorio."
      });
    }

    const result = await searchNews(
      q.trim(),
      date || undefined
    );

    const articles = result || [];
    const fallbackUsed = result.fallbackUsed === true;

    const relevantArticles = articles.length > 0
      ? await filterRelevantArticles(q.trim(), articles)
      : [];

    let reply;

    if (relevantArticles.length === 0) {
      reply = date
        ? `Non sono state trovate notizie pertinenti pubblicate il ${date}. Prova a selezionare un'altra data o un argomento diverso.`
        : "Non sono state trovate notizie pertinenti per l'argomento richiesto. Prova con una ricerca diversa.";
    } else {
      reply = await generateNewsSummary(
        q.trim(),
        date || "data non specificata",
        relevantArticles,
        fallbackUsed
      );
    }

    return res.json({
      reply,
      sources: buildSources(relevantArticles)
    });

  } catch (error) {
    logger.error("Errore durante la generazione del riepilogo");

    return res.status(500).json({
      error: "Errore durante la generazione del riepilogo."
    });
  }
});

export default router;
