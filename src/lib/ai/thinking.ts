export interface SplitThoughtChunk {
  thoughts: string;
  answer: string;
}

const OPEN_TAG = "<think>";
const CLOSE_TAG = "</think>";

/**
 * Stateful streaming splitter that separates `<think>...</think>` XML reasoning
 * blocks from final answer text even when tags split arbitrarily across chunks.
 */
export class ThinkTagStreamSplitter {
  private insideThink = false;
  private carry = "";

  push(chunk: string): SplitThoughtChunk {
    if (!chunk) return { thoughts: "", answer: "" };
    let buffer = this.carry + chunk;
    this.carry = "";

    let thoughts = "";
    let answer = "";

    while (buffer.length > 0) {
      if (!this.insideThink) {
        const openIdx = buffer.indexOf(OPEN_TAG);
        if (openIdx !== -1) {
          answer += buffer.slice(0, openIdx);
          buffer = buffer.slice(openIdx + OPEN_TAG.length);
          this.insideThink = true;
          continue;
        }

        const partial = trailingPrefixLength(buffer, OPEN_TAG);
        if (partial > 0) {
          answer += buffer.slice(0, buffer.length - partial);
          this.carry = buffer.slice(buffer.length - partial);
        } else {
          answer += buffer;
        }
        break;
      } else {
        const closeIdx = buffer.indexOf(CLOSE_TAG);
        if (closeIdx !== -1) {
          thoughts += buffer.slice(0, closeIdx);
          buffer = buffer.slice(closeIdx + CLOSE_TAG.length);
          this.insideThink = false;
          continue;
        }

        const partial = trailingPrefixLength(buffer, CLOSE_TAG);
        if (partial > 0) {
          thoughts += buffer.slice(0, buffer.length - partial);
          this.carry = buffer.slice(buffer.length - partial);
        } else {
          thoughts += buffer;
        }
        break;
      }
    }

    return { thoughts, answer };
  }

  flush(): SplitThoughtChunk {
    const rest = this.carry;
    this.carry = "";
    if (!rest) return { thoughts: "", answer: "" };
    return this.insideThink ? { thoughts: rest, answer: "" } : { thoughts: "", answer: rest };
  }

  reset(): void {
    this.insideThink = false;
    this.carry = "";
  }
}

function trailingPrefixLength(text: string, tag: string): number {
  const maxCheck = Math.min(text.length, tag.length - 1);
  for (let len = maxCheck; len >= 1; len -= 1) {
    if (text.endsWith(tag.slice(0, len))) {
      return len;
    }
  }
  return 0;
}

/**
 * Extract native Gemini candidate parts into separate thought & answer text,
 * falling back to XML `<think>...</think>` separation when needed.
 */
export function extractCandidateParts(
  parts: readonly { text?: string; thought?: boolean }[] | undefined,
  xmlSplitter: ThinkTagStreamSplitter,
): SplitThoughtChunk {
  if (!parts || parts.length === 0) {
    return { thoughts: "", answer: "" };
  }

  let thoughts = "";
  let answer = "";

  for (const part of parts) {
    if (!part.text) continue;
    if (part.thought === true) {
      thoughts += part.text;
    } else {
      const split = xmlSplitter.push(part.text);
      thoughts += split.thoughts;
      answer += split.answer;
    }
  }

  return { thoughts, answer };
}
