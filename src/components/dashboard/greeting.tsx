'use client';

import { useEffect, useState } from 'react';

/** Uses the browser's clock so the greeting matches the store's local time. */
export function Greeting() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const h = now?.getHours() ?? 12;
  const hello = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div>
      <p className="h-5 text-sm font-medium text-muted-foreground">
        {now?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
      </p>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{now ? hello : 'Welcome back'}</h1>
    </div>
  );
}
