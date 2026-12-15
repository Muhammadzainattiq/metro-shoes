"use client";

import Form from "next/form";

/** GET form (client-side navigation) that resubmits whenever an option changes. */
export function AutoForm({ action, children, className }: { action: string; children: React.ReactNode; className?: string }) {
  return (
    <Form
      action={action}
      replace
      scroll={false}
      className={className}
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement;
        if (t.type === "radio" || t.tagName === "SELECT" || t.type === "checkbox") e.currentTarget.requestSubmit();
      }}
    >
      {children}
    </Form>
  );
}
