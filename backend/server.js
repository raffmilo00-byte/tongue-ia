
import "dotenv/config";

import express from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";

import pool from "./db.js";
import chatRoutes from "./routes/chat.js";
import newsRoutes from "./routes/news.js";
import logger from "./utils/logger.js";

const app = express();

app.set("trust proxy", 1);

const allowedOrigins = [
  "https://tongue-ia.netlify.app",
  "http://localhost:5173"
];

app.use(cors({
  origin: allowedOrigins
}));

app.use(express.json());

// Limite generale per tutte le API
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Troppe richieste. Riprova tra qualche minuto."
  }
});

// Limite specifico per la chat
const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Hai raggiunto il limite di richieste alla chat. Riprova tra qualche minuto."
  }
});

// Limite specifico per le notizie
const newsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Hai raggiunto il limite di richieste alle notizie. Riprova tra qualche minuto."
  }
});

// Verifica che API e database funzionino
app.get("/", async (req, res) => {
  try {
    await pool.execute("SELECT 1");

    res.json({
      message: "Tongue API funzionante!",
      database: "MySQL connesso correttamente"
    });
  } catch (error) {
    logger.error({ err: error }, "Errore di connessione al database");

    res.status(500).json({
      message: "Tongue API funzionante!",
      database: "Errore di connessione al database"
    });
  }
});

// Protezione degli endpoint API
app.use("/api", apiLimiter);

app.use("/api/chat", chatLimiter, chatRoutes);
app.use("/api/news", newsLimiter, newsRoutes);

// Avvia il server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  logger.info({ port: PORT }, "Tongue server avviato");
});
