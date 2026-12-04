"use client";

import { useActionState, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { OperationFormState } from "@/features/operations/schemas";

const initial: OperationFormState = {};
const inputClass = "w-full rounded-lg border border-white/10 bg-[#08111e] px-3 py-2.5 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-300/40";

export function OperationForm({ action, title, children, idempotencyKey, confirmation }: { action: (state: OperationFormState, form: FormData) => Promise<OperationFormState>; title: string; children: ReactNode; idempotencyKey?: string; confirmation?: string }) {
  const [state, formAction] = useActionState(action, initial);
  function confirmSubmit(event: FormEvent<HTMLFormElement>) { if (confirmation && !window.confirm(confirmation)) event.preventDefault(); }
  return <form action={formAction} onSubmit={confirmSubmit} className="space-y-3 rounded-xl border border-white/[.08] bg-[#0d1827] p-4">
    <h2 className="text-sm font-semibold text-white">{title}</h2>{idempotencyKey && <input type="hidden" name="idempotencyKey" value={idempotencyKey} />}{children}
    {state.error && <p role="alert" className="rounded-lg border border-rose-300/15 bg-rose-300/[.05] px-3 py-2 text-xs text-rose-200">{state.error}</p>}{state.message && <p role="status" className="rounded-lg border border-emerald-300/15 bg-emerald-300/[.05] px-3 py-2 text-xs text-emerald-200">{state.message}</p>}
  </form>;
}

export function Field({ label, name, type = "text", required, defaultValue, options, placeholder }: { label: string; name: string; type?: string; required?: boolean; defaultValue?: string; options?: { value: string; label: string }[]; placeholder?: string }) {
  return <label className="block space-y-1.5 text-xs text-slate-400"><span>{label}</span>{options ? <select className={inputClass} name={name} defaultValue={defaultValue} required={required}><option value="">Select {label.toLowerCase()}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input className={inputClass} name={name} type={type} required={required} defaultValue={defaultValue} placeholder={placeholder} />}</label>;
}

export function LineItemsInput({ products, mode }: { products: { id: string; label: string }[]; mode: "sale" | "purchase" }) {
  const [lines, setLines] = useState([{ productId: "", quantity: "1", unitCost: "" }]);
  return <div className="space-y-2"><p className="text-xs text-slate-400">Items</p><input type="hidden" name="items" value={JSON.stringify(lines.map((line) => mode === "sale" ? { productId: line.productId, quantity: line.quantity } : line))} />{lines.map((line, index) => <div key={index} className="grid grid-cols-[1fr_95px_110px] gap-2"><select aria-label="Product" className={inputClass} value={line.productId} onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, productId: event.target.value } : item))}><option value="">Product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.label}</option>)}</select><input aria-label="Quantity" className={inputClass} value={line.quantity} onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, quantity: event.target.value } : item))} placeholder="Qty" />{mode === "purchase" ? <input aria-label="Unit cost" className={inputClass} value={line.unitCost} onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, unitCost: event.target.value } : item))} placeholder="Unit cost" /> : <span className="flex items-center px-2 text-[10px] text-slate-500">Price from product</span>}</div>)}<button type="button" onClick={() => setLines((current) => [...current, { productId: "", quantity: "1", unitCost: "" }])} className="text-xs text-blue-200 hover:text-cyan-200">+ Add line</button></div>;
}
