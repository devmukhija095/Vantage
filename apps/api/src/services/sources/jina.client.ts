/**
 * Converts an official documentation or changelog URL into clean Markdown via Jina Reader.
 */
export async function fetchCleanMarkdownFromUrl(targetUrl: string): Promise<string> {
  const readerUrl = `https://r.jina.ai/${targetUrl}`;
  const res = await fetch(readerUrl, {
    headers: { Accept: 'text/plain' },
  });
  if (!res.ok) {
    return '';
  }
  const markdown = await res.text();
  return markdown.slice(0, 24_000);
}
