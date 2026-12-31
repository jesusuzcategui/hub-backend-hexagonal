import { describe, it, expect, vi } from "vitest";
import Fastify from "fastify";
import { fetchCalendarData } from "../caldav-report.js";

vi.mock("../../../config/env.js", () => ({ env: { caldav: { url: process.env.RADICALE_TEST_URL, username: "test", password: "test" } } }));
import caldavPlugin from "../../../plugins/caldav.js";

const url = process.env.RADICALE_TEST_URL;
describe.skipIf(!url)("Radicale local", () => {
  it("creates, reports, conditionally updates and deletes an event", async () => {
    const app = Fastify();
    await app.register(caldavPlugin);
    const auth = `Basic ${Buffer.from("test:test").toString("base64")}`;
    const eventUrl = `${url}radicale-test.ics`;
    const event = (summary: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:radicale-test@vanjex.dev\r\nDTSTAMP:20260101T000000Z\r\nDTSTART:20270101T100000Z\r\nDTEND:20270101T110000Z\r\nSUMMARY:${summary}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    try {
      await app.caldav.createEvent("radicale-test", event("initial"));
      await expect(app.caldav.createEvent("radicale-test", event("duplicate"))).rejects.toThrow("412");
      const get = await fetch(eventUrl, { headers: { Authorization: auth } });
      expect(get.status).toBe(200);
      const etag = get.headers.get("etag");
      expect(etag).toBeTruthy();
      const put = (match: string) => fetch(eventUrl, { method: "PUT", headers: { Authorization: auth, "Content-Type": "text/calendar", "If-Match": match }, body: event("updated") });
      expect((await put('"wrong"')).status).toBe(412);
      expect((await put(etag!)).status).toBe(204);
      const config = { url: url!, username: "test", password: "test" };
      const window = { start: new Date("2027-01-01T00:00:00Z"), end: new Date("2027-01-02T00:00:00Z") };
      for (const expand of [false, true]) {
        const data = await fetchCalendarData(config, window, { expand });
        expect(data).toHaveLength(1);
        expect(data[0]).toContain("SUMMARY:updated");
      }
      await app.caldav.deleteEvent("radicale-test");
      await app.caldav.deleteEvent("radicale-test");
      expect(await fetchCalendarData(config, window, { expand: false })).toHaveLength(0);
    } finally {
      await app.caldav.deleteEvent("radicale-test");
      await app.close();
    }
  });
});
