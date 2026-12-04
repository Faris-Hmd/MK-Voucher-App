import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RouterStatusResponse } from '../api';

const FLEET_STATUSES_KEY = '@cache_fleet_statuses_v1';
const ROUTER_STATUSES_KEY = '@cache_router_statuses_v1';

// Ignore persisted cache older than 30 minutes on cold launch
const MAX_PERSISTED_AGE_MS = 30 * 60 * 1000;

interface PersistedMap<T> {
  updatedAt: number;
  data: Record<string, T>;
}

interface PersistedRouterEntry {
  updatedAt: number;
  status: RouterStatusResponse;
}

let memoryFleetStatuses: Record<string, any> | null = null;
let memoryRouterStatuses: Record<string, PersistedRouterEntry> = {};

export function getMemoryFleetStatuses(): Record<string, any> | null {
  return memoryFleetStatuses;
}

export async function loadCachedFleetStatuses(): Promise<Record<string, any> | null> {
  if (memoryFleetStatuses) return memoryFleetStatuses;
  try {
    const raw = await AsyncStorage.getItem(FLEET_STATUSES_KEY);
    if (!raw) return null;
    const parsed: PersistedMap<any> = JSON.parse(raw);
    if (!parsed?.data || typeof parsed.data !== 'object') return null;
    if (Date.now() - (parsed.updatedAt || 0) > MAX_PERSISTED_AGE_MS) return null;
    memoryFleetStatuses = parsed.data;
    return parsed.data;
  } catch {
    return null;
  }
}

export async function saveCachedFleetStatuses(map: Record<string, any>): Promise<void> {
  memoryFleetStatuses = map;
  try {
    const payload: PersistedMap<any> = {
      updatedAt: Date.now(),
      data: map,
    };
    await AsyncStorage.setItem(FLEET_STATUSES_KEY, JSON.stringify(payload));
  } catch {}
}

export function getCachedRouterStatus(routerId?: string): RouterStatusResponse | null {
  if (!routerId) return null;
  const entry = memoryRouterStatuses[routerId];
  if (entry && Date.now() - entry.updatedAt <= MAX_PERSISTED_AGE_MS) {
    return entry.status;
  }
  const fleetEntry = memoryFleetStatuses?.[routerId];
  if (fleetEntry) {
    const online = Boolean(fleetEntry.online || fleetEntry.status === 'online');
    return {
      online,
      status: online ? 'online' : 'offline',
      wifiName: fleetEntry.wifiName,
      timezone: fleetEntry.timezone,
      routerTime: fleetEntry.routerTime ?? null,
      uptime: fleetEntry.uptime,
      uptime_display: fleetEntry.uptime_display,
      cpuLoad: fleetEntry.cpuLoad ?? null,
      cpuLoad_display: fleetEntry.cpuLoad_display,
      totalMemory: fleetEntry.totalMemory ?? null,
      freeMemory: fleetEntry.freeMemory ?? null,
      temperature: fleetEntry.temperature ?? null,
      temperature_display: fleetEntry.temperature_display,
      resources: fleetEntry.resources ?? null,
      health: fleetEntry.health ?? null,
      activeUsers: fleetEntry.activeUsers ?? 0,
    };
  }
  return null;
}

export async function loadCachedRouterStatus(
  routerId?: string
): Promise<RouterStatusResponse | null> {
  if (!routerId) return null;
  const mem = getCachedRouterStatus(routerId);
  if (mem) return mem;
  try {
    const raw = await AsyncStorage.getItem(ROUTER_STATUSES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const now = Date.now();
    // Support both new per-router format ({ entries: { [id]: { updatedAt, status } } })
    // and legacy shared-timestamp format ({ updatedAt, data: { [id]: status } }).
    if (parsed.entries && typeof parsed.entries === 'object') {
      const validEntries: Record<string, PersistedRouterEntry> = {};
      for (const [id, entry] of Object.entries<any>(parsed.entries)) {
        if (entry?.status && typeof entry.updatedAt === 'number' && now - entry.updatedAt <= MAX_PERSISTED_AGE_MS) {
          validEntries[id] = { updatedAt: entry.updatedAt, status: entry.status };
        }
      }
      memoryRouterStatuses = { ...validEntries, ...memoryRouterStatuses };
      return memoryRouterStatuses[routerId]?.status ?? null;
    }

    if (parsed.data && typeof parsed.data === 'object') {
      const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
      if (now - updatedAt > MAX_PERSISTED_AGE_MS) return null;
      const migrated: Record<string, PersistedRouterEntry> = {};
      for (const [id, status] of Object.entries<any>(parsed.data)) {
        if (status) migrated[id] = { updatedAt, status };
      }
      memoryRouterStatuses = { ...migrated, ...memoryRouterStatuses };
      return memoryRouterStatuses[routerId]?.status ?? null;
    }

    return null;
  } catch {
    return null;
  }
}

export async function saveCachedRouterStatus(
  routerId: string | undefined,
  status: RouterStatusResponse
): Promise<void> {
  if (!routerId) return;
  const now = Date.now();
  memoryRouterStatuses[routerId] = { updatedAt: now, status };

  if (memoryFleetStatuses && memoryFleetStatuses[routerId]) {
    memoryFleetStatuses = {
      ...memoryFleetStatuses,
      [routerId]: {
        ...memoryFleetStatuses[routerId],
        online: status.online,
        status: status.status,
        uptime: status.uptime,
        uptime_display: status.uptime_display,
        cpuLoad: status.cpuLoad,
        totalMemory: status.totalMemory,
        freeMemory: status.freeMemory,
        temperature: status.temperature,
        temperature_display: status.temperature_display,
        activeUsers: status.activeUsers,
      },
    };
  }

  try {
    const pruned: Record<string, PersistedRouterEntry> = {};
    for (const [id, entry] of Object.entries(memoryRouterStatuses)) {
      if (now - entry.updatedAt <= MAX_PERSISTED_AGE_MS) {
        pruned[id] = entry;
      }
    }
    memoryRouterStatuses = pruned;
    await AsyncStorage.setItem(ROUTER_STATUSES_KEY, JSON.stringify({ entries: pruned }));
  } catch {}
}

export async function clearDashboardCache(): Promise<void> {
  memoryFleetStatuses = null;
  memoryRouterStatuses = {};
  try {
    await AsyncStorage.multiRemove([FLEET_STATUSES_KEY, ROUTER_STATUSES_KEY]);
  } catch {}
}
