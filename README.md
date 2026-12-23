# Tongue AI

**Tongue** è un chatbot intelligente progettato per rendere l'informazione giornalistica più accessibile, sintetizzando le notizie in modo chiaro, rapido e comprensibile.

## Funzionalità

- Ricerca di notizie tramite API GNews.
- Selezione della data degli articoli.
- Elaborazione e sintesi delle notizie tramite intelligenza artificiale.
- Interazione con il chatbot attraverso il linguaggio naturale.
- Visualizzazione delle fonti giornalistiche.
- Persistenza delle conversazioni e dei messaggi tramite MySQL.

## Tecnologie utilizzate

**Frontend**
- React
- Vite
- React Markdown

**Backend**
- Node.js
- Express
- MySQL
- GNews API

**Intelligenza artificiale**
- Ollama
- Llama 3.1 8B

## Struttura del progetto

```text
tongue/
├── backend/
│   ├── db.js
│   ├── news.js
│   ├── server.js
│   └── package.json
├── frontend/
│   ├── src/
│   └── package.json
└── README.md
```

## Installazione

### 1. Clonare il repository

```bash
git clone https://github.com/raffmilo00-byte/tongue-ia.git
cd tongue-ia
```

### 2. Backend

```bash
cd backend
npm install
```

Configurare il file `.env` con le credenziali MySQL e la chiave API GNews.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

### 4. Avvio backend

In un terminale separato:

```bash
cd backend
npm run dev
```

### 5. Intelligenza artificiale

Installare Ollama e scaricare il modello:

```bash
ollama pull llama3.1:8b
```

Avviare Ollama prima di utilizzare il chatbot.

## Configurazione

Le credenziali e le chiavi API devono essere configurate localmente tramite variabili d'ambiente e non devono essere pubblicate su GitHub.

## Autore

Progetto realizzato nell'ambito di un'attività formativa di sviluppo web e integrazione dell'intelligenza artificiale.