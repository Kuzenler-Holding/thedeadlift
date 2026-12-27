/** Builds takes away from the picture, so nothing stutters while the pit learns to make noise. */
import { renderTake, type SoundName } from "./takes";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<[SoundName, number][]>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

scope.onmessage = ({ data: jobs }) => {
  for (const [name, take] of jobs) {
    const data = renderTake(name, take);
    scope.postMessage({ name, take, data }, data.map((d) => d.buffer));
  }
  scope.postMessage(null);
};
