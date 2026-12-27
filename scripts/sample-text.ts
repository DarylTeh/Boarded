// Prints an airline sample the way the extractor sees it. Usage: tsx scripts/sample-text.ts <id-prefix> [text|html] [samples-dir]
import { htmlToText } from '../src/extractors/html';
import { prepare } from '../src/extractors/prepare';
import { loadSamples } from '../tests/unit/extractors/samples';

const [prefix = '', part = 'html', dir] = process.argv.slice(2);
for (const sample of loadSamples(dir).filter((s) => s.id.startsWith(prefix))) {
  const body =
    part === 'text' || !sample.content.html
      ? (sample.content.text ?? '')
      : htmlToText(sample.content.html);
  console.log(`##### ${sample.id} | ${sample.subject} | recv ${sample.receivedAt}`);
  console.log(JSON.stringify(sample.expected.flights));
  prepare(sample.subject, body).lines.forEach((line, i) =>
    console.log(`${i}| ${line.slice(0, 160)}`),
  );
}
