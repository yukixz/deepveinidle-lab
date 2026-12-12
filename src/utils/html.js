const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape plain text for HTML content or quoted attributes. */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}
