import { chooseMove } from './engine';
import type { Question, Reply } from './engine';

// Runs the computer chess player away from the picture (see player.ts).

interface Port {
  onmessage:
    ((event: MessageEvent<{ id: number; question: Question }>) => void) | null;
  postMessage(message: { id: number; reply?: Reply }): void;
}
const port = self as unknown as Port;
port.onmessage = ({ data }) => {
  const reply = chooseMove(data.question);
  port.postMessage({ id: data.id, ...(reply ? { reply } : {}) });
};
