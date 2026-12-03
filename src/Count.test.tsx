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
    fireEvent.change(screen.getByLabelText("Food sales"), { target: { value: "18500" } });
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "240" } });
    fireEvent.click(screen.getByText(/Save the night|Save changes/));
    const saved = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1")!);
    const mine = saved.nightly.counts.filter((c: { sample?: boolean }) => !c.sample);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ guests: 240, foodSales: 18500 });
    const enc = nightFromHash(window.location.hash);
    expect(enc).not.toBeNull();
    const snap = decodeNight(enc!)!;
    expect(snap.guests).toBe(240);
    expect(snap.foodSales).toBe(18500);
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
  });
});
