const FORWARD_MARKER = /forwarded message|original message|begin forwarded/i;
const MAIL_HEADER = /^(date|sent|subject|cc|reply-to)\s*:|^(from|to)\s*:.*@/i;

export interface Prepared {
  lines: string[];
  forwarded: boolean;
  /** Address named in a quoted "From:" header of a forward. */
  originalSender: string | null;
}

/** Strips quote markers and quoted mail headers, and collapses blank lines away. */
export function prepare(subject: string, body: string): Prepared {
  const lines: string[] = [];
  let forwarded = /^\s*fwd?\s*:/i.test(subject);
  let originalSender: string | null = null;
  let inHeader = false;
  for (const raw of body.replace(/\u00a0/g, ' ').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/^[\s>]+/, '').trimEnd();
    if (FORWARD_MARKER.test(line)) {
      forwarded = true;
      inHeader = true;
      continue;
    }
    if (inHeader && MAIL_HEADER.test(line)) {
      if (/^from\s*:/i.test(line)) originalSender ??= line;
      continue;
    }
    inHeader = false;
    if (line) lines.push(line.slice(0, 500));
  }
  return { lines, forwarded, originalSender };
}
