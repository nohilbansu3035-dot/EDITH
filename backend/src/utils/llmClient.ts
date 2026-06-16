import axios, { AxiosInstance } from 'axios';
import { env } from '../config/env';
import { logger } from './logger';
import { LLMMessage, LLMResponse } from '../types/agent';

interface OpenRouterChoice {
  message: { content: string };
}

interface OpenRouterResponse {
  choices: OpenRouterChoice[];
  model: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class LLMClient {
  private readonly http: AxiosInstance;
  private readonly defaultModel: string;
  private readonly fallbackModel: string;

  constructor() {
    this.http = axios.create({
      baseURL: env.OPENROUTER_BASE_URL,
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': env.FRONTEND_URL,
        'X-Title': 'EDITH Backend',
      },
      timeout: 60_000,
    });
    this.defaultModel = env.DEFAULT_MODEL;
    this.fallbackModel = env.FALLBACK_MODEL;
  }

  async chat(
    messages: LLMMessage[],
    options: {
      model?: string;
      temperature?: number;
      maxTokens?: number;
      retries?: number;
    } = {},
  ): Promise<LLMResponse> {
    const { model = this.defaultModel, temperature = 0.7, maxTokens = 2000, retries = 2 } = options;

    let lastError: Error | null = null;
    const modelsToTry = [model, this.fallbackModel];

    for (const currentModel of modelsToTry) {
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const response = await this.http.post<OpenRouterResponse>('/chat/completions', {
            model: currentModel,
            messages,
            temperature,
            max_tokens: maxTokens,
          });

          const data = response.data;
          return {
            content: data.choices[0]?.message?.content ?? '',
            model: data.model,
            usage: {
              promptTokens: data.usage?.prompt_tokens ?? 0,
              completionTokens: data.usage?.completion_tokens ?? 0,
              totalTokens: data.usage?.total_tokens ?? 0,
            },
          };
        } catch (err: unknown) {
          lastError = err instanceof Error ? err : new Error(String(err));
          logger.warn({ err: lastError, model: currentModel, attempt }, 'LLM request failed, retrying…');
          if (attempt < retries) {
            await sleep(1000 * (attempt + 1));
          }
        }
      }
    }

    throw lastError ?? new Error('LLM request failed after all retries');
  }

  async complete(prompt: string, options?: Parameters<typeof this.chat>[1]): Promise<string> {
    const response = await this.chat(
      [{ role: 'user', content: prompt }],
      options,
    );
    return response.content;
  }

  async completeWithSystem(systemPrompt: string, userPrompt: string, options?: Parameters<typeof this.chat>[1]): Promise<string> {
    const response = await this.chat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      options,
    );
    return response.content;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Singleton
let _client: LLMClient | null = null;
export function getLLMClient(): LLMClient {
  if (!_client) _client = new LLMClient();
  return _client;
}
