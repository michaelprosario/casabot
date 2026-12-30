export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

const THRESHOLD_PX = 80;

/** True when the reader is close enough to the end that new messages should keep scrolling into view. */
export function isNearBottom({ scrollTop, scrollHeight, clientHeight }: ScrollMetrics): boolean {
  return scrollHeight - scrollTop - clientHeight <= THRESHOLD_PX;
}
