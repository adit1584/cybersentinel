// Runbook corpus: add documents, and retrieve passages for the agents.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../middleware/error.js';
import { Chunk, KnowledgeDocument } from '../models/Document.js';
import { redactString } from '../pipeline/redact.js';
import { sha256 } from '../utils/hash.js';
import { chunkPages } from './chunker.js';
import { ensureVectorIndex, vectorSearch } from './vectorStore.js';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_CHUNKS = 600;
const TOP_K = 5;
const runbookDir = fileURLToPath(new URL('../../../data/runbooks', import.meta.url));
const bad = (message) => new AppError(400, 'invalid_file', message);

/** Check the extension AND the content, then return pages of text. */
async function extract(filename, buffer) {
  const type = filename.toLowerCase().split('.').pop();
  if (!['pdf', 'md', 'txt'].includes(type)) throw bad('Only .pdf, .md and .txt are accepted');
  if (type === 'pdf') {
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw bad('Not a PDF file');
    // Loaded only when needed: importing it also loads a native graphics library.
    const { PDFParse } = await import('pdf-parse');
    // pdf.js may take ownership of the array it is given, so pass a copy.
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const { pages } = await parser.getText();
      return { type, pages: pages.map((p) => ({ page: p.num, text: p.text })) };
    } catch {
      throw bad('Could not read this PDF');
    } finally {
      await parser.destroy();
    }
  }
  if (buffer.includes(0)) throw bad('File is not plain text');
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return { type, pages: [{ page: 1, text }] };
  } catch {
    throw bad('File is not valid UTF-8 text');
  }
}

export class Knowledge {
  #embed;
  #ready;

  constructor({ embed }) {
    this.#embed = embed;
  }

  ready() {
    this.#ready ??= ensureVectorIndex().catch((err) => {
      this.#ready = undefined;
      throw err;
    });
    return this.#ready;
  }

  async add({ filename, buffer, uploadedBy }) {
    if (buffer.length > MAX_DOCUMENT_BYTES) throw bad('File is larger than 10 MB');
    const contentHash = sha256(buffer);
    const existing = await KnowledgeDocument.findOne({ contentHash }, { _id: 0 }).lean();
    if (existing) return { document: existing, duplicate: true };

    const { type, pages } = await extract(filename, buffer);
    const chunks = chunkPages(pages.map((p) => ({ ...p, text: redactString(p.text) })));
    if (chunks.length === 0) throw bad('No text found in the file');
    if (chunks.length > MAX_CHUNKS) throw bad('Document is too long');

    await this.ready();
    const vectors = await this.#embed(chunks.map((c) => c.text));
    const safeName = filename.replace(/[^\w. -]/g, '_').slice(-120);
    const document = await KnowledgeDocument.create({
      filename: safeName,
      type,
      contentHash,
      uploadedBy,
      pageCount: pages.length,
      chunkCount: chunks.length,
    });
    await Chunk.insertMany(
      chunks.map((c, i) => ({
        ...c,
        docId: document.docId,
        filename: safeName,
        embedding: vectors[i],
      })),
    );
    const { _id, ...plain } = document.toObject();
    return { document: plain, duplicate: false };
  }

  async available() {
    return Boolean(await KnowledgeDocument.exists({}));
  }

  /** The best passages across all queries, each listed once. */
  async retrieve(queries, limit = TOP_K) {
    await this.ready();
    const vectors = await this.#embed(queries);
    const results = (await Promise.all(vectors.map((v) => vectorSearch(v, { limit })))).flat();
    const best = new Map();
    for (const hit of results.sort((a, b) => b.score - a.score)) {
      if (!best.has(hit.chunkId)) best.set(hit.chunkId, hit);
    }
    return [...best.values()].slice(0, limit);
  }

  /** Load the bundled runbooks. Already-loaded ones are skipped by content. */
  async seed(dir = runbookDir) {
    const files = (await readdir(dir)).filter((f) => f.endsWith('.md') && f !== 'SOURCES.md');
    let added = 0;
    for (const filename of files.sort()) {
      const buffer = await readFile(join(dir, filename));
      const { duplicate } = await this.add({ filename, buffer, uploadedBy: 'seed' });
      if (!duplicate) added += 1;
    }
    return added;
  }
}
