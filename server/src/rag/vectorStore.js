// MongoDB $vectorSearch only: the same code on atlas-local and Atlas (spec §12).
import { Chunk } from '../models/Document.js';
import { DIMENSIONS } from './embedder.js';

export const INDEX = 'chunk_embedding_index';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function ensureVectorIndex({ timeoutMs = 90_000 } = {}) {
  await Chunk.createCollection().catch((err) => {
    if (err.codeName !== 'NamespaceExists') throw err;
  });
  const find = async () => (await Chunk.collection.listSearchIndexes(INDEX).toArray())[0];
  if (!(await find())) {
    await Chunk.collection.createSearchIndex({
      name: INDEX,
      type: 'vectorSearch',
      definition: {
        fields: [
          { type: 'vector', path: 'embedding', numDimensions: DIMENSIONS, similarity: 'cosine' },
          { type: 'filter', path: 'docId' },
        ],
      },
    });
  }
  const deadline = Date.now() + timeoutMs;
  while (!(await find())?.queryable) {
    if (Date.now() > deadline) throw new Error('Vector index did not become queryable in time');
    await wait(500);
  }
}

export async function vectorSearch(queryVector, { limit = 5, docId } = {}) {
  return Chunk.aggregate([
    {
      $vectorSearch: {
        index: INDEX,
        path: 'embedding',
        queryVector,
        numCandidates: 100,
        limit,
        ...(docId && { filter: { docId } }),
      },
    },
    {
      $project: {
        _id: 0,
        chunkId: 1,
        docId: 1,
        filename: 1,
        page: 1,
        text: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ]);
}
