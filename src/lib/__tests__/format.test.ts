import { describe, it, expect } from "vitest";
import { formatStopWindow, fullName, initials } from "@/lib/format";

describe("fullName", () => {
  it("joins first and last name", () => {
    expect(fullName({ firstName: "Dmytro", lastName: "Chaika" })).toBe("Dmytro Chaika");
  });
  it("drops a missing last name", () => {
    expect(fullName({ firstName: "Vasia", lastName: null })).toBe("Vasia");
  });
  it("returns empty string for null/undefined user", () => {
    expect(fullName(null)).toBe("");
    expect(fullName(undefined)).toBe("");
  });
});

describe("initials", () => {
  it("uses first letters of first and last name, uppercased", () => {
    expect(initials({ firstName: "Dmytro", lastName: "Chaika" })).toBe("DC");
  });
  it("falls back to a single letter when no last name", () => {
    expect(initials({ firstName: "Vasia", lastName: null })).toBe("V");
  });
  it("falls back to the email initial when no name", () => {
    expect(initials({ firstName: null, lastName: null, email: "a@b.com" })).toBe("A");
  });
  it("returns ? for a null user", () => {
    expect(initials(null)).toBe("?");
  });
});

describe('formatStopWindow', () => {
  it('prints both dates when the window runs overnight', () => {
    expect(
      formatStopWindow({ windowDate: '2026-12-20', windowStart: '18:00', windowEnd: '06:00', windowEndDate: '2026-12-21' }),
    ).toBe('20.12 18:00 – 21.12 06:00');
  });
  it('date and hours', () => {
    expect(formatStopWindow({ windowDate: '2026-08-14', windowStart: '08:00', windowEnd: '10:00' })).toBe('14.08 · 08:00–10:00');
  });
  it('a date without hours still shows the date', () => {
    expect(formatStopWindow({ windowDate: '2026-08-14', windowStart: null, windowEnd: null })).toBe('14.08');
    expect(formatStopWindow({ windowDate: '2026-08-14', windowStart: '00:00', windowEnd: '00:00' })).toBe('14.08');
  });
  it('hours without a date', () => {
    expect(formatStopWindow({ windowDate: null, windowStart: '08:00', windowEnd: null })).toBe('08:00');
  });
  it('nothing when there is neither', () => {
    expect(formatStopWindow({})).toBe('');
  });
});
