// Resource Timing measures the actual transfers during this visit, including
// lazy chunks. Cached files contribute zero. No global Port Ashford manifest.
export function downloaded(entries: readonly Pick<PerformanceResourceTiming, "startTime" | "name" | "transferSize">[], since: number, base: string) {
  let bytes = 0;
  for (const r of entries) {
    if (r.startTime >= since && r.name.startsWith(base) && r.transferSize > 0) bytes += r.transferSize;
  }
  return bytes;
}
