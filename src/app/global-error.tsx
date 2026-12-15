"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en-GB">
      <body style={{ fontFamily: "'Times New Roman', serif", background: "#faf7f2", color: "#2b1e17", display: "grid", placeItems: "center", minHeight: "100vh", textAlign: "center" }}>
        <div>
          <p style={{ letterSpacing: "0.3em", textTransform: "uppercase", fontSize: 12, color: "#8c6d3f" }}>Metro Shoes</p>
          <h1 style={{ fontWeight: 400 }}>We are experiencing a temporary problem</h1>
          <button onClick={reset} style={{ marginTop: 24, padding: "12px 28px", background: "#2b1e17", color: "#faf7f2", border: 0, letterSpacing: "0.2em", textTransform: "uppercase", fontSize: 12 }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
