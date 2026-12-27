// Renders the synthetic mock history to out/. Usage: tsx scripts/render.ts <name> [seconds] [fps]
import { renderVideo } from '../src/renderer/render';
import { mockInput } from './mock-input';

const [name = 'preview', seconds = '15', fps = '30'] = process.argv.slice(2);
const input = await mockInput(Number(seconds), Number(fps));
const output = `out/${name}.mp4`;
const started = performance.now();
await renderVideo(input, output, () => undefined);
console.log(
  `${output}: ${input.legs.length} legs, ${seconds}s at ${fps}fps, rendered in ${((performance.now() - started) / 1000).toFixed(1)}s`,
);
