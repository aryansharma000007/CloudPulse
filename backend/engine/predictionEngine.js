/**
 * CloudPulse Predictive Resource Overload Engine
 * Uses Ordinary Least Squares (OLS) Linear Trend Regression over rolling time-series metrics.
 */

export class PredictionEngine {
  /**
   * Forecasts future resource capacity and predicts overload events.
   * @param {Array<number>} values - Chronological historical values (e.g. CPU or Memory %)
   * @param {number} sampleIntervalSec - Seconds between successive samples (default: 5)
   * @param {number} criticalThreshold - The saturation threshold (default: 90%)
   */
  static forecast(values, sampleIntervalSec = 5, criticalThreshold = 90) {
    if (!values || values.length < 5) {
      return {
        status: "INSUFFICIENT_DATA",
        current: values?.[values.length - 1] || 0,
        trendSlopePerMin: 0,
        projected15m: values?.[values.length - 1] || 0,
        projected30m: values?.[values.length - 1] || 0,
        timeToOverloadMinutes: null,
        riskLevel: "LOW",
        forecastCurve: []
      };
    }

    const N = values.length;
    let sumT = 0;
    let sumY = 0;
    let sumTY = 0;
    let sumT2 = 0;

    for (let t = 0; t < N; t++) {
      const y = values[t];
      sumT += t;
      sumY += y;
      sumTY += t * y;
      sumT2 += t * t;
    }

    const denominator = N * sumT2 - sumT * sumT;
    const slopePerSample = denominator !== 0 ? (N * sumTY - sumT * sumY) / denominator : 0;
    const intercept = (sumY - slopePerSample * sumT) / N;

    // Convert slope from per-sample (5s) to per-minute (12 samples/min)
    const samplesPerMin = 60 / sampleIntervalSec;
    const slopePerMin = slopePerSample * samplesPerMin;

    const currentVal = values[N - 1];
    
    // Project 15 mins and 30 mins into the future
    const samples15m = 15 * samplesPerMin;
    const samples30m = 30 * samplesPerMin;
    const projected15m = Math.min(100, Math.max(0, intercept + slopePerSample * (N + samples15m)));
    const projected30m = Math.min(100, Math.max(0, intercept + slopePerSample * (N + samples30m)));

    // Calculate Time-To-Exhaustion (overload)
    let timeToOverloadMinutes = null;
    let riskLevel = "LOW";

    if (currentVal >= criticalThreshold) {
      riskLevel = "CRITICAL";
      timeToOverloadMinutes = 0;
    } else if (slopePerMin > 0.15) {
      // Metric is actively rising
      const pointsRemaining = criticalThreshold - currentVal;
      const minutesToCap = pointsRemaining / slopePerMin;
      
      if (minutesToCap <= 30) {
        timeToOverloadMinutes = Math.max(1, Math.round(minutesToCap));
        riskLevel = timeToOverloadMinutes <= 15 ? "CRITICAL" : "MODERATE";
      }
    }

    // Generate forecast points for dotted chart rendering (next 10 intervals)
    const forecastCurve = [];
    for (let step = 1; step <= 10; step++) {
      const futureSampleIndex = N + step * (samples15m / 10);
      const futureVal = Math.min(100, Math.max(0, intercept + slopePerSample * futureSampleIndex));
      forecastCurve.push({
        minuteAhead: (step * 1.5).toFixed(1),
        predictedValue: Number(futureVal.toFixed(1))
      });
    }

    return {
      status: "SUCCESS",
      current: Number(currentVal.toFixed(1)),
      trendSlopePerMin: Number(slopePerMin.toFixed(2)),
      projected15m: Number(projected15m.toFixed(1)),
      projected30m: Number(projected30m.toFixed(1)),
      timeToOverloadMinutes,
      riskLevel,
      forecastCurve
    };
  }
}
