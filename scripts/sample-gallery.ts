// Builds a page showing each synthetic airline email beside what the extractor read from it.
// Usage: tsx scripts/sample-gallery.ts <samples-dir> <output.html>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createFlightExtractor } from '../src/extractors';
import { ref } from '../tests/unit/extractors/helpers';
import { checkSample, loadSamples } from '../tests/unit/extractors/samples';

const [dir = 'data/airline-samples', output = 'out/airline-samples/index.html'] =
  process.argv.slice(2);
const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  );
const extractor = createFlightExtractor();

const cards = loadSamples(dir).map((sample) => {
  const result = checkSample(sample);
  const flights = extractor.extract(
    ref({ sender: sample.sender, subject: sample.subject, receivedAt: sample.receivedAt }),
    sample.content,
  );
  const rows = flights
    .map(
      (f) =>
        `<tr><td>${f.flightNumber ?? '?'}</td><td>${f.departureAirport ?? '?'} → ${f.arrivalAirport ?? '?'}</td>` +
        `<td>${f.departureTime?.localDate ?? '?'} ${f.departureTime?.localTime ?? ''}</td>` +
        `<td>${f.arrivalTime?.localDate ?? ''} ${f.arrivalTime?.localTime ?? ''}</td>` +
        `<td>${f.status}${f.needsReview ? ' · needs review' : ''}</td><td>${f.bookingReference ?? ''}</td></tr>`,
    )
    .join('');
  const body = sample.content.html
    ? `<iframe sandbox="" srcdoc="${escape(sample.content.html)}"></iframe>`
    : `<pre>${escape(sample.content.text ?? '')}</pre>`;
  const verdict = result.problems.length
    ? `<p class="bad">Differs from a careful reading:<br>${result.problems.map(escape).join('<br>')}</p>`
    : `<p class="good">Read exactly as a careful reader would.</p>`;
  return `<section>
<h2>${escape(sample.id)}</h2>
<p class="meta"><b>From:</b> ${escape(sample.sender)}<br><b>Subject:</b> ${escape(sample.subject)}<br>
<b>Received:</b> ${sample.receivedAt}<br><b>Imitates:</b> ${escape(sample.basedOn)}</p>
<h3>What BOARDED read</h3>
${rows ? `<table><tr><th>Flight</th><th>Route</th><th>Departs</th><th>Arrives</th><th>Status</th><th>Reference</th></tr>${rows}</table>` : '<p>No flights (as intended for mail that is not a booking).</p>'}
${verdict}
<h3>The email</h3>
${body}
</section>`;
});

mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BOARDED sample emails</title>
<style>
body{font-family:system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#22262b;background:#faf7f2}
section{background:#fffefb;border:1px solid #e3ddd3;border-radius:10px;padding:1.2rem;margin:1.5rem 0}
h1,h2{font-family:Georgia,serif;font-weight:500}h3{font-size:.8rem;letter-spacing:.08em;text-transform:uppercase;color:#6e6a64}
.meta{font-size:.85rem;color:#6e6a64;line-height:1.5}table{border-collapse:collapse;width:100%;font-size:.9rem}
td,th{border-bottom:1px solid #e3ddd3;padding:.4rem .5rem;text-align:left}.good{color:#2e7a57}.bad{color:#b4443a}
iframe{width:100%;height:560px;border:1px solid #e3ddd3;border-radius:6px;background:#fff}
pre{white-space:pre-wrap;background:#fff;border:1px solid #e3ddd3;border-radius:6px;padding:1rem;font-size:.8rem;max-height:560px;overflow:auto}
</style></head><body>
<h1>Sample airline emails and what BOARDED reads from them</h1>
<p>Every email here is invented. Each imitates the layout a real airline or travel agent sends; none is a copy of a real message.</p>
${cards.join('\n')}
</body></html>`,
);
console.log(`${output}: ${cards.length} emails`);
