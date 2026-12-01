/**
 * TAPFOLIO — UEBA Behavioral Baseline Engine
 *
 * Establishes and dynamically updates normal activity baselines across configurable windows:
 * 5m, 15m, 1h, 24h, 7d.
 * Identifies behavioral deviations without flagging legitimate user patterns.
 */

import prisma from '@/lib/db';
import { UebaEntityType, UebaDetectionWindow, BaselineMetrics } from './types';

// In-memory sliding cache for fast sub-millisecond evaluation
const baselineCache = new Map<string, { baseline: BaselineMetrics; cachedAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getCacheKey(entityType: UebaEntityType, entityId: string, window: UebaDetectionWindow): string {
  return `${entityType}:${entityId}:${window}`;
}

export interface DeviationAnalysis {
  deviationScore: number; // 0.0 (normal) to 5.0+ (extreme deviation)
  isNewIp: boolean;
  isNewDevice: boolean;
  isOffHours: boolean;
  isRateAnomaly: boolean;
  rateRatio: number;
  details: string[];
}

/**
 * Retrieves or establishes the behavioral baseline for an entity.
 */
export async function getEntityBaseline(
  entityType: UebaEntityType,
  entityId: string,
  window: UebaDetectionWindow = '24h'
): Promise<BaselineMetrics> {
  const cacheKey = getCacheKey(entityType, entityId, window);
  const cached = baselineCache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.baseline;
  }

  try {
    const record = await prisma.behavioralBaseline.findUnique({
      where: {
        entityType_entityId_window: {
          entityType,
          entityId,
          window,
        },
      },
    });

    if (record && record.metrics) {
      const metrics = record.metrics as unknown as BaselineMetrics;
      baselineCache.set(cacheKey, { baseline: metrics, cachedAt: now });
      return metrics;
    }
  } catch (err) {
    console.warn(`[UEBA/BASELINE] DB lookup failed for ${cacheKey}, establishing dynamic baseline.`, err);
  }

  // Fallback default baseline for new entities
  const defaultBaseline: BaselineMetrics = {
    avgReqPerMin: 2.0,
    peakReqPerMin: 12.0,
    errorRate: 0.05,
    typicalHours: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
    knownIps: [],
    knownDevices: [],
    knownLocations: [],
    failedLoginRatio: 0.02,
    lastUpdated: new Date().toISOString(),
  };

  baselineCache.set(cacheKey, { baseline: defaultBaseline, cachedAt: now });
  return defaultBaseline;
}

/**
 * Analyzes whether an incoming request or action deviates significantly from established baseline.
 */
export async function analyzeDeviation(
  entityType: UebaEntityType,
  entityId: string,
  current: {
    ipAddress?: string;
    device?: string;
    location?: string;
    currentReqPerMin?: number;
    hourOfDay?: number;
  }
): Promise<DeviationAnalysis> {
  const baseline = await getEntityBaseline(entityType, entityId, '24h');
  const details: string[] = [];
  let deviationScore = 0.0;

  let isNewIp = false;
  if (current.ipAddress && baseline.knownIps.length > 0) {
    const cleanIp = current.ipAddress.split(',')[0].trim();
    if (!baseline.knownIps.includes(cleanIp)) {
      isNewIp = true;
      deviationScore += 1.2;
      details.push(`Request from unrecognised IP address: ${cleanIp}`);
    }
  }

  let isNewDevice = false;
  if (current.device && baseline.knownDevices.length > 0) {
    const normalizedDevice = current.device.trim().toLowerCase();
    const matchesKnown = baseline.knownDevices.some((d) => d.toLowerCase().includes(normalizedDevice) || normalizedDevice.includes(d.toLowerCase()));
    if (!matchesKnown) {
      isNewDevice = true;
      deviationScore += 1.0;
      details.push(`Request from unrecognised device/user-agent: ${current.device}`);
    }
  }

  let isOffHours = false;
  const currentHour = current.hourOfDay ?? new Date().getHours();
  if (baseline.typicalHours.length > 0 && !baseline.typicalHours.includes(currentHour)) {
    isOffHours = true;
    deviationScore += 0.8;
    details.push(`Access at unusual local hour (${currentHour}:00, typical hours: ${Math.min(...baseline.typicalHours)}:00 - ${Math.max(...baseline.typicalHours)}:00)`);
  }

  let isRateAnomaly = false;
  let rateRatio = 1.0;
  if (current.currentReqPerMin !== undefined && current.currentReqPerMin > 0) {
    const baselineAvg = Math.max(1.0, baseline.avgReqPerMin);
    rateRatio = current.currentReqPerMin / baselineAvg;

    if (rateRatio >= 3.0 && current.currentReqPerMin > baseline.peakReqPerMin) {
      isRateAnomaly = true;
      deviationScore += Math.min(3.0, (rateRatio - 2.0) * 0.8);
      details.push(`Request frequency (${current.currentReqPerMin} req/min) is ${rateRatio.toFixed(1)}x higher than baseline average`);
    }
  }

  return {
    deviationScore: Number(deviationScore.toFixed(2)),
    isNewIp,
    isNewDevice,
    isOffHours,
    isRateAnomaly,
    rateRatio: Number(rateRatio.toFixed(2)),
    details,
  };
}

/**
 * Updates an entity's baseline asynchronously as normal verified activity occurs.
 * Adapts to legitimate behavioral shifts using an exponential moving average while
 * enforcing baseline poisoning resistance:
 * - Unverified, failed-auth, or suspicious events never add IPs, devices, locations, or hours.
 * - Request rate increases are clamped to max +25% per update window.
 */
