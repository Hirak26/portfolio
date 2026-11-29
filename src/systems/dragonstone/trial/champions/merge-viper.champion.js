/** Merge overlapping intervals. */
export default function mergeIntervals(intervals) {
  return intervals
    .sort((a, b) => a[0] - b[0])
    .reduce((merged, [start, end]) => {
      const last = merged.at(-1);
      if (last && start < last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
      return merged;
    }, []);
}
