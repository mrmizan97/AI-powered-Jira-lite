/**
 * The AI providers Flowboard can talk to (M5). The whole AI layer is written
 * against a provider-agnostic adapter interface, so a tenant can bring their own
 * token for any of these — or, via `OpenAiCompatible` + a custom base URL, any
 * service that speaks the OpenAI chat-completions shape (Groq, OpenRouter,
 * Together, a local Ollama, …).
 */
export enum LlmProvider {
  Anthropic = 'anthropic',
  Gemini = 'gemini',
  OpenAiCompatible = 'openai_compatible',
}
