// Prepara le fonti da restituire al frontend
export function buildSources(articles) {
  return articles.map((article, index) => ({
    number: index + 1,
    title: article.title,
    source: article.source,
    publishedAt: article.publishedAt,
    url: article.url
  }));
}