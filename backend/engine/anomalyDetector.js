/**
 * CloudPulse Anomaly Detection Engine
 * Implements rolling statistical Z-score and sudden-spike detectors to catch
 * abnormal behavior before or below static threshold boundaries.
 */

export class AnomalyDetector {
  /**
   * Evaluates if the latest metric reading represents an anomaly relative to recent baseline.
   * @param {Array<number>} historicalValues - Last 20 to 50 samples
   * @param {number} latestValue - The newest sample
   * @param {number} staticThreshold - Traditional static threshold (e.g. 80%)
   */
  static analyze(historicalValues, latestValue, staticThreshold = 80) {
    if (!historicalValues || historicalValues.length < 10) {
      return {
        isAnomaly: false,
        method: "INSUFFICIENT_BASELINE",
        zScore: 0,
        baselineMean: latestValue,
        stdDev: 0,
        thresholdBreached: latestValue >= staticThreshold
      };
    }

    const n = historicalValues.length;
    const mean = historicalValues.reduce((sum, v) => sum + v, 0) / n;
    
    // Calculate sample variance and standard deviation
    const variance = historicalValues.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (n - 1);
    const stdDev = Math.sqrt(variance);

    // Guard against zero variance (all identical samples)
    const effectiveStdDev = stdDev < 1.0 ? 1.0 : stdDev;
    const zScore = Math.abs(latestValue - mean) / effectiveStdDev;

    // Detect sudden step jumps in the last 3 samples
    const recent3 = historicalValues.slice(-3);
    const avgRecent3 = recent3.reduce((s, v) => s + v, 0) / recent3.length;
    const suddenJump = latestValue - avgRecent3;

    let isAnomaly = false;
    let anomalyReason = "";
    let severity = "normal";

    // Condition 1: High Z-Score (Departure of > 2.5 standard deviations with significant magnitude)
    if (zScore >= 2.5 && Math.abs(latestValue - mean) >= 20) {
      isAnomaly = true;
      severity = zScore >= 3.5 ? "critical" : "warning";
      anomalyReason = `Statistical Z-score breach (${zScore.toFixed(2)}σ departure from rolling baseline ${mean.toFixed(1)}%).`;
    } 
    // Condition 2: Sudden surge (> 30% jump in brief window)
    else if (suddenJump >= 30) {
      isAnomaly = true;
      severity = "critical";
      anomalyReason = `Sudden surge: +${suddenJump.toFixed(1)}% rise above immediate 3-sample baseline.`;
    }

    const thresholdBreached = latestValue >= staticThreshold;

    return {
      isAnomaly,
      severity,
      reason: anomalyReason,
      zScore: Number(zScore.toFixed(2)),
      baselineMean: Number(mean.toFixed(1)),
      stdDev: Number(effectiveStdDev.toFixed(2)),
      thresholdBreached,
      // Crucial research comparison metric: Did ML catch it while static threshold missed it?
      caughtBeforeThreshold: isAnomaly && !thresholdBreached
    };
  }
}
