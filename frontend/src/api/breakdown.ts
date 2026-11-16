import { api } from "./client";

/**
 * What is sent about a task to have its steps suggested; `detail` 1 (a few big steps) to 5 (many tiny ones), `avoid` the
 * steps shown, when "Again" asks for others.
 */
export interface BreakdownAsk {
  title: string;
  notes?: string;
  parent?: string;
  existing?: string[];
  avoid?: string[];
  detail: number;
}

export const suggestBreakdown = (body: BreakdownAsk) => api<{ steps: string[] }>("/breakdown", { body }).then((r) => r.steps);
