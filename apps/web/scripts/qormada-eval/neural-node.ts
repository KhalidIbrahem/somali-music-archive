/** The neural note detector (lib/qormada/neural.ts) run from Node for the evaluation scripts. */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { detectNotes, NEURAL_RATE, type NeuralNote } from '@/lib/qormada/neural';

function decode(path: string, rate: number): Float32Array {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 30 },
  );
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/** Basic Pitch in Node: the model read from public/ into memory (no file fetch in tfjs without tfjs-node). */
export async function neuralNotes(file: string): Promise<NeuralNote[]> {
  const tf = await import('@tensorflow/tfjs');
  const dir = 'public/models/basic-pitch';
  const json = JSON.parse(readFileSync(`${dir}/model.json`, 'utf8')) as {
    modelTopology: object;
    weightsManifest: { paths: string[]; weights: never[] }[];
  };
  const bin = readFileSync(`${dir}/${json.weightsManifest[0]!.paths[0]!}`);
  const model = tf.loadGraphModel(
    tf.io.fromMemory({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest[0]!.weights,
      weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength),
    }),
  );
  return detectNotes(decode(file, NEURAL_RATE), model);
}
