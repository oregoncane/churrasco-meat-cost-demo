import { describe, expect, it } from "vitest";
import { defaultConfig } from "./calc";
import { parseCsv } from "./csv";
import { dailySummaryCsv, guessCover, mergePosCovers, parsePosCsv, parsePosDate, POS_TEMPLATE_WIDE, posCovers, samplePosCsv, shiftDetailCsv, SUMMARY_EXPORT_HEADER } from "./pos";
import { emptyRodizio, shiftTotals, type ShiftLog } from "./rodizio";

const cfg = defaultConfig();
const matchesOf = (p: ReturnType<typeof parsePosCsv>) => Object.fromEntries(p.items.map((i) => [i.name.toLowerCase(), i.guess]));

describe("POS import", () => {
  it("reads dates and times the way Toast and Aloha write them", () => {
    expect(parsePosDate("12/05/26 6:32 PM")).toEqual({ date: "2026-12-05", hour: 18 });
    expect(parsePosDate("12/5/2026")).toEqual({ date: "2026-12-05", hour: null });
    expect(parsePosDate("2026-12-05T11:30")).toEqual({ date: "2026-12-05", hour: 11 });
    expect(parsePosDate("12/05/26 12:10 PM")!.hour).toBe(12);
    expect(parsePosDate("nope")).toBeNull();
  });

  it("matches menu items to cover categories by name", () => {
    expect(guessCover("Full Rodizio")).toBe("rodizio");
    expect(guessCover("Child Rodizio (6-12)")).toBe("child");
    expect(guessCover("Comp Kid Under 5")).toBe("comp");
    expect(guessCover("Half-Price Birthday Rodizio")).toBe("halfPrice");
    expect(guessCover("Light Picanha Plate")).toBe("lightPicanha");
    expect(guessCover("Light Lamb Plate")).toBe("lightLamb");
    expect(guessCover("Caipirinha")).toBeNull();
  });

  it("imports a Toast-style item export: voids skipped, drinks left out, covers by shift", () => {
    const p = parsePosCsv(samplePosCsv("2026-12-06"));
    expect(p.format).toBe("long");
    expect(p.errors).toEqual([]);
    const m = matchesOf(p);
    expect(m["caipirinha"]).toBeNull();
    const c = posCovers(p, m);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ date: "2026-12-06", daypart: "lunch" });
    expect(c[0].covers).toEqual({ rodizio: 49, child: 7, comp: 3, halfPrice: 4, lightPicanha: 6, lightLamb: 2 });
  });

  it("reads an Aloha-style PMIX with DOB and Day Part, uses saved aliases, and splits by daypart", () => {
    const csv = "DOB,Day Part,Item Name,Quantity,Net Sales\n12/4/2026,Lunch,CHURRASCO ADULTO,40,2798.00\n12/4/2026,Dinner,CHURRASCO ADULTO,150,10492.50\n12/4/2026,Dinner,KIDS 6-12,12,419.76\n";
    const p = parsePosCsv(csv, { "churrasco adulto": "rodizio" });
    const c = posCovers(p, matchesOf(p));
    expect(c.map((x) => [x.daypart, x.covers.rodizio, x.covers.child])).toEqual([["lunch", 40, 0], ["dinner", 150, 12]]);
  });

  it("uses the time when there is no daypart column, and warns when there is neither", () => {
    const p = parsePosCsv("Business Date,Time,Item,Qty\n2026-12-04,11:45 AM,Rodizio,3\n2026-12-04,7:15 PM,Rodizio,5\n");
    expect(posCovers(p, matchesOf(p)).map((x) => [x.daypart, x.covers.rodizio])).toEqual([["lunch", 3], ["dinner", 5]]);
    const q = parsePosCsv("Date,Item,Qty\n2026-12-04,Rodizio,3\n");
    expect(q.warnings.join(" ")).toMatch(/counted as dinner/);
  });

  it("reads the wide covers template and rejects a file with no date", () => {
    const p = parsePosCsv(POS_TEMPLATE_WIDE);
    expect(p.format).toBe("wide");
    const c = posCovers(p, {});
    expect(c.find((x) => x.daypart === "dinner")!.covers).toEqual({ rodizio: 160, child: 22, comp: 6, halfPrice: 4, lightPicanha: 9, lightLamb: 4 });
    expect(parsePosCsv("Item,Qty\nRodizio,3\n").errors[0]).toMatch(/No date column/);
  });

  it("merges covers onto existing shifts, keeping the weigh-back, and adds new shifts", () => {
    const existing: ShiftLog[] = [{ id: "2026-12-04-dinner", date: "2026-12-04", daypart: "dinner", pulled: { picanha: 20 }, returned: {}, sample: true }];
    const merged = mergePosCovers(existing, [
      { date: "2026-12-04", daypart: "dinner", covers: { rodizio: 10, child: 0, comp: 0, halfPrice: 0, lightPicanha: 0, lightLamb: 0 } },
      { date: "2026-12-05", daypart: "lunch", covers: { rodizio: 5, child: 0, comp: 0, halfPrice: 0, lightPicanha: 0, lightLamb: 0 } },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].pulled).toEqual({ picanha: 20 });
    expect(merged[0].covers!.rodizio).toBe(10);
    expect(merged[0].sample).toBeUndefined();
    expect(merged[1].pulled).toEqual({});
  });
});

describe("accounting export", () => {
  it("writes a daily summary and shift detail that tie to the weigh-back", () => {
    const r = emptyRodizio();
    r.shifts = [{ id: "2026-12-04-dinner", date: "2026-12-04", daypart: "dinner", covers: { rodizio: 20, child: 0, comp: 0, halfPrice: 0, lightPicanha: 0, lightLamb: 0 }, pulled: { picanha: 10 }, returned: { picanha: 1.34 } }];
    r.salad = [{ weekStart: "2026-11-30", purchases: { produce: 100, cheese: 0, hot: 0, bread: 0, other: 0 }, beginInv: 50, endInv: 40 }];
    const t = shiftTotals(r.shifts[0], cfg).totals;
    const sum = parseCsv(dailySummaryCsv(r, cfg));
    expect(sum[0]).toEqual(SUMMARY_EXPORT_HEADER);
    const meat = sum.find((x) => x[3] === "Food Cost - Meat")!;
    expect(Number(meat[5])).toBeCloseTo(t.consumedCost, 2);
    expect(sum.find((x) => x[3] === "Food Cost - Salad Bar")![5]).toBe("110.00");
    expect(sum.find((x) => x[3] === "Food Cost - Salad Bar")![0]).toBe("2026-12-06");
    const det = parseCsv(shiftDetailCsv(r, cfg));
    expect(det).toHaveLength(2); // header and the one cut with a weigh-back
    expect(det[1].slice(0, 6)).toEqual(["2026-12-04", "This restaurant", "dinner", "weekday", "picanha", "Picanha"]);
    expect(Number(det[1][10])).toBeCloseTo(8, 2);
  });
});
