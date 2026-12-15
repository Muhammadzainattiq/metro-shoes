/** Thin-line icons (1px stroke) in keeping with the quiet-luxury look. */
type P = { className?: string; title?: string };
const base = (className = "size-5") => ({ className, fill: "none", stroke: "currentColor", strokeWidth: 1, viewBox: "0 0 24 24", "aria-hidden": true as const });

export const IconSearch = ({ className }: P) => (
  <svg {...base(className)}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
);
export const IconBag = ({ className }: P) => (
  <svg {...base(className)}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></svg>
);
export const IconHeart = ({ className, filled }: P & { filled?: boolean }) => (
  <svg {...base(className)} fill={filled ? "currentColor" : "none"}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></svg>
);
export const IconUser = ({ className }: P) => (
  <svg {...base(className)}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></svg>
);
export const IconMenu = ({ className }: P) => (
  <svg {...base(className)}><path d="M3.5 7h17M3.5 12h17M3.5 17h17" /></svg>
);
export const IconClose = ({ className }: P) => (
  <svg {...base(className)}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const IconArrow = ({ className }: P) => (
  <svg {...base(className)}><path d="M4 12h15m-5-5 5 5-5 5" /></svg>
);
export const IconChevron = ({ className }: P) => (
  <svg {...base(className)}><path d="m9 6 6 6-6 6" /></svg>
);
export const IconTruck = ({ className }: P) => (
  <svg {...base(className)}><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.5" /><circle cx="17" cy="17.5" r="1.5" /></svg>
);
export const IconReturn = ({ className }: P) => (
  <svg {...base(className)}><path d="M9 7 5 11l4 4" /><path d="M5 11h9a5 5 0 0 1 0 10h-3" /></svg>
);
export const IconShield = ({ className }: P) => (
  <svg {...base(className)}><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" /></svg>
);
export const IconGift = ({ className }: P) => (
  <svg {...base(className)}><path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13" /><path d="M12 7c-2-3-5-3-5-1s5 1 5 1Zm0 0c2-3 5-3 5-1s-5 1-5 1Z" /></svg>
);
