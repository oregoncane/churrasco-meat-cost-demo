// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "./App";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const text = (el: HTMLElement) => el.textContent ?? "";

describe("App", () => {
  it("opens on clearly labeled sample data with all sections", () => {
    render(<App />);
    expect(screen.getByText(/Sample data\./)).toBeTruthy();
    for (const t of ["1. Order guide", "2. What each rodizio guest eats", "3. Monthly guest count", "4. Receive an invoice", "5. Monthly inventory", "6. History", "7. Budget vs expected vs actual", "Price alerts"]) expect(screen.getAllByText(new RegExp(t)).length).toBeGreaterThan(0);
    // IMPS numbers and order guide names are on the page
    expect(screen.getAllByText("184D").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Beef, Ribeye Roll, Lip-On, Boneless/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/sample/i).length).toBeGreaterThan(5);
  });

  it("recalculates expected cost when a price changes, and saves it", () => {
    render(<App />);
    const plan = document.getElementById("plan")!;
    const before = text(within(plan).getByText("Expected meat cost").parentElement!);
    fireEvent.change(screen.getByLabelText("Picanha price per lb"), { target: { value: "20" } });
    const after = text(within(plan).getByText("Expected meat cost").parentElement!);
    expect(after).not.toBe(before);
    const saved = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1")!);
    expect(saved.config.prices.picanha).toBe(20);
    expect(saved.records).toHaveLength(12);
  });

  it("flags a mix that does not sum to 100% and fixes it", () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText("Picanha percent of total meat"), { target: { value: "24" } });
    expect(within(document.getElementById("consumption")!).getByRole("alert").textContent).toMatch(/110\.0%/);
    fireEvent.click(screen.getByText("Scale to 100%"));
    expect(screen.queryByText(/must be 100/)).toBeNull();
    expect(screen.getByText("adds to 100")).toBeTruthy();
  });

  it("switches to oz-per-guest entry without changing the total", () => {
    render(<App />);
    fireEvent.click(screen.getByText("Oz per guest"));
    expect(screen.getByLabelText("Picanha cooked ounces per guest")).toBeTruthy();
    expect((screen.getByLabelText("Picanha cooked ounces per guest") as HTMLInputElement).value).toBe("2.24");
    expect(text(screen.getByLabelText("Total cooked ounces per guest"))).toBe("16.0");
  });

  it("starts with my own data, then a typed month shows actual usage and a flag", () => {
    render(<App />);
    fireEvent.click(screen.getByText("Start with my own data"));
    expect(screen.queryByText(/Sample data\./)).toBeNull();
    expect(screen.getByText(/No months yet/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Inventory month"), { target: { value: "2026-05" } });
    fireEvent.change(screen.getByLabelText("Rodizio guests this month"), { target: { value: "5000" } });
    fireEvent.change(screen.getByLabelText("Picanha purchases lb"), { target: { value: "1000" } });
    fireEvent.change(screen.getByLabelText("Picanha ending lb"), { target: { value: "100" } });
    const inv = document.getElementById("inventory")!;
    // 5000 guests x 0.209 lb = 1,044.8 expected; actual 900 is -13.9% (under)
    expect(text(inv)).toMatch(/Under/);
    expect(text(inv)).toMatch(/900\.0/);
    const saved = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1")!);
    expect(saved.records).toHaveLength(1);
    expect(saved.records[0].inventory.picanha.end).toBe(100);
  });

  it("budget section compares budget, expected and actual", () => {
    render(<App />);
    const b = document.getElementById("budget")!;
    expect(text(b)).toMatch(/Budget/);
    expect(within(b).getByText("Expected (from guest count)")).toBeTruthy();
    expect(within(b).getByText("Actual (from inventory)")).toBeTruthy();
    fireEvent.click(within(b).getByText("$ per guest"));
    expect(text(b)).toMatch(/\$ per guest/);
  });

  it("shows a price-increase warning on the sample data and posts the sample invoice", () => {
    render(<App />);
    expect(text(document.getElementById("price-alerts")!)).toMatch(/Picanha/);
    expect(text(document.body)).toMatch(/Price alert/);
    fireEvent.click(screen.getByText("Load sample invoice"));
    const inv = document.getElementById("invoice")!;
    expect(text(inv)).toMatch(/Price increase warning/);
    expect(text(inv)).toMatch(/Picanha/);
    expect(text(inv)).toMatch(/Beef Ancho/);
    expect(text(inv)).toMatch(/HICKORY WOOD/);
    expect(text(inv)).toMatch(/Needs a match/);
    fireEvent.click(screen.getByText(/Post invoice \(10 lines\)/));
    const saved = JSON.parse(localStorage.getItem("churrasco-meat-cost-demo:v1")!);
    expect(saved.invoices.some((i: { invoiceNumber: string }) => i.invoiceNumber === "PMC-11847")).toBe(true);
    expect(saved.config.prices.picanha).toBeCloseTo(13.55, 2);
    const dec = saved.records.find((r: { month: string }) => r.month === "2026-12");
    expect(dec.inventory.picanha.purchases).toBeCloseTo(61.2, 1);
  });
});
