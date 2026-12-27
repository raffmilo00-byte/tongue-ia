
import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

function App() {
  const [query, setQuery] = useState('')

  const [date, setDate] = useState(() => {
    const today = new Date()
    const offset = today.getTimezoneOffset()

    return new Date(today.getTime() - offset * 60000)
      .toISOString()
      .slice(0, 10)
  })

  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()

    const submittedQuery = query.trim()

    if (!submittedQuery) {
      setError('Inserisci una domanda o un argomento.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: submittedQuery,
          conversation_id: conversationId,
          date,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Si è verificato un errore.')
      }

      setConversationId(data.conversation_id)

      setMessages((previousMessages) => [
        ...previousMessages,
        {
          role: 'user',
          content: submittedQuery,
        },
        {
          role: 'assistant',
          content: data.reply || '',
          sources: data.sources || [],
          mode: data.mode || 'general',
          date,
        },
      ])

      setQuery('')
    } catch (err) {
      setError(
        err.message === 'Failed to fetch'
          ? 'Impossibile raggiungere il server. Controlla la connessione.'
          : err.message
      )
    } finally {
      setLoading(false)
    }
  }

  function handleNewConversation() {
    setConversationId(null)
    setMessages([])
    setQuery('')
    setError('')
  }

  return (
    <main className="app">
      <header className="header">
        <a className="brand" href="/">
          tongue<span>.</span>
        </a>

        <span className="tagline">
          L'informazione, senza rumore.
        </span>
      </header>

      <section className="hero">
        <p className="eyebrow">INFORMAZIONE INTELLIGENTE</p>

        <h1>
          Le notizie che contano.
          <br />
          <span>Spiegate chiaramente.</span>
        </h1>

        <p className="intro">
          Fai una domanda, approfondisci un argomento o chiedi a Tongue
          di cercare le ultime notizie.
        </p>

        <form className="search-form" onSubmit={handleSubmit}>
          <label htmlFor="query">
            Di cosa vuoi parlare?
          </label>

          <textarea
            id="query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Es. Che cos'è l'intelligenza artificiale? Oppure: quali sono le notizie di oggi?"
            rows="3"
            required
          />

          <div className="form-bottom">
            <div className="date-field">
              <label htmlFor="date">
                Data delle notizie (facoltativa)
              </label>

              <input
                id="date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>

            <button type="submit" disabled={loading}>
              {loading ? 'Tongue sta elaborando...' : 'Invia domanda'}
              {!loading && <span> →</span>}
            </button>
          </div>
        </form>

        {messages.length > 0 && (
          <button
            type="button"
            className="new-conversation"
            onClick={handleNewConversation}
            disabled={loading}
          >
            + Nuova conversazione
          </button>
        )}
      </section>

      {loading && (
        <div className="status">
          <div className="loader" />
          <p>Tongue sta preparando la risposta.</p>
          <small>Potrebbe volerci qualche minuto.</small>
        </div>
      )}

      {error && (
        <div className="error">
          {error}
        </div>
      )}

      {messages.length > 0 && (
        <section className="conversation">
          <p className="eyebrow">CONVERSAZIONE</p>

          {messages.map((message, index) => (
            <article
              className={`conversation-message ${message.role}`}
              key={index}
            >
              {message.role === 'user' ? (
                <>
                  <p className="message-label">LA TUA DOMANDA</p>
                  <div className="user-message">
                    {message.content}
                  </div>
                </>
              ) : (
                <>
                  <div className="result-heading">
                    <p className="eyebrow">
                      {message.mode === 'news'
                        ? 'LE NOTIZIE'
                        : 'LA RISPOSTA DI TONGUE'}
                    </p>

                    {message.mode === 'news' && (
                      <span>
                        {message.date || 'Qualsiasi data'}
                      </span>
                    )}
                  </div>

                  <div className="summary">
                    <ReactMarkdown>
                      {message.content.replace(/\\\*/g, '*')}
                    </ReactMarkdown>
                  </div>

                  {message.sources.length > 0 && (
                    <div className="sources">
                      <h2>Le fonti</h2>

                      {message.sources.map((source, sourceIndex) => (
                        <a
                          className="source"
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          key={source.url || sourceIndex}
                        >
                          <span className="source-number">
                            {source.number || sourceIndex + 1}
                          </span>

                          <span className="source-info">
                            <strong>{source.title}</strong>
                            <small>{source.source}</small>
                          </span>

                          <span className="source-arrow">↗</span>
                        </a>
                      ))}
                    </div>
                  )}
                </>
              )}
            </article>
          ))}
        </section>
      )}

      <footer>
        <span>tongue.</span>
        <p>Informarsi meglio, per capire di più.</p>
      </footer>
    </main>
  )
}

export default App
