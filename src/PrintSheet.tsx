import { MEATS } from "./lib/meats";
import { monthLabel, type MonthRecord } from "./lib/calc";

/** The printable count sheet. Hidden on screen, shown by the browser's print dialog. */
export default function PrintSheet({ month, previous }: { month: string; previous: MonthRecord | null }) {
  return (
    <div id="print-sheet" className="hidden bg-white p-6 text-black print:block">
      <h1 className="text-2xl font-bold">Meat inventory count sheet: {monthLabel(month, true)}</h1>
      <p className="mt-1 text-sm">Rodizio guests this month: ________________ &nbsp;&nbsp; Counted by: ________________ &nbsp;&nbsp; Date: ____________</p>
      <p className="mt-1 text-xs">Actual usage = beginning + purchases - ending. Weigh in pounds as purchased (raw, before trim). Beginning is last month&apos;s ending count when known.</p>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr>
            {["Meat", "Order guide name", "IMPS", "Beginning lb", "Purchases lb", "Purchases $", "Ending lb"].map((h) => (
              <th key={h} className="border border-black px-2 py-1 text-left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MEATS.map((m) => (
            <tr key={m.id}>
              <td className="border border-black px-2 py-3 font-semibold">{m.menuName}</td>
              <td className="border border-black px-2 py-3 text-xs">{m.orderGuideName}</td>
              <td className="border border-black px-2 py-3 text-xs">{m.imps}</td>
              <td className="border border-black px-2 py-3 text-right">{previous?.inventory ? previous.inventory[m.id].end : ""}</td>
              <td className="border border-black px-2 py-3" />
              <td className="border border-black px-2 py-3" />
              <td className="border border-black px-2 py-3" />
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs">Enter the counts in the Churrasco Meat Cost guide or the downloaded CSV count sheet.</p>
    </div>
  );
}
