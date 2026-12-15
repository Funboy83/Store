import { Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LogoProps {
    isCollapsed: boolean;
}

export function Logo({ isCollapsed }: LogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", isCollapsed ? 'justify-center' : '')}>
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-violet-600 text-white shadow-lg shadow-indigo-500/30">
        <Smartphone className="h-5 w-5" />
      </div>
      {!isCollapsed && (
        <span className="text-lg font-bold tracking-tight text-white">
          Cell<span className="text-indigo-300">Smart</span>
        </span>
      )}
    </div>
  );
}
