"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="adm-btn">Print</button>;
}
