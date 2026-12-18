'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isNight = theme === 'night';
  const label = isNight ? 'Switch to Day Mode' : 'Switch to Night Mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className={`group relative inline-flex items-center justify-center w-10 h-10 rounded-full border transition-all duration-300 backdrop-blur-md active:scale-95 ${
        isNight
          ? 'bg-[#171717]/80 border-[#D4AF37]/45 text-[#E8D39B] hover:border-[#D4AF37] hover:shadow-[0_0_16px_rgba(212,175,55,0.35)]'
          : 'bg-white/90 border-[#B58A2A]/45 text-[#B58A2A] hover:border-[#B58A2A] hover:bg-[#F7F0DE] hover:shadow-[0_0_14px_rgba(181,138,42,0.28)]'
      } ${className}`}
    >
      <span className="transition-transform duration-300 ease-out group-hover:rotate-12">
        {isNight ? (
          <Moon className="w-4 h-4 transition-transform duration-300 rotate-0" />
        ) : (
          <Sun className="w-4 h-4 transition-transform duration-300 rotate-180" />
        )}
      </span>
    </button>
  );
}
