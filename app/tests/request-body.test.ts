import { expect, it } from 'vitest';
import { POST } from '../src/app/api/graphql/route';

it('counts streamed GraphQL request bytes without relying on Content-Length', async () => {
  const encoder = new TextEncoder();
  const chunk = encoder.encode('é'.repeat(2100));
  let remaining = 3;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      if (remaining-- > 0) controller.enqueue(chunk);
      else controller.close();
    },
    cancel() { cancelled = true; },
  });
  const request = new Request('http://localhost/api/graphql', {
    method: 'POST', body, duplex: 'half',
  } as RequestInit);
  expect((await POST(request)).status).toBe(413);
  expect(cancelled).toBe(true);
});
