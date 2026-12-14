const computeMedian = (sorted = []) => {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Compute mean, standard deviation, median, and MAD from numeric baseline counts.
 */
export const computeBaselineStats = (counts = []) => {
  const valid = counts
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);

  if (valid.length === 0) {
    return { sampleCount: 0, mean: 0, stdDev: 0, median: 0, mad: 0 };
  }

  const mean = valid.reduce((sum, n) => sum + n, 0) / valid.length;
  const variance =
    valid.reduce((sum, n) => sum + (n - mean) ** 2, 0) / valid.length;

  const sorted = [...valid].sort((a, b) => a - b);
  const median = computeMedian(sorted);
  const absDeviations = valid.map((n) => Math.abs(n - median)).sort((a, b) => a - b);
  const mad = computeMedian(absDeviations);

  return {
    sampleCount: valid.length,
    mean,
    stdDev: Math.sqrt(variance),
    median,
    mad,
  };
};

/**
 * Evaluate whether currentCount represents an anomalous error spike over baselineCounts
 * using outlier-resistant Median/MAD scaling so prior spikes do not blind subsequent bursts.
 */
export const detectSpike = ({
  currentCount,
  baselineCounts = [],
  minSamples = 3,
  minAbsoluteErrors = 5,
  zThreshold = 3,
  minMultiplier = 2,
}) => {
  const { sampleCount, mean, stdDev, median, mad } = computeBaselineStats(baselineCounts);
  if (sampleCount < minSamples || currentCount < minAbsoluteErrors) {
    return {
      isSpike: false,
      sampleCount,
      mean,
      stdDev,
      median,
      zScore: 0,
      threshold: minAbsoluteErrors,
    };
  }

  const robustScale = Math.max(mad * 1.4826, 1);
  const zScore = (currentCount - median) / robustScale;
  const threshold = Math.max(
    minAbsoluteErrors,
    median + zThreshold * robustScale,
    median * minMultiplier
  );

  return {
    isSpike: currentCount >= threshold,
    sampleCount,
    mean,
    stdDev,
    median,
    zScore,
    threshold,
  };
};
