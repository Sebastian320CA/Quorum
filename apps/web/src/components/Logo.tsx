import { Link } from 'react-router-dom';

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#64d2ff" />
          <stop offset="1" stopColor="#0a84ff" />
        </linearGradient>
      </defs>
      <ellipse
        cx="32"
        cy="32"
        rx="24"
        ry="10"
        transform="rotate(-28 32 32)"
        fill="none"
        stroke="url(#logo-g)"
        strokeWidth="3.5"
      />
      <circle cx="32" cy="32" r="10" fill="url(#logo-g)" />
      <circle cx="52" cy="20" r="4" fill="#fff" />
    </svg>
  );
}

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="logo" aria-label="Quorum, inicio">
      <LogoMark />
      <span>Quorum</span>
    </Link>
  );
}
