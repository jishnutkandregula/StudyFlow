/** Original split SF monogram. The two paths remain legible at favicon size. */
export function BrandMark({ className = "" }: { className?: string }) {
  return <svg className={`sf-mark ${className}`} viewBox="0 0 80 64" fill="none" aria-hidden="true">
    <path className="sf-mark-s" fill="currentColor" d="M36 8H18C10 8 6 13 6 21v5c0 8 4 12 12 12h8v8H6v10h20c8 0 12-4 12-12v-5c0-8-4-12-12-12H16v-9h20V8Z" />
    <path className="sf-mark-f" fill="currentColor" d="M44 8h30v10H54v12h17v10H54v16H44V8Z" />
  </svg>;
}
