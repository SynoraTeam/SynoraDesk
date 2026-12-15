export const DEFAULT_CONSOLE_CAPACITY = 20_000;
export const MAX_CONSOLE_LINE_CHARS = 8_192;
const ANSI_STRIP_REGEX = /(?:\u001b|\x1b)(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;

export interface ConsoleLineEntry {
  id: number;
  raw: string;
  plain: string;
  plainLower: string;
}

export function stripAnsiSequences(input: string): string {
  if (!input || input.indexOf('\x1b') === -1) return input;
  return input.replace(ANSI_STRIP_REGEX, '');
}

export function clampConsoleLine(line: string): string {
  if (line.length <= MAX_CONSOLE_LINE_CHARS) return line;
  return `${line.slice(0, MAX_CONSOLE_LINE_CHARS)} ... [truncated ${line.length - MAX_CONSOLE_LINE_CHARS} chars]`;
}

/**
 * Bounded O(1)-append ring buffer for high-volume server console output.
 */
export class ConsoleRingBuffer {
  readonly capacity: number;
  private slots: Array<ConsoleLineEntry | undefined>;
  private head = 0;
  private count = 0;
  private nextId = 1;
  private hasLiveTail = false;
  totalAppended = 0;
  droppedCount = 0;

  constructor(capacity = DEFAULT_CONSOLE_CAPACITY) {
    this.capacity = Math.max(100, capacity);
    this.slots = new Array(this.capacity);
  }

  get length(): number {
    return this.count;
  }

  private makeEntry(rawLine: string): ConsoleLineEntry {
    const clamped = clampConsoleLine(rawLine);
    const plain = stripAnsiSequences(clamped);
    return {
      id: this.nextId++,
      raw: clamped,
      plain,
      plainLower: plain.toLowerCase(),
    };
  }

  private pushOne(rawLine: string): void {
    const entry = this.makeEntry(rawLine);
    if (this.count < this.capacity) {
      const idx = (this.head + this.count) % this.capacity;
      this.slots[idx] = entry;
      this.count++;
    } else {
      this.slots[this.head] = entry;
      this.head = (this.head + 1) % this.capacity;
      this.droppedCount++;
    }
    this.totalAppended++;
  }

  private popTail(): void {
    if (this.count === 0) return;
    const tailIdx = (this.head + this.count - 1) % this.capacity;
    this.slots[tailIdx] = undefined;
    this.count--;
  }

  /**
   * Appends committed lines and optionally updates/replaces the trailing live (CR-redrawn) line.
   */
  appendBatch(completedLines: string[], liveLine: string | null = null): void {
    if (this.hasLiveTail) {
      this.popTail();
      this.hasLiveTail = false;
    }

    for (let i = 0; i < completedLines.length; i++) {
      this.pushOne(completedLines[i]);
    }

    if (liveLine !== null && liveLine.length > 0) {
      this.pushOne(liveLine);
      this.hasLiveTail = true;
    }
  }

  addDropped(count: number): void {
    if (count > 0) {
      this.droppedCount += count;
    }
  }

  getAt(index: number): ConsoleLineEntry | undefined {
    if (index < 0 || index >= this.count) return undefined;
    return this.slots[(this.head + index) % this.capacity];
  }

  filter(queryLower: string): ConsoleLineEntry[] {
    if (!queryLower) {
      const out = new Array<ConsoleLineEntry>(this.count);
      for (let i = 0; i < this.count; i++) {
        out[i] = this.slots[(this.head + i) % this.capacity]!;
      }
      return out;
    }
    const matches: ConsoleLineEntry[] = [];
    for (let i = 0; i < this.count; i++) {
      const entry = this.slots[(this.head + i) % this.capacity]!;
      if (entry.plainLower.includes(queryLower)) {
        matches.push(entry);
      }
    }
    return matches;
  }

  /**
   * Builds a Blob in bounded chunks to export logs as TXT without duplicating the full buffer in one giant string.
   */
  exportAsBlob(): Blob {
    const parts: string[] = [];
    const chunkSize = 2000;
    let chunk: string[] = [];
    for (let i = 0; i < this.count; i++) {
      const entry = this.slots[(this.head + i) % this.capacity];
      if (entry) {
        chunk.push(entry.plain);
        if (chunk.length >= chunkSize) {
          parts.push(chunk.join('\n') + '\n');
          chunk = [];
        }
      }
    }
    if (chunk.length > 0) {
      parts.push(chunk.join('\n'));
    }
    return new Blob(parts, { type: 'text/plain;charset=utf-8' });
  }

  clear(): void {
    this.slots.fill(undefined);
    this.head = 0;
    this.count = 0;
    this.hasLiveTail = false;
    this.droppedCount = 0;
    this.totalAppended++;
  }
}

/**
 * Streaming chunk-to-line parser avoiding O(N^2) character-by-character string concatenation.
 */
export class ConsoleChunkParser {
  private currentParts: string[] = [];
  private currentLen = 0;
  private truncated = false;

  pushChunks(chunks: string[]): { completed: string[]; liveLine: string | null } {
    const completed: string[] = [];

    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c];
      if (!chunk) continue;

      let segStart = 0;
      for (let i = 0; i < chunk.length; i++) {
        const code = chunk.charCodeAt(i);
        if (code === 13 /* \r */) {
          if (i > segStart) {
            this.appendSegment(chunk.slice(segStart, i));
          }
          if (i + 1 < chunk.length && chunk.charCodeAt(i + 1) === 10 /* \n */) {
            // CRLF: let the upcoming \n commit the line
            segStart = i + 1;
          } else {
            // Standalone CR: reset current line for progress bar redraw
            this.resetLine();
            segStart = i + 1;
          }
        } else if (code === 10 /* \n */) {
          if (i > segStart) {
            this.appendSegment(chunk.slice(segStart, i));
          }
          completed.push(this.flushLine());
          segStart = i + 1;
        } else if (code === 0 /* \0 */) {
          if (i > segStart) {
            this.appendSegment(chunk.slice(segStart, i));
          }
          segStart = i + 1;
        }
      }

      if (segStart < chunk.length) {
        this.appendSegment(chunk.slice(segStart));
      }

      // Preserve Wings logical log entry boundary when chunk doesn't end with \n or \r
      const lastCode = chunk.charCodeAt(chunk.length - 1);
      if (lastCode !== 10 && lastCode !== 13) {
        completed.push(this.flushLine());
      }
    }

    const liveLine = this.currentLen > 0 ? this.peekLine() : null;
    return { completed, liveLine };
  }

  private appendSegment(seg: string): void {
    if (this.truncated || !seg) return;
    const remaining = MAX_CONSOLE_LINE_CHARS - this.currentLen;
    if (remaining <= 0) {
      this.currentParts.push(' ... [truncated]');
      this.currentLen += 17;
      this.truncated = true;
      return;
    }
    if (seg.length > remaining) {
      this.currentParts.push(seg.slice(0, remaining), ' ... [truncated]');
      this.currentLen = MAX_CONSOLE_LINE_CHARS + 17;
      this.truncated = true;
      return;
    }
    this.currentParts.push(seg);
    this.currentLen += seg.length;
  }

  private peekLine(): string {
    if (this.currentParts.length === 0) return '';
    if (this.currentParts.length === 1) return this.currentParts[0];
    const joined = this.currentParts.join('');
    this.currentParts = [joined];
    return joined;
  }

  private flushLine(): string {
    const line = this.peekLine();
    this.resetLine();
    return line;
  }

  private resetLine(): void {
    this.currentParts = [];
    this.currentLen = 0;
    this.truncated = false;
  }

  reset(): void {
    this.resetLine();
  }
}
