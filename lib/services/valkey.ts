import { createConnection } from "node:net";

const MAX_REPLY_BYTES = 8 * 1024 * 1024;
type Reply = string | number | null;

export function isValkeyConfigured(): boolean {
  return Boolean(process.env.VALKEY_HOST);
}

function encode(parts: string[]): string {
  return `*${parts.length}\r\n` + parts.map(
    (part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`,
  ).join("");
}

function readReply(buffer: Buffer): { value: Reply; consumed: number } | undefined {
  const lineEnd = buffer.indexOf("\r\n");
  if (lineEnd < 0) return;
  const line = buffer.toString("utf8", 1, lineEnd);
  const lineSize = lineEnd + 2;

  switch (buffer[0]) {
    case 43: // +
      return { value: line, consumed: lineSize };
    case 45: // -
      throw new Error(`Valkey command failed: ${line}`);
    case 58: // :
      return { value: Number(line), consumed: lineSize };
    case 36: { // $
      const size = Number(line);
      if (size === -1) return { value: null, consumed: lineSize };
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_REPLY_BYTES) {
        throw new Error("Invalid Valkey reply length");
      }
      const consumed = lineSize + size + 2;
      if (buffer.length < consumed) return;
      return { value: buffer.toString("utf8", lineSize, consumed - 2), consumed };
    }
    default:
      throw new Error("Unsupported Valkey reply");
  }
}

// Each request contains at most AUTH and one application command. Keep the
// socket within the request lifetime and bound reply size and wall-clock time.
export async function commandValkey(...parts: string[]): Promise<Reply> {
  const host = process.env.VALKEY_HOST;
  if (!host) throw new Error("VALKEY_HOST is missing");
  const password = process.env.VALKEY_PASSWORD;
  const port = Number(process.env.VALKEY_PORT ?? 6379);

  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timeout = setTimeout(() => socket.destroy(new Error("Valkey request timed out")), 1_500);
    let buffer: Buffer = Buffer.alloc(0);
    let awaitingAuth = Boolean(password);
    socket.once("connect", () => {
      socket.write((password ? encode(["AUTH", password]) : "") + encode(parts));
    });
    socket.once("error", reject);
    socket.once("close", () => {
      clearTimeout(timeout);
      reject(new Error("Valkey connection closed before the reply"));
    });
    socket.on("data", (chunk) => {
      try {
        buffer = Buffer.concat([buffer, typeof chunk === "string" ? Buffer.from(chunk) : chunk]);
        if (buffer.length > MAX_REPLY_BYTES) throw new Error("Valkey reply is too large");

        if (awaitingAuth) {
          const reply = readReply(buffer);
          if (!reply) return;
          if (reply.value !== "OK") throw new Error("Valkey authentication failed");
          awaitingAuth = false;
          buffer = buffer.subarray(reply.consumed);
        }

        const reply = readReply(buffer);
        if (reply) {
          resolve(reply.value);
          socket.destroy();
        }
      } catch (error) {
        reject(error);
        socket.destroy();
      }
    });
  });
}
