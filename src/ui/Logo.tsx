export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeOpacity=".25" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="currentColor" strokeOpacity=".35" />
      <circle cx="16" cy="16" r="4.5" fill="none" stroke="currentColor" strokeOpacity=".5" />
      <path d="M16 16 L16 1.5 A14.5 14.5 0 0 1 29.6 11 Z" fill="var(--accent)" opacity=".85" />
      <circle cx="22.5" cy="9" r="2" fill="var(--red)" />
      <circle cx="9" cy="21" r="1.5" fill="var(--amber)" />
    </svg>
  );
}
