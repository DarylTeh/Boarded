// Prints how the extractor reads each synthetic airline email. Usage: tsx scripts/airline-samples.ts
import { checkSample, loadSamples } from '../tests/unit/extractors/samples';

const results = loadSamples().map(checkSample);
for (const result of results) {
  const mark = result.problems.length ? 'FAIL' : 'ok  ';
  console.log(`${mark} ${result.id} (${result.found}/${result.expected} flights)`);
  for (const problem of result.problems) console.log(`       ${problem}`);
}
const passed = results.filter((r) => !r.problems.length).length;
console.log(`\n${passed} of ${results.length} emails read exactly`);
