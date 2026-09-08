/**
 * Shared datetime formatting for the whole app.
 * Replaces the previous mix of Asia/Kolkata+en-IN, en-US and locale-default
 * formatters scattered across components (incl. one manual +5.5h hack).
 */

const LOCALE = 'en-IN';
const TZ = 'Asia/Kolkata';

export const formatDateTime = (value: string | number | Date): string =>
  new Date(value).toLocaleString(LOCALE, {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export const formatDateOnly = (value: string | number | Date): string =>
  new Date(value).toLocaleDateString(LOCALE, {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

export const formatTimeOnly = (value: string | number | Date): string =>
  new Date(value).toLocaleTimeString(LOCALE, {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/** Relative "time ago" for activity feeds and lists */
export const getTimeAgo = (value: string | number | Date): string => {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return 'unknown';
  const seconds = Math.floor((Date.now() - then) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
};
