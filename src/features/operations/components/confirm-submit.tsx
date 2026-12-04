"use client";

import type { FormEvent, ReactNode } from "react";

export function ConfirmSubmit({ action, question, children, fields }: { action: (form: FormData) => Promise<void>; question: string; children: ReactNode; fields: { name: string; value: string }[] }) {
  function confirm(event: FormEvent<HTMLFormElement>) { if (!window.confirm(question)) event.preventDefault(); }
  return <form action={action} onSubmit={confirm}>{fields.map((field) => <input key={field.name} type="hidden" name={field.name} value={field.value} />)}{children}</form>;
}
