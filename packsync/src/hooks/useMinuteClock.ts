import { useEffect, useState } from 'react';

function formatClock(date: Date): string {
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function useMinuteClock(): string {
  const [clockText, setClockText] = useState<string>(() => formatClock(new Date()));

  useEffect(() => {
    const update = () => setClockText(formatClock(new Date()));
    const now = Date.now();
    const msUntilNextMinute = 60_000 - (now % 60_000);

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const timeoutId = setTimeout(() => {
      update();
      intervalId = setInterval(update, 60_000);
    }, msUntilNextMinute);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, []);

  return clockText;
}
