# Tongue AI

**Tongue** è un chatbot intelligente progettato per rendere l'informazione giornalistica più accessibile, sintetizzando le notizie in modo chiaro, rapido e comprensibile.

L'utente può selezionare una data e indicare attraverso il linguaggio naturale quali notizie desidera approfondire. Tongue interpreta la richiesta, ricerca gli articoli pertinenti e utilizza l'intelligenza artificiale per elaborarli e restituire una sintesi.

## Funzionalità

- Ricerca di notizie tramite API GNews.
- Selezione della data degli articoli.
- Interpretazione delle richieste formulate in linguaggio naturale.
- Elaborazione e sintesi delle notizie tramite intelligenza artificiale.
- Selezione degli articoli pertinenti alla richiesta.
- Visualizzazione delle fonti giornalistiche.
- Persistenza delle conversazioni e dei messaggi tramite TiDB Cloud.

## Tecnologie utilizzate

**Frontend**
- React
- Vite
- React Markdown

**Backend**
- Node.js
- Express
- MySQL2
- GNews API

**Intelligenza artificiale**
- Cloudflare Workers AI
- Meta Llama 3.2 11B Vision Instruct

**Database**
- TiDB Cloud

**Deployment**
- Netlify (frontend)
- Render (backend)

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

Creare un file `.env` nella cartella `backend` e configurare le seguenti variabili:

```env
PORT=3000

DB_HOST=indirizzo_database
DB_PORT=4000
DB_USER=utente_database
DB_PASSWORD=password_database
DB_NAME=tongue
DB_SSL=true

GNEWS_API_KEY=chiave_api_gnews

CLOUDFLARE_ACCOUNT_ID=account_id
CLOUDFLARE_API_TOKEN=token_cloudflare
```

Sostituire i valori di esempio con le proprie credenziali.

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

L'applicazione utilizza Cloudflare Workers AI per elaborare le richieste e generare le sintesi. Non è necessario installare Ollama o scaricare modelli localmente.

Per utilizzare il servizio è necessario configurare le credenziali Cloudflare nelle variabili d'ambiente del backend.

## Versione online

**Applicazione web:**

https://tongue-ia.netlify.app/

**Backend:**

https://tongue-ia.onrender.com

**Repository GitHub:**

https://github.com/raffmilo00-byte/tongue-ia

## Configurazione

Le credenziali e le chiavi API devono essere configurate tramite variabili d'ambiente e non devono essere pubblicate su GitHub.

Il file `.env` deve rimanere escluso dal controllo versione tramite `.gitignore`.

## Autore

Progetto realizzato da **Raffaele Milo** nell'ambito di un'attività formativa di sviluppo web e integrazione dell'intelligenza artificiale.