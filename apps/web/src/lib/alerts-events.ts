'use client';

export const LATE_ALERTS_CHANGED_EVENT = 'fsd:late-alerts-changed';

export function notifyLateAlertsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LATE_ALERTS_CHANGED_EVENT));
  }
}
