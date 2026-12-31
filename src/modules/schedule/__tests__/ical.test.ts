import { describe, expect, it, vi } from "vitest";
import ICAL from "ical.js";
vi.mock("../../../config/env.js", () => ({ env: { smtp: { fromName: "Teacher", from: "teacher@example.test" } } }));
import { buildIcal } from "../schedule.service.js";

describe("booking calendar invitations", () => {
  it.each(["REQUEST", "CANCEL"] as const)("generates a parseable %s with the CalDAV UID", (method) => {
    const input = { uid: "booking-1", startsAt: new Date("2027-01-01T10:00:00Z"), endsAt: new Date("2027-01-01T11:00:00Z"), summary: "Clase, inglés; prueba", attendeeEmail: "student@example.test" };
    const stored = new ICAL.Component(ICAL.parse(buildIcal(input)));
    const invite = new ICAL.Component(ICAL.parse(buildIcal({ ...input, method })));
    expect(invite.getFirstPropertyValue("method")).toBe(method);
    const event = invite.getFirstSubcomponent("vevent")!;
    expect(event.getFirstPropertyValue("uid")).toBe(stored.getFirstSubcomponent("vevent")!.getFirstPropertyValue("uid"));
    expect(event.getFirstPropertyValue("summary")).toBe(input.summary);
    expect(event.getFirstPropertyValue("dtstart")!.toString()).toBe("2027-01-01T10:00:00Z");
    if (method === "CANCEL") expect(event.getFirstPropertyValue("status")).toBe("CANCELLED");
  });
});
