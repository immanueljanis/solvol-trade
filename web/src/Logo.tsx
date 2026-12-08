/** The SolVol mark: a seismograph trace on a violet tile. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      <path d="M5 17h5l3-8 4 14 4-11 2 5h4" fill="none" stroke="var(--brand-ink)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
