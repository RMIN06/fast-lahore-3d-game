import { useEffect } from 'react';

/** A class on the page while a sign hangs there: the clock and compass make room (start-card.css). */
export function usePageClass(name: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const page = document.documentElement;
    page.classList.add(name);
    return () => page.classList.remove(name);
  }, [name, on]);
}
