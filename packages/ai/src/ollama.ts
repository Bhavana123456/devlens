import { ChatOllama } from "@langchain/ollama";
import type { LlmProvider } from "./types.js";

export interface OllamaOptions {
  /** Default http://localhost:11434 */
  baseUrl?: string;
  /** Default llama3.2 */
  model?: string;
  /** Context window in tokens. */
  numCtx?: number;
  timeoutMs?: number;
  /**
   * Source-derived text must not leave the machine by default. A non-local Ollama
   * host is refused unless the user explicitly opts in here.
   */
  allowRemote?: boolean;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** A local model via Ollama, driven through LangChain's ChatOllama. Free, open source, offline. */
export class OllamaProvider implements LlmProvider {
  readonly name: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly numCtx: number;
  private readonly timeoutMs: number;

  constructor(options: OllamaOptions = {}) {
    this.baseUrl = options.baseUrl ?? "http://localhost:11434";
    this.model = options.model ?? "llama3.2";
    this.numCtx = options.numCtx ?? 8192;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    const host = new URL(this.baseUrl).hostname;
    if (!LOCAL_HOSTS.has(host) && !options.allowRemote) {
      throw new Error(
        `Refusing to send analysis data to non-local Ollama host "${host}". Set allowRemote: true to opt in.`,
      );
    }
    this.name = `ollama:${this.model}`;
  }

  async generate(request: { system: string; prompt: string; json?: boolean }): Promise<string> {
    const chat = new ChatOllama({
      baseUrl: this.baseUrl,
      model: this.model,
      temperature: 0, // as repeatable as a model gets
      numCtx: this.numCtx,
      ...(request.json ? { format: "json" } : {}),
    });
    const message = await chat.invoke(
      [
        { role: "system", content: request.system },
        { role: "user", content: request.prompt },
      ],
      { signal: AbortSignal.timeout(this.timeoutMs) },
    );
    const c = message.content;
    return typeof c === "string" ? c : c.map((part) => ("text" in part && typeof part.text === "string" ? part.text : "")).join("");
  }
}
