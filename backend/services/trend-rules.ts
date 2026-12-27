export const trendMetrics = ["systolic", "diastolic", "pulse", "temperature", "oxygen"] as const;
export type TrendMetric = typeof trendMetrics[number];
export type Reading = { id: string; createdAt: Date } & Record<TrendMetric, number | null>;
export type TrendFlag = { metric: TrendMetric; latestObservationId: string; direction: "rising" | "falling"; values: number[] };

// A descriptive demonstration rule. It does not assess clinical significance.
export function detectTrends(readings: Reading[]): TrendFlag[] {
  const newestFirst = [...readings].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  return trendMetrics.flatMap(metric => {
    const latest = newestFirst.filter(reading => reading[metric] !== null).slice(0, 3);
    if (latest.length < 3) return [];
    const values = latest.map(reading => reading[metric] as number).reverse();
    const rising = values[0] < values[1] && values[1] < values[2];
    const falling = values[0] > values[1] && values[1] > values[2];
    if (!rising && !falling) return [];
    return [{ metric, latestObservationId: latest[0].id, direction: rising ? "rising" as const : "falling" as const, values }];
  });
}
