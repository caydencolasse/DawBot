// Asks the DAWbot coach a question through the server.
import { make } from './api';

export type ChatTurn = { role: 'user' | 'assistant'; text: string };
// The server adds its sources to `answer`, so they need no separate display.
export type CoachReply = { answer: string; steps: string[] };

export async function askCoach(question: string, daw: string, history: ChatTurn[]): Promise<CoachReply> {
  const { info } = await make('coach', {
    question,
    daw,
    context: 'Asked from the DAWbot phone app. You cannot see their screen, so explain in words and keep it short.',
    history: history.slice(-10),
  });
  if (typeof info.answer !== 'string' || !info.answer.trim()) throw new Error('DAWbot sent an empty answer. Try asking another way.');
  return { answer: info.answer.trim(), steps: (info.steps ?? []).map((s) => s?.instruction ?? '').filter(Boolean) };
}
