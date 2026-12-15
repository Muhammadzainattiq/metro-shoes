"use client";

import { useEffect } from "react";

export default function ShopError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    fetch("/api/diagnostics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ records: [{ message: error.message, stack: error.stack, path: location.pathname, at: new Date().toISOString() }] }) }).catch(() => {
      const q = JSON.parse(localStorage.getItem("ms_diag_queue") ?? "[]");
      localStorage.setItem("ms_diag_queue", JSON.stringify([...q, { message: error.message, path: location.pathname, at: new Date().toISOString() }].slice(-50)));
    });
  }, [error]);
  return (
    <section className="container-lux py-32 text-center">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="title mt-4">We could not load this page</h1>
      <p className="note mx-auto mt-4 max-w-md">The problem has been logged{error.digest ? ` (reference ${error.digest})` : ""}. Your bag is safe — please try again.</p>
      <button onClick={reset} className="btn mt-10">Try again</button>
    </section>
  );
}
