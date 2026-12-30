import { Mark } from "@/components/brand";
import { dateTime } from "@/lib/format";
import { money } from "@/lib/money";
import { PAY_LABEL, TYPE_LABEL } from "@/lib/workflow";
import type { ReceiptView } from "@/server/receipts";

const Rule = ({ solid }: { solid?: boolean }) => <hr className={`my-[2mm] border-0 border-t border-black ${solid ? "border-solid" : "border-dashed"}`} />;
const Pair = ({ k, v, big }: { k: React.ReactNode; v: React.ReactNode; big?: boolean }) =>
  <div className={`flex justify-between gap-2 ${big ? "text-[1.35em] leading-tight font-extrabold" : ""}`}><span>{k}</span><span className="text-right break-words">{v}</span></div>;

/** One receipt. Thermal printers have no grey, so everything is pure black at readable sizes. */
export function ReceiptPaper({ r, size }: { r: ReceiptView; size: "58" | "80" | "a4" }) {
  const a4 = size === "a4", m = (n: number) => money(n, r.restaurant.currency);
  const base = (a4 ? 13 : size === "80" ? 12.5 : 11) * r.layout.fontScale;
  const { bill, internal } = r;
  return (
    <article data-receipt={r.kind} className="num bg-white leading-[1.35] text-black shadow print:shadow-none print:[break-after:page] print:last:[break-after:auto]"
      style={{ width: a4 ? "182mm" : `${size}mm`, padding: a4 ? "10mm" : "3mm var(--rm)", fontSize: base }}>
      <header className={a4 ? "flex items-start justify-between" : "text-center"}>
        <div className={a4 ? "flex items-center gap-3" : ""}>
          {r.kind !== "kitchen" && <Mark logoId={r.restaurant.logoId} className={a4 ? "size-16" : "mx-auto mb-[1mm] size-12 print:bg-black"} />}
          <div>
            <p className="wide text-[1.4em] leading-tight font-black uppercase">{r.restaurant.name}</p>
            {r.kind !== "kitchen" && <>{r.restaurant.address && <p>{r.restaurant.address}</p>}{r.restaurant.phone && <p>Phone: {r.restaurant.phone}</p>}{bill?.taxRegistration && <p>Tax no: {bill.taxRegistration}</p>}</>}
          </div>
        </div>
        <p className={`font-extrabold ${a4 ? "text-right text-[1.5em]" : "mt-[1.5mm] border-y border-black py-[0.8mm]"}`}>
          {r.kind === "customer" ? (bill!.balance > 0 ? "Bill" : a4 ? "Invoice" : "Customer receipt") : r.kind === "admin" ? "Admin receipt: internal" : r.added ? "Kitchen ticket: added items" : "Kitchen ticket"}{r.reprint && " (reprint)"}
        </p>
      </header>
      {bill?.header && r.kind === "customer" && <p className="mt-[1.5mm] text-center">{bill.header}</p>}
      <div className="mt-[2mm]">
        {r.kind === "kitchen" ? <p className="text-center text-[2em] leading-tight font-black">{r.orderNumber}</p> : <><Pair k="Order" v={<b>{r.orderNumber}</b>} /><Pair k="Receipt" v={bill!.receiptNumber} /></>}
        {internal && <Pair k="Order ID" v={<span className="text-[0.85em] break-all">{internal.orderId}</span>} />}
        <Pair k="Type" v={<b>{TYPE_LABEL[r.type]}</b>} />
        {r.table && <Pair k="Table" v={<b>{r.table}</b>} />}
        <Pair k="Date" v={dateTime(r.placedAt)} />
        {r.kind !== "kitchen" && <Pair k="Status" v={r.kind === "customer" && bill!.balance > 0 ? (bill!.paid > 0 ? "Part paid" : "Not paid") : r.status} />}
        {internal?.cashier && <Pair k="Cashier" v={internal.cashier} />}
        {r.customerName && <Pair k="Customer" v={r.customerName} />}
        {bill?.customerPhone && <Pair k="Phone" v={bill.customerPhone} />}
        {bill?.address && <Pair k="Address" v={bill.address} />}
        {!bill && r.isPriority && <p className="mt-[1mm] border-2 border-black text-center font-black">PRIORITY</p>}
      </div>
      <Rule solid />
      <table className="w-full border-collapse">
        {bill && <thead><tr className="text-left"><th className="pb-[1mm] font-bold">Item</th><th className="pb-[1mm] text-right font-bold">Amount</th></tr></thead>}
        <tbody>
          {r.items.map((i, n) => (
            <tr key={i.id} className={`align-top ${r.kind === "kitchen" ? "text-[1.3em]" : ""}`}>
              <td className="pb-[1.2mm]">
                <b>{r.kind === "kitchen" && `${i.quantity} × `}{i.name}{i.variant && `, ${i.variant}`}</b>
                {i.addons.length > 0 && <span className="block">+ {i.addons.join(", ")}</span>}
                {bill && <span className="block">{i.quantity} × {m(bill.lines[n].unitPrice)}</span>}
                {i.note && <span className="block font-semibold">Note: {i.note}</span>}
              </td>
              {bill && <td className="pb-[1.2mm] text-right whitespace-nowrap">{m(bill.lines[n].lineTotal)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {r.notes && <><Rule /><p><b>Instructions:</b> {r.notes}</p></>}
      {bill && (
        <div className={a4 ? "ml-auto w-[80mm]" : ""}>
          <Rule />
          <Pair k="Number of items" v={r.items.reduce((n, i) => n + i.quantity, 0)} />
          <Pair k="Subtotal" v={m(bill.subtotal)} />
          {bill.discount > 0 && <Pair k="Discount" v={m(-bill.discount)} />}
          {bill.charges.map((c, i) => <Pair key={i} k={c.label} v={m(c.amount)} />)}
          {bill.deliveryFee > 0 && <Pair k="Delivery" v={m(bill.deliveryFee)} />}
          {bill.tax > 0 && <Pair k={`${bill.taxName}${bill.taxInclusive ? " (included)" : ""}`} v={m(bill.tax)} />}
          <Rule solid />
          <Pair big k="Total" v={m(bill.total)} />
          <Rule />
          {bill.payments.map((p, i) => <div key={i}><Pair k={`Paid by ${p.method}`} v={m(p.amount)} />{p.change > 0 && <><Pair k="Cash received" v={m(p.tendered ?? 0)} /><Pair k="Change" v={m(p.change)} /></>}</div>)}
          {bill.payments.length !== 1 && <Pair k="Total paid" v={m(bill.paid)} />}
          {bill.refunded > 0 && <Pair k="Refunded" v={m(-bill.refunded)} />}
          {bill.balance > 0 && <Pair k={<b>Balance due</b>} v={<b>{m(bill.balance)}</b>} />}
        </div>
      )}
      {internal && (
        <>
          <Rule solid />
          <p className="font-bold">Internal</p>
          <Pair k="Payment status" v={PAY_LABEL[internal.paymentStatus]} />
          <Pair k="Amount received" v={m(internal.received)} />
          {internal.references.map((x) => <Pair key={x} k="Reference" v={x} />)}
          {internal.discountReason && <Pair k="Discount reason" v={internal.discountReason} />}
          {internal.refunds.map((x, i) => <Pair key={i} k={`Refund, ${x.method}`} v={`${m(x.amount)}: ${x.reason}`} />)}
          {internal.cancelReason && <Pair k="Cancelled" v={internal.cancelReason} />}
          {internal.internalNotes && <p><b>Staff notes:</b> {internal.internalNotes}</p>}
          {internal.profit && (internal.profit.complete ? <><Pair k="Food cost" v={m(internal.profit.cost)} /><Pair k="Profit before expenses" v={m(internal.profit.profit)} /></> : <p>Food cost incomplete: an item has no recipe or cost.</p>)}
        </>
      )}
      {bill?.footer && <p className="mt-[3mm] text-center font-semibold whitespace-pre-line">{bill.footer}</p>}
    </article>
  );
}
