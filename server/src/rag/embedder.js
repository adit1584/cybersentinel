// Local sentence embeddings. The model (about 23 MB) is downloaded on first use, then cached.
import { setDefaultResultOrder } from 'node:dns';
import { fileURLToPath } from 'node:url';

export const DIMENSIONS = 384;
const BATCH = 16;
// Outside node_modules, so reinstalling packages does not throw the download away.
const cacheDir = fileURLToPath(new URL('../../../.models', import.meta.url));

async function loadModel(model) {
  // Some networks resolve the model host to an IPv6 route that resets; IPv4 is tried first.
  setDefaultResultOrder('ipv4first');
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = cacheDir;
  return pipeline('feature-extraction', model, { dtype: 'q8' });
}

export function createEmbedder(model) {
  let loading;
  const load = () => {
    loading ??= loadModel(model).catch((err) => {
      loading = undefined; // allow a later retry, e.g. once the network is back
      throw err;
    });
    return loading;
  };

  return async function embed(texts) {
    const extract = await load();
    const vectors = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const output = await extract(texts.slice(i, i + BATCH), {
        pooling: 'mean',
        normalize: true,
      });
      vectors.push(...output.tolist());
    }
    return vectors;
  };
}
