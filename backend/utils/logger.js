
import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

const logger = pino({
  level: isProduction ? "info" : "debug",

  redact: {
    paths: [
      "password",
      "apiToken",
      "apiKey",
      "authorization",
      "req.headers.authorization",
      "CLOUDFLARE_API_TOKEN",
      "GNEWS_API_KEY"
    ],
    censor: "[REDACTED]"
  },

  timestamp: pino.stdTimeFunctions.isoTime
});

export default logger;
