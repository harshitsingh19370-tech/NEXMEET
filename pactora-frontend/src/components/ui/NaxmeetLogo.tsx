'use client';

import Link from 'next/link';

interface NaxmeetLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onClick?: () => void;
}

export function NaxmeetLogo({ href = '/', size = 'md', className = '', onClick }: NaxmeetLogoProps) {
  const iconSize = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';

  const content = (
    <img
      src="/naxmeet-icon.png"
      alt="NAXMEET"
      className={`${iconSize} object-contain select-none transition-transform duration-200 hover:scale-105 ${className}`}
    />
  );

  if (!href) return content;

  return (
    <Link href={href} onClick={onClick} className="inline-flex items-center shrink-0">
      {content}
    </Link>
  );
}
