interface LogoMarkProps {
  size?: number;
}

export function LogoMark({ size = 32 }: LogoMarkProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Pocketpilot" fill="none">
      <rect width="32" height="32" rx="8" fill="var(--color-primary)" />
      <path d="M7.5 15v6a3.5 3.5 0 0 0 3.5 3.5h10a3.5 3.5 0 0 0 3.5-3.5v-6" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 18.5L23 8.5M15.5 8.5H23V16" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand">
      <LogoMark size={28} />
      <span className="brand__word">Pocketpilot</span>
    </span>
  );
}
