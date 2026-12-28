// Talks to the DAWbot coach endpoint (POST /v1/coach in server/proxy.mjs).
import { API_TOKEN, API_URL } from '../config';

export type ChatTurn = { role: 'user' | 'assistant'; text: string };
// The server appends its sources to `answer`, so they need no separate display.
export type CoachReply = { answer: string; steps: string[] };

export const chatEnabled = API_URL !== '';

type Raw = {
  answer?: unknown;
  steps?: { instruction?: unknown }[];
  error?: { message?: unknown };
};

const MESSAGES: Record<number, string> = {
  401: 'DAWbot could not sign you in. Try again later.',
  402: "You're out of DAWbot questions for now.",
  413: 'That question is too long. Try a shorter one.',
  429: 'DAWbot is busy right now. Try again in a minute.',
};

export async function askCoach(question: string, daw: string, history: ChatTurn[]): Promise<CoachReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/coach`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(API_TOKEN ? { authorization: `Bearer ${API_TOKEN}` } : {}) },
      body: JSON.stringify({
        question,
        daw,
        context: 'Asked from the DAWbot phone app. You cannot see their screen, so explain in words and keep it short.',
        history: history.slice(-10),
      }),
      signal: controller.signal,
    });
  } catch {
    throw new Error(controller.signal.aborted ? 'DAWbot took too long to answer. Try again.' : "Can't reach DAWbot. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  let body: Raw = {};
  try {
    body = (await res.json()) as Raw;
  } catch {
    // Non-JSON body: handled by the status check below.
  }
  if (!res.ok) throw new Error(MESSAGES[res.status] ?? 'Something went wrong. Try again.');
  if (typeof body.answer !== 'string' || !body.answer.trim()) throw new Error('DAWbot sent an empty answer. Try asking another way.');

  return {
    answer: body.answer.trim(),
    steps: (Array.isArray(body.steps) ? body.steps : []).map((s) => (typeof s?.instruction === 'string' ? s.instruction : '')).filter(Boolean),
  };
}
