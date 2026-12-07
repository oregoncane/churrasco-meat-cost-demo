// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import CountPage from "./Count";
import NightSummaryPage from "./NightSummary";
import App from "./App";
import { decodeNight, nightFromHash } from "./lib/nightly";

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
});
afterEach(cleanup);

describe("nightly count page", () => {
  it("saves the night, stores it, and opens a summary built from the link", () => {
    render(<CountPage />);
    const before = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1") ?? "null");
    expect(before === null || Array.isArray(before.nightly?.counts)).toBe(true);
    // a save with nothing typed is refused
    fireEvent.click(screen.getByText("Save the night"));
    expect(screen.getByRole("alert")).toBeTruthy();
    for (const [label, v] of [["Picanha", "70"], ["Filet mignon", "30"], ["Beef ancho", "40"], ["Fraldinha", "45"], ["Top sirloin butt", "100"]] as const) {
      fireEvent.change(screen.getByLabelText(`${label} count in lb`), { target: { value: v } });
    }
    for (const [label, v] of [["Rodizio", "200"], ["Child rodizio", "20"], ["Comp child", "5"], ["Light picanha", "10"], ["Light lamb", "8"]] as const) {
      fireEvent.change(screen.getByLabelText(`${label} covers`), { target: { value: v } });
    }
    fireEvent.click(screen.getByText(/Save the night|Save changes/));
    const saved = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1")!);
    const mine = saved.nightly.counts.filter((c: { sample?: boolean }) => !c.sample);
    expect(mine).toHaveLength(1);
    const sales = 200 * 69.95 + 20 * 34.98 + 10 * 46.95 + 8 * 45.95;
    const meatGuests = 200 + 20 * 0.6 + 5 * 0.3 + 10 * (9 / 16);
    expect(mine[0].foodSales).toBeCloseTo(sales, 2);
    expect(mine[0].covers).toMatchObject({ rodizio: 200, child: 20, comp: 5, lightPicanha: 10, lightLamb: 8 });
    const enc = nightFromHash(window.location.hash);
    expect(enc).not.toBeNull();
    const snap = decodeNight(enc!)!;
    expect(snap.foodSales).toBeCloseTo(sales, 2);
    expect(snap.guests).toBeCloseTo(meatGuests, 1);
    expect(snap.headcount).toBe(243);
    expect(snap.covers?.map((c: { id: string }) => c.id)).toEqual(["rodizio", "child", "comp", "halfPrice", "lightPicanha", "lightLamb"]);
  });
});

describe("summary page", () => {
  it("shows an incomplete-link message instead of crashing", () => {
    render(<NightSummaryPage snapshot={null} backHref="/" />);
    expect(screen.getByText(/incomplete/i)).toBeTruthy();
  });
  it("the main page links to both pages", () => {
    render(<App />);
    expect(document.querySelector('a[href="#/count"]')).toBeTruthy();
    expect(document.getElementById("nightly")).toBeTruthy();
    expect(document.querySelector('a[href^="#/night/"]')).toBeTruthy();
    expect(screen.getByText(/Cover prices/)).toBeTruthy();
  });
});
