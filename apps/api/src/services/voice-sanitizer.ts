/**
 * Sanitizes assistant text for spoken TTS output:
 * - Replaces fenced code blocks with a brief screen reference
 * - Strips markdown URLs, inline backticks, headings, and bullet symbols
 * - Keeps spoken summaries concise so voice output never drags on
 */
export function sanitizeForVoice(markdown: string, maxSentences = 4): string {
  if (!markdown.trim()) {
    return '';
  }

  let text = markdown
    // Replace fenced code blocks with a spoken pointer to the screen card
    .replace(/```[\s\S]*?```/g, ' Check the code snippet on your screen. ')
    // Replace markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    // Replace bare URLs
    .replace(/https?:\/\/\S+/g, 'the reference link on screen')
    // Remove inline code backticks while preserving identifier name
    .replace(/`([^`]+)`/g, '$1')
    // Remove markdown headings and emphasis tokens
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}\s?/g, '')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();

  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > maxSentences) {
    text = sentences.slice(0, maxSentences).join(' ');
  }
  return text;
}