export async function recordBaselineActivity(
  entityType: UebaEntityType,
  entityId: string,
  activity: {
    ipAddress?: string;
    device?: string;
    location?: string;
    hourOfDay?: number;
    currentReqPerMin?: number;
    isSuccessfulAuth?: boolean;
    isSuspicious?: boolean;
    isVerifiedActivity?: boolean;
  }
): Promise<void> {
  const window: UebaDetectionWindow = '24h';
  const currentBaseline = await getEntityBaseline(entityType, entityId, window);

  // Baseline poisoning resistance: never learn network/device/time attributes from failed or suspicious events
  const isTrusted =
    activity.isSuspicious !== true &&
    activity.isSuccessfulAuth !== false &&
    activity.isVerifiedActivity !== false;

  if (!isTrusted) {
    // Only update failedLoginRatio via bounded EMA without adding untrusted IPs/devices/hours
    const updatedFailedRatio = Number(
      Math.min(1.0, currentBaseline.failedLoginRatio * 0.9 + 0.1).toFixed(4)
    );
    const hardenedMetrics: BaselineMetrics = {
      ...currentBaseline,
      failedLoginRatio: updatedFailedRatio,
      lastUpdated: new Date().toISOString(),
    };
    baselineCache.set(getCacheKey(entityType, entityId, window), {
      baseline: hardenedMetrics,
      cachedAt: Date.now(),
    });
    return;
  }

  const hour = activity.hourOfDay ?? new Date().getHours();
  const updatedHours = Array.from(new Set([...currentBaseline.typicalHours, hour])).sort((a, b) => a - b);

  const cleanIp = activity.ipAddress ? activity.ipAddress.split(',')[0].trim() : null;
  const updatedIps = cleanIp && cleanIp !== 'unknown'
    ? Array.from(new Set([cleanIp, ...currentBaseline.knownIps])).slice(0, 15) // Track up to 15 recent legitimate IPs
    : currentBaseline.knownIps;

  const cleanDevice = activity.device ? activity.device.trim() : null;
  const updatedDevices = cleanDevice
    ? Array.from(new Set([cleanDevice, ...currentBaseline.knownDevices])).slice(0, 10)
    : currentBaseline.knownDevices;

  const cleanLocation = activity.location ? activity.location.trim() : null;
  const updatedLocations = cleanLocation
    ? Array.from(new Set([cleanLocation, ...currentBaseline.knownLocations])).slice(0, 8)
    : currentBaseline.knownLocations;

  // Clamp rate baseline increases to at most +25% per window to prevent rate-inflation poisoning
  let updatedAvgReq = currentBaseline.avgReqPerMin;
  let updatedPeakReq = currentBaseline.peakReqPerMin;
  if (typeof activity.currentReqPerMin === 'number' && activity.currentReqPerMin > 0) {
    const clampedSample = Math.min(activity.currentReqPerMin, currentBaseline.avgReqPerMin * 1.25);
    updatedAvgReq = Number((currentBaseline.avgReqPerMin * 0.8 + clampedSample * 0.2).toFixed(2));
    const clampedPeak = Math.min(activity.currentReqPerMin, currentBaseline.peakReqPerMin * 1.25);
    if (clampedPeak > currentBaseline.peakReqPerMin) {
      updatedPeakReq = Number(clampedPeak.toFixed(2));
    }
  }

  const newMetrics: BaselineMetrics = {
    ...currentBaseline,
    avgReqPerMin: updatedAvgReq,
    peakReqPerMin: updatedPeakReq,
    failedLoginRatio: Number((currentBaseline.failedLoginRatio * 0.95).toFixed(4)),
    typicalHours: updatedHours,
    knownIps: updatedIps,
    knownDevices: updatedDevices,
    knownLocations: updatedLocations,
    lastUpdated: new Date().toISOString(),
  };

  // Update memory cache
  const cacheKey = getCacheKey(entityType, entityId, window);
  baselineCache.set(cacheKey, { baseline: newMetrics, cachedAt: Date.now() });

  // Asynchronously persist to database (throttled)
  try {
    await prisma.behavioralBaseline.upsert({
      where: {
        entityType_entityId_window: {
          entityType,
          entityId,
          window,
        },
      },
      update: {
        metrics: newMetrics as any,
        sampleCount: { increment: 1 },
        lastCalculated: new Date(),
      },
      create: {
        entityType,
        entityId,
        window,
        sampleCount: 1,
        metrics: newMetrics as any,
        lastCalculated: new Date(),
      },
    });
  } catch (err) {
    // Graceful silent error in case of concurrent upsert or connection blip
  }
}

/**
 * Incorporates analyst false-positive feedback into the entity's trusted baseline
 * so legitimate recurring behavior is not re-flagged.
 */
export async function tuneBaselineFromFalsePositive(alertId: string): Promise<boolean> {
  try {
    const alert = await prisma.securityAlert.findUnique({
      where: { id: alertId },
      select: {
        entityType: true,
        entityId: true,
        ipAddress: true,
        evidence: true,
      },
    });
    if (!alert) return false;

    const evidence = (alert.evidence || {}) as Record<string, any>;
    await recordBaselineActivity(
      alert.entityType as UebaEntityType,
      alert.entityId,
      {
        ipAddress: alert.ipAddress || evidence.ipAddress,
        device: evidence.device || evidence.userAgent,
        location: evidence.location,
        isVerifiedActivity: true,
      }
    );
    return true;
  } catch (_) {
    return false;
  }
}
