import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const MARKERS = [
  /appendBuffer/,
  /SourceBuffer/,
  /MediaSource/,
  /VideoPlaybackAbrRequest/,
  /googlevideo/i,
  /videoplayback/i,
  /media[-_ ]?tap/i,
  /transcri/i,
];
const SCANNED = /\.(js|mjs|json|html|css)$/;
const VENDORED = /[\/]vendor[\/]/;

/** Fails a Chrome build that carries any trace of the Firefox-only YouTube transcription feature, identifiers included; the Chrome Web Store removes extensions that read YouTube media. */
export function checkChromeBundle(directory) {
  const leaks = [];

  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);

    if (!entry.isFile() || !SCANNED.test(entry.name) || VENDORED.test(path)) {
      continue;
    }

    const content = readFileSync(path, 'utf8');

    for (const marker of MARKERS) {
      const match = marker.exec(content);

      if (match) {
        leaks.push(`${path}: ${content.slice(Math.max(match.index - 40, 0), match.index + 60).replace(/\s+/g, ' ')}`);
      }
    }
  }

  if (leaks.length) {
    throw new Error(`YouTube transcription code found in the Chrome build:\n${leaks.join('\n')}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    checkChromeBundle(process.argv[2] ?? 'jiten.reader');
    console.log('Chrome bundle is free of YouTube transcription code');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
