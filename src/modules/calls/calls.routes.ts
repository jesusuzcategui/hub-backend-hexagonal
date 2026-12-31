import type { FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { bookings, mentoringRequests } from "../../db/schema/scheduling.js";
import { rateLimitStoreOptions } from "../../lib/cache";
import { AppError, rateLimitedError } from "../../lib/errors.js";
import { checkCallWindow, createCallToken, verifyCode } from "./calls.js";

export async function callsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(rateLimit, {
    ...rateLimitStoreOptions(fastify, "calls"),
    max: 20,
    timeWindow: "5 minutes",
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: rateLimitedError,
  });
  fastify.post("/calls/join", async (req) => {
    const parsed = z.object({ code: z.string().min(1).max(2048), name: z.string().trim().min(1).max(100).optional() }).safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request");
    const payload = verifyCode(parsed.data.code);
    const table = payload.type === "booking" ? bookings : mentoringRequests;
    const [appointment] = await fastify.drizzle.select({ status: table.status, startsAt: table.startsAt, endsAt: table.endsAt }).from(table).where(eq(table.id, payload.id)).limit(1);
    if (!appointment) throw new AppError(403, "INVALID_CODE", "Invalid call code");
    checkCallWindow(appointment);
    return createCallToken(payload, parsed.data.name);
  });
}
