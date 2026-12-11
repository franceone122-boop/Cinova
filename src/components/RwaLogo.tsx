import { Link } from 'react-router-dom';

export function RwaLogo({ className = '', to = '/' }: { className?: string; to?: string }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-1.5 select-none whitespace-nowrap shrink-0 ${className}`}
    >
      <span className="inline-flex items-center justify-center rounded-[5px] bg-[#FF5C00] px-1.5 py-0.5 font-display text-[11px] font-extrabold tracking-tight text-black leading-none">
        RWA
      </span>
      <span className="font-display text-lg font-bold tracking-tight text-white leading-none">
        cinema
      </span>
    </Link>
  );
}
