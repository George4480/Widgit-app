// The Worker the alignment check runs in (src/runtime/align.ts starts it): one request in, one answer out.

import { answer, type AlignRequest } from './align';

addEventListener('message', (event: MessageEvent<AlignRequest>) => postMessage(answer(event.data)));
