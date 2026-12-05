import { useState } from "react";
import { Camera, CheckCircle2, KeyRound, Loader2, PackageCheck, Search, ShieldCheck, WalletCards, XCircle } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { QrScanner } from "./QrScanner";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PickupPanel({ onChanged }: { onChanged: () => void }) {
  const [token, setToken] = useState("");
  const [scanning, setScanning] = useState(false);
  const [delivered, setDelivered] = useState<string | null>(null);
  const lookup = trpc.operations.lookupPickup.useMutation({ onError: error => toast.error(error.message) });
  const confirmPayment = trpc.operations.confirmPickupPayment.useMutation({
    onSuccess: data => { toast.success(data.message); onChanged(); lookup.mutate({ token }); },
    onError: error => toast.error(error.message),
  });
  const validate = trpc.operations.validatePickup.useMutation({
    onSuccess: data => {
      if (!data.ok) { toast.error(data.reason); lookup.mutate({ token }); return; }
      setDelivered(data.orderNumber); setToken(""); lookup.reset(); onChanged();
    },
    onError: error => toast.error(error.message),
  });

  const busy = lookup.isPending || confirmPayment.isPending || validate.isPending;
  const search = (value: string) => { setToken(value); setDelivered(null); lookup.mutate({ token: value }); };
  const clear = () => { setToken(""); setDelivered(null); lookup.reset(); };
  const order = lookup.data;

  return (
    <aside className="order-first h-fit rounded-3xl bg-[#082c52] p-6 text-white shadow-xl shadow-[#082c52]/15 xl:order-none xl:sticky xl:top-24">
      <div className="flex items-center gap-2 text-[#ffc18f]"><ShieldCheck className="h-5 w-5" /><p className="text-xs font-bold uppercase tracking-[0.18em]">retirada</p></div>
      <h3 className="mt-4 text-2xl font-black">Ler QR Code</h3>
      <p className="mt-2 text-sm leading-6 text-white/60">Aponte a câmera para o QR Code do cliente ou digite o token.</p>

      {scanning
        ? <QrScanner onClose={() => setScanning(false)} onDetected={text => { setScanning(false); search(text.trim().slice(0, 160)); }} />
        : <button type="button" disabled={busy} onClick={() => { clear(); setScanning(true); }} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] px-4 py-3.5 text-sm font-black text-white disabled:opacity-50"><Camera className="h-4 w-4" /> Abrir câmera</button>}

      <form onSubmit={event => { event.preventDefault(); if (token.trim().length >= 8 && !busy) search(token.trim()); }} className="mt-4 flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 pl-3 pr-1.5">
        <KeyRound className="h-4 w-4 shrink-0 text-[#f8a15c]" />
        <input aria-label="Token" value={token} disabled={busy} onChange={event => { setToken(event.target.value.toUpperCase()); setDelivered(null); lookup.reset(); }} placeholder="CTRL-XXXX-XXXX" className="min-w-0 flex-1 bg-transparent py-3.5 font-mono text-sm tracking-widest text-white outline-none placeholder:text-white/35" />
        <button type="submit" aria-label="Buscar pedido" disabled={busy || token.trim().length < 8} className="grid h-9 w-9 place-items-center rounded-lg bg-white/15 disabled:opacity-40">{lookup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}</button>
      </form>

      {delivered && <div className="mt-5 rounded-2xl bg-emerald-500 p-5 text-center"><CheckCircle2 className="mx-auto h-10 w-10" /><p className="mt-3 text-lg font-black">Entrega concluída</p><p className="mt-1 text-sm">Pedido {delivered}</p></div>}

      {order && !order.found && <div className="mt-5 rounded-2xl border border-red-400/40 bg-red-400/10 p-4"><XCircle className="h-6 w-6 text-red-300" /><p className="mt-2 font-black">Não encontrado</p><p className="mt-1 text-sm text-white/70">{order.reason}</p></div>}

      {order?.found && (
        <div className="mt-5 rounded-2xl bg-white p-4 text-[#082c52]">
          <p className="font-mono text-xs font-bold text-[#0f5e98]">{order.orderNumber}</p>
          <p className="mt-1 font-black">{order.customerName}</p>
          <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
            {order.items.map((item, index) => <li key={index}>{item.quantity}× {item.product_name}</li>)}
          </ul>
          <p className="mt-3 flex justify-between border-t border-slate-100 pt-3 text-lg font-black"><span>Total</span><span>{money(order.totalCents)}</span></p>

          {order.blockReason ? (
            <div className="mt-4 rounded-xl bg-red-50 p-4 text-red-800"><XCircle className="h-6 w-6" /><p className="mt-2 text-sm font-black">{order.blockReason}</p></div>
          ) : order.paid ? (
            <>
              <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-center text-emerald-800"><CheckCircle2 className="mx-auto h-8 w-8" /><p className="mt-2 text-lg font-black">PAGO</p><p className="text-sm">Pode entregar o pedido.</p></div>
              <button disabled={busy} onClick={() => validate.mutate({ token })} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-black text-white disabled:opacity-50">{validate.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Confirmar entrega</button>
            </>
          ) : (
            <>
              <div className="mt-4 rounded-xl bg-amber-50 p-4 text-center text-amber-900"><WalletCards className="mx-auto h-8 w-8" /><p className="mt-2 text-lg font-black">NÃO PAGO</p><p className="text-sm">Cobre {money(order.totalCents)} do cliente.</p></div>
              <button disabled={busy} onClick={() => confirmPayment.mutate({ orderId: order.orderId })} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] px-4 py-3.5 text-sm font-black text-white disabled:opacity-50">{confirmPayment.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WalletCards className="h-4 w-4" />} Confirmar pagamento recebido</button>
            </>
          )}
          <button type="button" disabled={busy} onClick={clear} className="mt-3 w-full text-xs font-bold text-slate-500">Limpar</button>
        </div>
      )}
    </aside>
  );
}
