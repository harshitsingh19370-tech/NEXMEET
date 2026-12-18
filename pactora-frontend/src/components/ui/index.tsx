'use client';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export function cn(...inputs: Parameters<typeof clsx>) {
  return twMerge(clsx(inputs));
}

// ---- Button ----
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-navy-900 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95',
  {
    variants: {
      variant: {
        primary: 'bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 text-black font-semibold hover:shadow-glow',
        secondary: 'bg-surface-light hover:bg-navy-600 text-slate-200 border border-white/10 hover:border-primary-500/50',
        ghost: 'hover:bg-white/5 text-slate-300 hover:text-white',
        danger: 'bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30',
        outline: 'border border-primary-500/50 text-primary-400 hover:bg-primary-500/10',
      },
      size: {
        sm: 'text-sm px-3 py-1.5 rounded-lg',
        md: 'text-sm px-5 py-2.5 rounded-xl',
        lg: 'text-base px-7 py-3 rounded-xl',
        icon: 'p-2 rounded-xl',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  }
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  )
);
Button.displayName = 'Button';

// ---- Card ----
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('bg-surface border border-white/5 rounded-2xl', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ className, children }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-6 pb-4', className)}>{children}</div>;
}

export function CardContent({ className, children }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-6 pt-0', className)}>{children}</div>;
}

// ---- Badge ----
const badgeVariants = cva('inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full', {
  variants: {
    variant: {
      default: 'bg-primary-500/20 text-primary-300 border border-primary-500/30',
      success: 'bg-success/20 text-green-300 border border-success/30',
      warning: 'bg-warning/20 text-yellow-300 border border-warning/30',
      danger: 'bg-danger/20 text-red-300 border border-danger/30',
      muted: 'bg-white/10 text-slate-400 border border-white/10',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, children, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props}>{children}</span>;
}

// ---- Input ----
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full bg-surface-light border border-white/10 rounded-xl px-4 py-3 text-slate-200',
        'placeholder:text-slate-500 focus:outline-none focus:border-primary-500 focus:ring-1',
        'focus:ring-primary-500/50 transition-all duration-200',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

// ---- Textarea ----
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'w-full bg-surface-light border border-white/10 rounded-xl px-4 py-3 text-slate-200',
        'placeholder:text-slate-500 focus:outline-none focus:border-primary-500 focus:ring-1',
        'focus:ring-primary-500/50 transition-all duration-200 resize-none',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

// ---- Select ----
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full bg-surface-light border border-white/10 rounded-xl px-4 py-3 text-slate-200',
        'focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500/50',
        'transition-all duration-200 cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

// ---- Label ----
export function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn('block text-sm font-medium text-slate-300 mb-1.5', className)} {...props}>
      {children}
    </label>
  );
}

// ---- Spinner ----
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('animate-spin', className)} />;
}

// ---- Avatar ----
const AVATAR_COLORS = [
  'bg-amber-500', 'bg-violet-500', 'bg-pink-500', 'bg-cyan-500',
  'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-sky-500',
];

export function Avatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const colorIndex = name.charCodeAt(0) % AVATAR_COLORS.length;
  const bgColor = AVATAR_COLORS[colorIndex];
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  const sizeClass = size === 'sm' ? 'w-7 h-7 text-xs' : size === 'lg' ? 'w-10 h-10 text-base' : 'w-8 h-8 text-sm';

  return (
    <div className={cn('rounded-full flex items-center justify-center font-semibold text-white flex-shrink-0', bgColor, sizeClass, className)}>
      {initials}
    </div>
  );
}

// ---- ConnectionStatusDot ----
export function ConnectionStatusDot({ status }: { status: string }) {
  const configs: Record<string, { color: string; pulse: boolean; label: string }> = {
    connected: { color: 'bg-success', pulse: true, label: 'Connected' },
    connecting: { color: 'bg-warning', pulse: true, label: 'Connecting' },
    reconnecting: { color: 'bg-warning', pulse: true, label: 'Reconnecting' },
    disconnected: { color: 'bg-danger', pulse: false, label: 'Disconnected' },
    gap: { color: 'bg-warning', pulse: true, label: 'Capture Gap' },
    ended: { color: 'bg-slate-500', pulse: false, label: 'Ended' },
  };
  const cfg = configs[status] || configs.disconnected;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn('w-2 h-2 rounded-full', cfg.color, cfg.pulse && 'live-pulse')} />
      <span className="text-xs text-slate-400">{cfg.label}</span>
    </span>
  );
}

// ---- Empty State ----
export function EmptyState({ icon, title, description, action }: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-16 h-16 bg-surface-light rounded-2xl flex items-center justify-center mb-4 text-slate-500">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-slate-200 mb-2">{title}</h3>
      {description && <p className="text-slate-500 text-sm mb-4 max-w-xs">{description}</p>}
      {action}
    </div>
  );
}

// ---- Loading Skeleton ----
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse bg-surface-light rounded-xl', className)} />;
}

// ---- Divider ----
export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px bg-white/5', className)} />;
}

// ---- Toast (simple) ----
interface ToastOptions {
  type?: 'success' | 'error' | 'info';
  message: string;
  duration?: number;
}

export function showToast({ message, type = 'info', duration = 3000 }: ToastOptions) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('pactora-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  const colors: Record<string, string> = {
    success: 'border-green-500/50 bg-green-500/10 text-green-300',
    error: 'border-red-500/50 bg-red-500/10 text-red-300',
    info: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  };
  toast.id = 'pactora-toast';
  toast.className = `fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl border ${colors[type]} text-sm font-medium animate-slide-up backdrop-blur-md`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}
