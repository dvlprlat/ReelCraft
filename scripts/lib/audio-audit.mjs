/**
 * Pure acoustic splice-audit helpers for ReelCraft (Spec 004).
 * Operates on mono 16-bit signed PCM (s16le) windows around cut timestamps.
 */

export const SILENCE_FLOOR_DB = -100;
export const DEFAULT_WINDOW_MS = 45;
export const DEFAULT_RMS_THRESHOLD_DB = -26;
export const DEFAULT_CLICK_DELTA_THRESHOLD = 0.35;

/**
 * Convert a linear normalized amplitude (0..1) to dBFS, clamped to SILENCE_FLOOR_DB.
 */
export function linearToDb(amp) {
  if (!Number.isFinite(amp) || amp <= 0) return SILENCE_FLOOR_DB;
  const db = 20 * Math.log10(amp);
  return Number(Math.max(SILENCE_FLOOR_DB, db).toFixed(2));
}

/**
 * Convert a raw Buffer of little-endian signed 16-bit PCM bytes into Int16Array samples.
 */
export function pcmBufferToInt16(buf) {
  if (!buf || buf.length < 2) return new Int16Array(0);
  const sampleCount = Math.floor(buf.length / 2);
  const out = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = buf.readInt16LE(i * 2);
  }
  return out;
}

/**
 * Compute RMS and peak levels in dBFS for an Int16Array of PCM samples.
 */
export function computePcmStats(samples) {
  if (!samples || samples.length === 0) {
    return { rmsDb: SILENCE_FLOOR_DB, peakDb: SILENCE_FLOOR_DB };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const norm = Math.abs(samples[i]) / 32768;
    sumSq += norm * norm;
    if (norm > peak) peak = norm;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return {
    rmsDb: linearToDb(rms),
    peakDb: linearToDb(peak),
  };
}

/**
 * Compute the maximum 1-sample amplitude step across the splice seam (within +-seamRadius samples).
 * Returns a normalized 0..2 delta (e.g., 0.35+ on an otherwise quiet seam indicates an abrupt click/DC pop).
 */
export function computeSeamStepDelta(preSamples, postSamples, seamRadius = 4) {
  const preTail = preSamples.slice(Math.max(0, preSamples.length - seamRadius));
  const postHead = postSamples.slice(0, Math.min(postSamples.length, seamRadius));
  const seam = new Int16Array(preTail.length + postHead.length);
  seam.set(preTail, 0);
  seam.set(postHead, preTail.length);
  if (seam.length < 2) return 0;

  let maxDelta = 0;
  for (let i = 1; i < seam.length; i++) {
    const delta = Math.abs(seam[i] - seam[i - 1]) / 32768;
    if (delta > maxDelta) maxDelta = delta;
  }
  return Number(maxDelta.toFixed(4));
}

/**
 * Safely clamp pre/post audit extraction windows within [0, durationSec].
 */
export function clampAuditWindow(timestampSec, durationSec, windowSec) {
  const safeDur = Math.max(0, Number(durationSec) || 0);
  const safeTs = Math.min(Math.max(0, Number(timestampSec) || 0), safeDur);
  const safeWin = Math.max(0.005, Number(windowSec) || DEFAULT_WINDOW_MS / 1000);

  const startSec = Math.max(0, safeTs - safeWin);
  const endSec = Math.min(safeDur, safeTs + safeWin);
  const splitOffsetSec = Math.max(0, safeTs - startSec);

  return {
    startSec: Number(startSec.toFixed(4)),
    endSec: Number(endSec.toFixed(4)),
    durationSec: Number(Math.max(0, endSec - startSec).toFixed(4)),
    splitOffsetSec: Number(splitOffsetSec.toFixed(4)),
  };
}

/**
 * Classify a single splice boundary using pre/post RMS levels and seam step transient.
 */
export function classifySpliceBoundary(
  { index, timestampSec, preRmsDb, postRmsDb, boundaryPeakDb, maxStepDelta = 0 },
  {
    rmsThresholdDb = DEFAULT_RMS_THRESHOLD_DB,
    clickDeltaThreshold = DEFAULT_CLICK_DELTA_THRESHOLD,
  } = {}
) {
  const flags = [];

  if (preRmsDb > rmsThresholdDb) {
    flags.push({
      code: "CLIPPED_BOUNDARY",
      severity: "fail",
      side: "pre",
      hint: "Cut ends inside active speech; extend segment end into a < -38 dB silence valley.",
    });
  }
  if (postRmsDb > rmsThresholdDb) {
    flags.push({
      code: "CLIPPED_BOUNDARY",
      severity: "fail",
      side: "post",
      hint: "Next segment starts inside active speech; move segment start earlier into a < -38 dB silence valley.",
    });
  }
  if (maxStepDelta >= clickDeltaThreshold) {
    flags.push({
      code: "SPLICE_CLICK",
      severity: "warn",
      side: "seam",
      hint: "Abrupt waveform transient at splice seam; ensure 12ms micro-fades are applied.",
    });
  }

  return {
    index,
    timestampSec: Number(Number(timestampSec).toFixed(3)),
    preRmsDb,
    postRmsDb,
    boundaryPeakDb,
    maxStepDelta,
    flags,
  };
}

/**
 * Build the canonical audio_audit.json summary object (Spec 004).
 */
export function summarizeAudioAudit({
  media,
  durationSec,
  splices,
  thresholds,
  earCheckChunks = [],
}) {
  const flaggedSplices = splices.filter((s) => s.flags.length > 0);
  const hasFail = splices.some((s) => s.flags.some((f) => f.severity === "fail"));
  const hasWarn = splices.some((s) => s.flags.some((f) => f.severity === "warn"));

  return {
    schema: 1,
    media,
    durationSec: Number(Number(durationSec || 0).toFixed(2)),
    spliceCount: splices.length,
    flaggedCount: flaggedSplices.length,
    status: hasFail ? "fail" : hasWarn ? "warn" : "pass",
    thresholds,
    splices,
    earCheckChunks,
  };
}
