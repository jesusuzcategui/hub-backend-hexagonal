import { describe, expect, it, vi } from "vitest";
import { jwtVerify } from "jose";

vi.mock("../../../config/env.js", () => ({ env: { calls: {
  apiKey: "test-key", apiSecret: "test-secret-that-is-at-least-32-bytes", serverUrl: "wss://rtc.example.test",
  baseUrl: "https://calls.example.test", graceMinutes: 10,
} } }));
import { callLink, checkCallWindow, createCallToken, verifyCode } from "../calls.js";

const id = "a2ef2ce0-5fee-4e46-8253-169ed2e40234";
const appointment = { status: "confirmed", startsAt: new Date("2030-01-01T12:00:00Z"), endsAt: new Date("2030-01-01T13:00:00Z") };
const code = (role: "guest" | "host" = "guest") => callLink("booking", id, role).split("/").pop()!;

describe("call access", () => {
  it("verifies signed codes and rejects tampering", () => {
    expect(verifyCode(code())).toEqual({ type: "booking", id, role: "guest" });
    const [body, sig] = code().split(".");
    const changed = Buffer.from(JSON.stringify({ type: "booking", id, role: "host" })).toString("base64url");
    expect(() => verifyCode(`${changed}.${sig}`)).toThrowError(expect.objectContaining({ code: "INVALID_CODE", statusCode: 403 }));
    expect(() => verifyCode(`${body}.${sig.slice(0, -1)}!`)).toThrowError(expect.objectContaining({ code: "INVALID_CODE" }));
  });
  it("enforces inclusive grace boundaries and cancellation", () => {
    expect(() => checkCallWindow(appointment, new Date("2030-01-01T11:49:59.999Z"))).toThrowError(expect.objectContaining({ code: "CALL_TOO_EARLY" }));
    for (const time of ["2030-01-01T11:50:00Z", "2030-01-01T12:30:00Z", "2030-01-01T13:10:00Z"]) expect(() => checkCallWindow(appointment, new Date(time))).not.toThrow();
    expect(() => checkCallWindow(appointment, new Date("2030-01-01T13:10:00.001Z"))).toThrowError(expect.objectContaining({ code: "CALL_ENDED" }));
    expect(() => checkCallWindow({ ...appointment, status: "cancelled" }, new Date("2030-01-01T12:00:00Z"))).toThrowError(expect.objectContaining({ code: "CALL_CANCELLED" }));
  });
  it.each(["booking", "mentoring"] as const)("issues scoped tokens for %s", async (type) => {
    for (const role of ["guest", "host"] as const) {
      const result = await createCallToken({ type, id, role }, "Ana");
      const { payload } = await jwtVerify(result.token, new TextEncoder().encode("test-secret-that-is-at-least-32-bytes"));
      expect(result.serverUrl).toBe("wss://rtc.example.test");
      expect(result.roomName).toBe(`${type === "booking" ? "clase" : "asesoria"}-${id}`);
      expect(payload.video).toMatchObject({ room: result.roomName, roomJoin: true });
      expect((payload.video as { roomAdmin?: boolean }).roomAdmin ?? false).toBe(role === "host");
      expect(payload.name).toBe("Ana");
      expect(payload.sub).toMatch(new RegExp(`^${role}-`));
      expect(payload.exp! - payload.nbf!).toBeLessThanOrEqual(900);
    }
  });
});

describe("POST /calls/join", () => {
  it("checks the stored appointment before issuing a token", async () => {
    const { default: Fastify } = await import("fastify");
    const { callsRoutes } = await import("../calls.routes.js");
    const { AppError, appErrorBody } = await import("../../../lib/errors.js");
    let row: typeof appointment | undefined = { status: "confirmed", startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 60_000) };
    const app = Fastify();
    app.decorate("drizzle", { select: () => ({ from: () => ({ where: () => ({ limit: async () => row ? [row] : [] }) }) }) } as unknown as import("../../../db/index.js").DrizzleDb);
    app.setErrorHandler((err, _req, reply) => {
      if (err instanceof AppError) return reply.status(err.statusCode).send(appErrorBody(err));
      return reply.status(500).send(err);
    });
    await app.register(callsRoutes);
    const join = (value: string) => app.inject({ method: "POST", url: "/calls/join", payload: { code: value } });
    try {
      const ok = await join(code("host"));
      expect(ok.statusCode).toBe(200);
      expect(ok.json().roomName).toBe(`clase-${id}`);
      row = { ...row!, status: "cancelled" };
      expect((await join(code())).json().error.code).toBe("CALL_CANCELLED");
      row = undefined;
      expect((await join(code())).json().error.code).toBe("INVALID_CODE");
      expect((await join("invalid")).statusCode).toBe(403);
    } finally { await app.close(); }
  });
});
