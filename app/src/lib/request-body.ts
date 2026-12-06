export async function readBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit)
    return { status: 413 } as const;
  const reader = request.body?.getReader();
  if (!reader) return { bytes: new Uint8Array() };
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return { status: 413 } as const;
      }
      chunks.push(value);
    }
  } catch {
    return { status: 400 } as const;
  } finally {
    reader.releaseLock();
  }
  return { bytes: Buffer.concat(chunks, size) };
}

export function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}
