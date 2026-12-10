import OpenAI from "openai";
import { z } from "zod";

export const Quote = z.object({
  title: z.string(),
  diagnosis: z.string(),
  urgency: z.enum(["low", "medium", "high"]),
  price_min_usd: z.number(),
  price_max_usd: z.number(),
  steps: z.array(z.string()).min(2).max(8),
  materials: z.array(z.string()).max(10),
});
export type Quote = z.infer<typeof Quote>;

// OpenAI quote (Codex / platform.openai.com credits).
// Falls back to a deterministic mock when OPENAI_API_KEY is missing
// so the page + voting work without a key.
export async function aiQuote(args: {
  description: string;
  category: string;
}): Promise<Quote> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return mockQuote(args.description, args.category);
  const client = new OpenAI({
    apiKey: key,
    baseURL: "https://api.openai.com/v1",
    timeout: 20_000,
    maxRetries: 0,
  });
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  const res = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content:
          "You quote home repairs. Return ONLY JSON: {title, diagnosis, urgency low|medium|high, price_min_usd, price_max_usd, steps[2-6], materials[]}. Conservative El Salvador pricing in USD. Gas/live-wiring/structural => urgency high.",
      },
      {
        role: "user",
        content: `Category: ${args.category}\nProblem: ${args.description}`,
      },
    ],
    response_format: { type: "json_object" },
    max_tokens: 800,
  });
  const raw = res.choices[0]?.message?.content ?? "{}";
  const parsed = Quote.safeParse(JSON.parse(raw));
  if (!parsed.success) return mockQuote(args.description, args.category);
  return parsed.data;
}

export function mockQuote(description: string, category: string): Quote {
  return {
    title: `${category} fix: ${description.slice(0, 60) || "home repair"}`,
    diagnosis: "Trap/valve wear causing a slow leak. Replace seal kit and test twice.",
    urgency: "medium",
    price_min_usd: 25,
    price_max_usd: 60,
    steps: [
      "Shut off water and place a bucket",
      "Replace seal / trap kit",
      "Leak-test twice and clean area",
    ],
    materials: ["seal kit", "teflon tape", "bucket"],
  };
}
