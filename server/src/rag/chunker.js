// Split text into overlapping chunks that keep their page number.
// all-MiniLM-L6-v2 reads at most 256 tokens, so chunks are about 150 words; anything longer
// would be silently cut off when embedded.
export const CHUNK_WORDS = 150;
export const OVERLAP_WORDS = 30;

/** Markdown headings start a new section, and the heading travels with each of its chunks. */
function sections(text) {
  const out = [{ heading: '', body: [] }];
  for (const line of text.split('\n')) {
    if (/^#{1,6}\s/.test(line)) out.push({ heading: line.replace(/^#+\s*/, '').trim(), body: [] });
    else out.at(-1).body.push(line);
  }
  return out;
}

export function chunkPages(pages, { words = CHUNK_WORDS, overlap = OVERLAP_WORDS } = {}) {
  const chunks = [];
  for (const { page, text } of pages) {
    for (const { heading, body } of sections(text)) {
      const tokens = body.join(' ').split(/\s+/).filter(Boolean);
      for (let start = 0; start < tokens.length; start += words - overlap) {
        const slice = tokens.slice(start, start + words).join(' ');
        chunks.push({ page, order: chunks.length, text: heading ? `${heading}: ${slice}` : slice });
        if (start + words >= tokens.length) break;
      }
    }
  }
  return chunks;
}
