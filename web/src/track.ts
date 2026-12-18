// Named events for Google Analytics. Parameters are fixed values only, never anything the visitor typed or chose.
// A blocked or missing tag leaves window.gtag undefined, and the call does nothing.
declare global {
  interface Window {
    gtag?: (command: 'event', name: string, params?: Record<string, string | number>) => void;
  }
}

export function track(name: string, params?: Record<string, string | number>): void {
  try {
    window.gtag?.('event', name, params);
  } catch {}
}
