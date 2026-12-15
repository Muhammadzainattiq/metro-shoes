/** Labelled form field with inline error (server-component safe). */
export function Field({
  label, name, type = "text", error, defaultValue, required, autoComplete, placeholder, hint, children, className = "",
}: {
  label: string; name: string; type?: string; error?: string; defaultValue?: string; required?: boolean; autoComplete?: string; placeholder?: string; hint?: string; children?: React.ReactNode; className?: string;
}) {
  const id = `f-${name}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}{required && <span className="text-gold"> *</span>}</label>
      {children ?? (
        <input id={id} name={name} type={type} defaultValue={defaultValue} required={required} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} className={`field ${error ? "!border-rose" : ""}`} />
      )}
      {hint && !error && <p className="mt-1.5 text-xs text-cocoa">{hint}</p>}
      {error && <p id={`${id}-e`} className="err mt-1.5">{error}</p>}
    </div>
  );
}

export function AuthShell({ eyebrow, title, image, children }: { eyebrow: string; title: string; image: string; children: React.ReactNode }) {
  return (
    <section className="grid min-h-[78vh] lg:grid-cols-2">
      <div className="relative hidden bg-porcelain lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" className="absolute inset-0 size-full animate-fade-in object-cover" />
      </div>
      <div className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md animate-fade-up">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="title mt-3">{title}</h1>
          <div className="mt-10">{children}</div>
        </div>
      </div>
    </section>
  );
}
