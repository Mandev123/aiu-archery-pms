import { cn } from '@/utils/cn';

export function TezpurLogo({ className }: { className?: string }): JSX.Element {
  return (
    <img
      src="/tezpur-university-logo.jpg"
      alt="Tezpur University Official Emblem"
      className={cn('h-12 w-12 rounded-full border border-slate-200 bg-white object-contain p-0.5', className)}
    />
  );
}

export function AiuLogoPlaceholder({ className }: { className?: string }): JSX.Element {
  return (
    <div
      className={cn(
        'flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 border-dashed border-[#F97316] bg-orange-50 text-center dark:bg-orange-950/40',
        className
      )}
      title="AIU Championship Logo Placeholder"
    >
      <span className="text-[9px] font-bold leading-tight text-[#0F172A] dark:text-orange-200">
        AIU
      </span>
      <span className="text-[7px] font-medium leading-tight text-[#F97316]">LOGO</span>
    </div>
  );
}
