import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { z } from "zod";
import type { BoundingBox } from "@/db/schema";

export type DetectedSpine = { text: string; title: string | null; author: string | null; box: BoundingBox | null };

export type ModelUsage = { model: string; inputTokens: number; outputTokens: number };

/** `usage` is null for readers that don't call a model (demo, fixture). */
export type ReadResult = { spines: DetectedSpine[]; isShelf: boolean; usage: ModelUsage | null };

export interface SpineReader {
  readonly name: string;
  read(image: Uint8Array): Promise<ReadResult>;
}

export type SpineModel = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
export const SPINE_MODELS: readonly SpineModel[] = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

/** `usage` is set when the model was called and billed before the read failed. */
export class SpineReaderError extends Error {
  constructor(
    message: string,
    readonly usage: ModelUsage | null = null,
    /** What went wrong underneath, for the log; readers only see the message. */
    cause?: unknown,
  ) {
    super(message, { cause });
  }
}

// High-resolution vision tier: larger images gain nothing and cost more tokens.
const MAX_EDGE = 2576;

const SpineSchema = z.object({
  isBookshelf: z.boolean().describe("True if the photo shows books on a shelf or in a stack, false for anything else"),
  spines: z.array(
    z.object({
      text: z.string().describe("Every word legible on the spine, in reading order"),
      title: z.string().nullable().describe("Best guess at the book title, or null if unreadable"),
      author: z.string().nullable().describe("Best guess at the author, or null"),
      // A fixed 0–1000 scale stays correct however the image is resized on the way to the model.
      x: z.number().describe("Left edge of the spine, 0–1000 across the image width"),
      y: z.number().describe("Top edge, 0–1000 down the image height"),
      width: z.number().describe("Width, 0–1000 of the image width"),
      height: z.number().describe("Height, 0–1000 of the image height"),
    }),
  ),
});

const PROMPT = `This is a photo of a bookshelf. List every book spine you can see, from left to right (top shelf first if there are several).
For each spine give the legible text, your best reading of title and author, and its bounding box on a 0–1000 scale of the image's width and height.
Include spines you can only partly read — use null for title/author when you genuinely can't tell. Skip objects that aren't books.
If the photo doesn't show books at all, set isBookshelf to false and return no spines.`;

const isHeif = (b: Uint8Array) => {
  const brand = new TextDecoder().decode(b.subarray(4, 12));
  return brand.startsWith("ftyp") && /hei[cfmsx]|mif1|msf1|hevc/.test(brand.slice(4));
};

/**
 * sharp's prebuilt binaries can't decode HEVC (patent-encumbered), which is what iPhones save.
 * Decode those with libheif compiled to WebAssembly and hand sharp raw pixels instead.
 */
async function openImage(input: Uint8Array) {
  if (!isHeif(input)) return sharp(input);
  const { default: decode } = await import("heic-decode");
  const { width, height, data } = await decode({ buffer: input });
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } });
}

/** Upright, downscaled JPEG so EXIF rotation and huge phone photos never reach the model. */
export async function prepareImage(input: Uint8Array) {
  const { data, info } = await (await openImage(input))
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export class ClaudeSpineReader implements SpineReader {
  readonly name = "claude";
  constructor(
    private readonly model: SpineModel = "claude-opus-5-5",
    private readonly client = new Anthropic(),
  ) {}

  async read(image: Uint8Array): Promise<ReadResult> {
    const prepared = await prepareImage(image);
    // Haiku has no server-side refusal fallback; the others route a declined request to another model.
    const fallback = this.model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
    let response;
    try {
      response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        ...fallback,
        output_config: { effort: "medium", format: betaZodOutputFormat(SpineSchema) },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: prepared.data.toString("base64") } },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw new SpineReaderError("We're reading a lot of shelves right now. Try again in a minute.", null, e);
      if (e instanceof Anthropic.APIError) throw new SpineReaderError("The spine reader is unavailable right now. Try again shortly.", null, e);
      throw e;
    }
    // A failed read is still billed, so its usage travels with the error and counts against the limits.
    const usage: ModelUsage = {
      model: response.model,
      inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
    };
    if (response.stop_reason === "refusal") throw new SpineReaderError("This photo couldn't be read. Try another shot of the shelf.", usage);
    if (response.stop_reason === "max_tokens") throw new SpineReaderError("That shelf has too many books for one photo. Try a closer shot.", usage);
    const parsed = response.parsed_output;
    if (!parsed) throw new SpineReaderError("The spine reader returned something unexpected. Try again.", usage);

    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    const spines = parsed.spines.map((s) => ({
      text: s.text.trim(),
      title: s.title?.trim() || null,
      author: s.author?.trim() || null,
      box:
        s.width > 0 && s.height > 0
          ? {
              x: clamp(s.x / 1000),
              y: clamp(s.y / 1000),
              w: clamp(s.width / 1000),
              h: clamp(s.height / 1000),
            }
          : null,
    }));
    return { spines, isShelf: parsed.isBookshelf || spines.length > 0, usage };
  }
}

/** Used when no API key is configured: returns a fixed, clearly fake shelf so the flow can be exercised end to end. */
export class DemoSpineReader implements SpineReader {
  readonly name = "demo";
  async read(): Promise<ReadResult> {
    const books: [string, string | null, string | null][] = [
      ["THE LEFT HAND OF DARKNESS URSULA K. LE GUIN ACE", "The Left Hand of Darkness", "Ursula K. Le Guin"],
      ["Piranesi Susanna Clarke BLOOMSBURY", "Piranesi", "Susanna Clarke"],
      ["STONER JOHN WILLIAMS", "Stoner", "John Williams"],
      ["SULT KNUT HAMSUN", "Sult", "Knut Hamsun"],
      ["THE REMAINS OF THE", null, null],
      ["Middlemarch George Eliot Penguin Classics", "Middlemarch", "George Eliot"],
      ["~ ~ ~", null, null],
    ];
    const w = 1 / books.length;
    const spines = books.map(([text, title, author], i) => ({ text, title, author, box: { x: i * w + w * 0.1, y: 0.08, w: w * 0.8, h: 0.84 } }));
    return { spines, isShelf: true, usage: null };
  }
}

/** Development only: replays a recorded reading from a JSON file, so matching and review can be tested on a real photo offline. */
export class FixtureSpineReader implements SpineReader {
  readonly name = "fixture";
  constructor(private readonly path: string) {}
  async read(): Promise<ReadResult> {
    return { spines: JSON.parse(await readFile(this.path, "utf8")) as DetectedSpine[], isShelf: true, usage: null };
  }
}

export function defaultSpineReader(): SpineReader {
  const fixture = process.env.SPINE_READER_FIXTURE;
  if (fixture && process.env.NODE_ENV !== "production") return new FixtureSpineReader(fixture);
  if (!process.env.ANTHROPIC_API_KEY) return new DemoSpineReader();
  const model = SPINE_MODELS.find((m) => m === process.env.SPINE_READER_MODEL) ?? "claude-opus-5-5";
  return new ClaudeSpineReader(model);
}
