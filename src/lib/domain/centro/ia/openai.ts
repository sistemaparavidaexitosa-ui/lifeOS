// src/lib/domain/centro/ia/openai.ts
// Herramientas en el formato OpenAI que habla DeepSeek. Puro.
import type { FunctionDeclaration, GeminiSchema } from "../../ai/tools.ts";

export interface EsquemaJson {
  type: "object" | "array" | "string" | "number" | "integer" | "boolean";
  description?: string;
  enum?: string[];
  items?: EsquemaJson;
  properties?: Record<string, EsquemaJson>;
  required?: string[];
  nullable?: boolean;
}

export interface HerramientaOpenAI {
  type: "function";
  function: { name: string; description: string; parameters: EsquemaJson };
}

/** El dialecto de Gemini (tipos en MAYÚSCULAS) al de JSON Schema. */
export function aEsquemaJson(s: GeminiSchema): EsquemaJson {
  const out: EsquemaJson = { type: s.type.toLowerCase() as EsquemaJson["type"] };
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = [...s.enum];
  if (s.items) out.items = aEsquemaJson(s.items);
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, aEsquemaJson(v)]));
  if (s.required) out.required = [...s.required];
  return out;
}

export function aHerramientaOpenAI(d: FunctionDeclaration): HerramientaOpenAI {
  return {
    type: "function",
    function: { name: d.name, description: d.description, parameters: d.parameters ? aEsquemaJson(d.parameters) : { type: "object", properties: {} } }
  };
}

export function herramienta(name: string, description: string, properties: Record<string, EsquemaJson>, required: string[] = []): HerramientaOpenAI {
  return { type: "function", function: { name, description, parameters: { type: "object", properties, required } } };
}
