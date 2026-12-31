import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors.js";

const payloadSchema = z.object({
  type: z.enum(["booking", "mentoring"]),
  id: z.string().uuid(),
  role: z.enum(["guest", "host"]),
}).strict();
type Payload = z.infer<typeof payloadSchema>;

function signature(payload: string): Buffer {
  return createHmac("sha256", env.calls.apiSecret).update("hub-call-link:").update(payload).digest();
}

export function callLink(type: Payload["type"], id: string, role: Payload["role"]): string {
  const payload = Buffer.from(JSON.stringify({ type, id, role })).toString("base64url");
  return `${env.calls.baseUrl}/join/${payload}.${signature(payload).toString("base64url")}`;
}

export function verifyCode(code: string): Payload {
  try {
    const parts = code.split(".");
    if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) throw new Error();
    const expected = signature(parts[0]);
    const actual = Buffer.from(parts[1], "base64url");
    if (actual.toString("base64url") !== parts[1] || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error();
    return payloadSchema.parse(JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")));
  } catch {
    throw new AppError(403, "INVALID_CODE", "Invalid call code");
  }
}

export function checkCallWindow(appointment: { status: string; startsAt: Date; endsAt: Date }, now = new Date()): void {
  if (appointment.status === "cancelled") throw new AppError(403, "CALL_CANCELLED", "Call cancelled");
  const grace = env.calls.graceMinutes * 60_000;
  if (now.getTime() < appointment.startsAt.getTime() - grace) throw new AppError(403, "CALL_TOO_EARLY", "Call has not started");
  if (now.getTime() > appointment.endsAt.getTime() + grace) throw new AppError(403, "CALL_ENDED", "Call has ended");
}

export async function createCallToken(payload: Payload, name?: string) {
  const roomName = `${payload.type === "booking" ? "clase" : "asesoria"}-${payload.id}`;
  const token = new AccessToken(env.calls.apiKey, env.calls.apiSecret, {
    identity: `${payload.role}-${randomUUID()}`,
    name: name || (payload.role === "host" ? "Jesús" : "Invitado"),
    ttl: "15m",
  });
  token.addGrant({ roomJoin: true, room: roomName, ...(payload.role === "host" ? { roomAdmin: true } : {}) });
  return { serverUrl: env.calls.serverUrl, token: await token.toJwt(), roomName };
}
