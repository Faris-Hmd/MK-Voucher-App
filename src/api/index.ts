import { loadConfig, RouterConfig } from '../store';
import { supabase } from '../lib/supabase';

const DEFAULT_VPS_URL = process.env.EXPO_PUBLIC_VPS_URL || 'https://api.mikman.net';
export let SERVER_URL = DEFAULT_VPS_URL;

export const setServerUrl = (url: string) => {
  SERVER_URL = (url || DEFAULT_VPS_URL).replace(/\/+$/, '');
};

let supabaseAccessToken: string | null = null;

export const setSupabaseIdToken = (token: string | null) => {
  supabaseAccessToken = token;
};

export const getAuthHeadersClient = async (): Promise<Record<string, string>> => {
  let token = supabaseAccessToken;
  if (!token) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token ?? null;
    supabaseAccessToken = token;
  }
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

let refreshInFlight: Promise<string | null> | null = null;

const refreshAuthToken = async (): Promise<string | null> => {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (!error && data.session?.access_token) {
        supabaseAccessToken = data.session.access_token;
        return data.session.access_token;
      }
      const { data: fallback } = await supabase.auth.getSession();
      const freshToken = fallback.session?.access_token ?? null;
      supabaseAccessToken = freshToken;
      return freshToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
};

export interface UserData {
  email: string;
  approved: boolean;
  expiresAt: string | null;
  maxRouters?: number;
  quota?: string;
  hasPassword?: boolean;
  name?: string | null;
  remainingDays?: number | null;
  createdAt?: string | null;
}

export interface RouterStatusResponse {
  online: boolean;
  status?: 'online' | 'offline';
  wifiName?: string;
  timezone?: string;
  routerTime?: string | null;
  uptime?: string;
  uptime_display?: string;
  cpuLoad?: number | null;
  cpuLoad_display?: string;
  totalMemory?: number | null;
  freeMemory?: number | null;
  temperature?: number | null;
  temperature_display?: string;
  resources: {
    uptime: string;
    'cpu-load': string;
    'free-memory': string;
    'total-memory': string;
    'board-name': string;
    cpu: string;
    'cpu-frequency': string;
    'cpu-count': string;
    'total-hdd-space': string;
    'free-hdd-space': string;
    'architecture-name': string;
    version: string;
    'build-time': string;
    'factory-software': string;
    'bad-blocks': string;
  } | null;
  health: any;
  activeUsers: number;
}

export interface VoucherBatch {
  batchId?: string;
  profile: string;
  printLabel: string;
  comment: string;
  cleanComment?: string;
  createdAt?: string;
  originalCount: number;
  unusedCount: number;
  activeCount: number;
  expiredCount: number;
  price?: number;
  revenue?: number;
  formattedPrice?: string;
  validity?: string;
  validityBadge?: string;
  dataBadge?: string;
  dataLimitMB?: number;
  limitMB?: number;
  limitBytesTotal?: number;
  isUnlimited?: boolean;
}

export interface VoucherItem {
  '.id'?: string;
  id?: string;
  name: string;
  comment?: string;
  cleanComment?: string;
  profile?: string;
  limitBytesTotal?: number;
  remainingBytes?: number | null;
  remainingSeconds?: number | null;
  timeLeftText?: string;
  dataLeft?: string | null;
  timeLeft?: string | null;
  deviceName?: string | null;
  loginDate?: string | null;
  isOnline?: boolean;
  ipAddress?: string | null;
  uptime?: string | null;
}

export interface VoucherBatchDetail extends VoucherBatch {
  unusedVouchers: VoucherItem[];
  activeVouchers: VoucherItem[];
  expiredVouchers: VoucherItem[];
}

export interface RevenueStatsResponse {
  success?: boolean;
  totalRevenue: number;
  totalVouchers: number;
  daily: Array<{
    date: string;
    revenue: number;
    count?: number;
    vouchers?: number;
    profiles?: Record<string, { revenue: number; count?: number; vouchers?: number }>;
  }>;
  weekly?: Array<{
    label: string;
    revenue: number;
    count: number;
  }>;
  monthly?: Array<{
    label: string;
    revenue: number;
    count: number;
  }>;
  profiles?: Array<{
    profile: string;
    revenue: number;
    count: number;
    percentage: number;
  }>;
  profilesSummary?: Record<string, { revenue: number; vouchers: number }>;
}

export interface ProfileItem {
  '.id': string;
  id?: string;
  name: string;
  validity?: string;
  validityBadge?: string;
  limitMB?: number | null;
  dataBadge?: string;
  isUnlimited?: boolean;
  price?: number | string | null;
  revenue?: number | string | null;
  formattedPrice?: string;
  vouchersCount?: number;
  comment?: string;
  printLabel?: string;
}

export interface NetworkClient {
  id?: string;
  sessionId?: string | null;
  name?: string;
  dhcpHostName?: string;
  user?: string;
  voucherCode?: string;
  ip?: string;
  ipAddress?: string;
  mac?: string;
  macAddress?: string;
  profile?: string;
  isOnline?: boolean;
  isSignedIn?: boolean;
  uptime?: string;
  remainingTime?: string;
  timeLeft?: string;
  timeLeftText?: string;
  dataLeft?: string;
  remainingBytes?: number | null;
  bytesIn?: number | string;
  bytesOut?: number | string;
}

export interface SubscriptionHistoryEntry {
  id?: string;
  action?: string;
  plan?: string;
  quota?: string;
  amount?: number;
  daysAdded?: number;
  created_at?: string;
  timestamp?: string;
  note?: string;
}

export interface PlanCatalogItem {
  id: string;
  name: string;
  nameAr?: string;
  priceSdg?: number;
  priceUsd?: number;
  days: number;
  maxRouters: number;
  description?: string;
}

const DEFAULT_API_TIMEOUT_MS = 25000;

const callServerAPI = async (
  endpoint: string,
  options: { method?: string; body?: any; timeoutMs?: number } = {}
): Promise<any> => {
  const { method = 'GET', body, timeoutMs = DEFAULT_API_TIMEOUT_MS } = options;
  const authHeaders = await getAuthHeadersClient();

  const doRequest = async (headers: Record<string, string>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${SERVER_URL}${endpoint}`, {
        method,
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Request timed out. Check your internet connection.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await doRequest(authHeaders);

  if (res.status === 401) {
    const freshToken = await refreshAuthToken();
    if (freshToken) {
      res = await doRequest({ Authorization: `Bearer ${freshToken}` });
    }
  }

  if (!res.ok) {
    const txt = await res.text();
    let parsedMsg = txt.substring(0, 160);
    let parsedCode: string | undefined;
    try {
      const json = JSON.parse(txt);
      parsedMsg = json.error || json.message || parsedMsg;
      parsedCode = json.code;
    } catch {}
    const err: any = new Error(parsedMsg || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = parsedCode;
    throw err;
  }

  if (res.status === 204) return null;
  return await res.json();
};

const getActiveRouterId = async (explicitId?: string): Promise<string> => {
  if (explicitId) return explicitId;
  const config = await loadConfig();
  if (!config) throw new Error('Router not configured.');
  return config.id || 'ROUTER_01';
};

// ─── User & Auth ───
export const registerUserAPI = async (): Promise<any> => {
  try {
    return await callServerAPI('/api/users/register', { method: 'POST' });
  } catch {
    try {
      return await callServerAPI('/api/billing/register-user', { method: 'POST' });
    } catch (e) {
      console.warn('[API] registerUserAPI failed:', e);
      return null;
    }
  }
};

export const fetchUserSubscriptionHistoryAPI = async (): Promise<SubscriptionHistoryEntry[]> => {
  try {
    const res = await callServerAPI('/api/users/subscription-history');
    return (res?.history || []).map((item: any) => ({
      ...item,
      created_at: item.created_at || item.timestamp,
      timestamp: item.created_at || item.timestamp,
    }));
  } catch {
    return [];
  }
};

export const fetchPlansCatalogAPI = async (): Promise<PlanCatalogItem[]> => {
  try {
    const res = await callServerAPI('/api/users/plans');
    return Array.isArray(res?.plans) ? res.plans : [];
  } catch {
    return [];
  }
};

// ─── Routers ───
export const fetchRouterProfilesWithUserAPI = async (): Promise<{
  profiles: RouterConfig[];
  userData: UserData | null;
}> => {
  try {
    const response = await callServerAPI('/api/routers/profiles');
    if (Array.isArray(response)) {
      return { profiles: response, userData: null };
    }
    if (response && typeof response === 'object' && 'profiles' in response) {
      return {
        profiles: response.profiles ?? [],
        userData: response.userData ?? null,
      };
    }
    return { profiles: [], userData: null };
  } catch (e: any) {
    const msg = (e?.message || '').toLowerCase();
    const isBanned =
      e?.status === 403 &&
      (msg.includes('banned') || msg.includes('pending approval') || e?.code === 'ACCOUNT_BANNED');
    const isExpired =
      e?.status === 403 && (msg.includes('expired') || e?.code === 'SUBSCRIPTION_EXPIRED');

    if (isBanned) {
      return {
        profiles: [],
        userData: { email: '', approved: false, expiresAt: null, maxRouters: 0, quota: 'free', name: null },
      };
    }
    if (isExpired) {
      return {
        profiles: [],
        userData: {
          email: '',
          approved: true,
          expiresAt: new Date(Date.now() - 1000).toISOString(),
          maxRouters: 0,
          quota: 'expired',
          name: null,
        },
      };
    }
    return { profiles: [], userData: null };
  }
};

export const fetchRouterProfilesAPI = async (): Promise<RouterConfig[]> => {
  const { profiles } = await fetchRouterProfilesWithUserAPI();
  return profiles;
};

export const fetchAllRoutersStatusAPI = async (): Promise<any[]> => {
  const data = await callServerAPI('/api/routers');
  return Array.isArray(data) ? data : [];
};

export const fetchRouterStatusAPI = async (explicitId?: string): Promise<RouterStatusResponse> => {
  const routerId = await getActiveRouterId(explicitId);
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/status`);
    const online = Boolean(data.online || data.status === 'online');
    if (!online) {
      return {
        online: false,
        status: 'offline',
        resources: null,
        health: null,
        activeUsers: 0,
      };
    }

    const r = data.resource || {};
    const resources = {
      uptime: data.uptime || data.uptime_display || '',
      'cpu-load': data.cpuLoad !== null && data.cpuLoad !== undefined ? String(data.cpuLoad) : '0',
      'free-memory': data.freeMemory !== null && data.freeMemory !== undefined ? String(data.freeMemory) : '0',
      'total-memory': data.totalMemory !== null && data.totalMemory !== undefined ? String(data.totalMemory) : '1',
      'board-name': data.identity || 'MikroTik',
      cpu: r.cpu || 'cpu',
      'cpu-frequency': r['cpu-frequency'] || '0',
      'cpu-count': r['cpu-count'] || '1',
      'total-hdd-space': r['total-hdd-space'] || '1',
      'free-hdd-space': r['free-hdd-space'] || '0',
      'architecture-name': r['architecture-name'] || 'arm',
      version: r.version || '7.x',
      'build-time': r['build-time'] || '',
      'factory-software': r['factory-software'] || '',
      'bad-blocks': r['bad-blocks'] || '0',
    };

    return {
      online: true,
      status: 'online',
      wifiName: data.wifiName,
      timezone: data.timezone,
      routerTime: data.routerTime,
      uptime: data.uptime,
      uptime_display: data.uptime_display,
      cpuLoad: data.cpuLoad ?? null,
      cpuLoad_display: data.cpuLoad_display,
      totalMemory: data.totalMemory ?? null,
      freeMemory: data.freeMemory ?? null,
      temperature: data.temperature ?? null,
      temperature_display: data.temperature_display,
      resources,
      health: data.health || null,
      activeUsers: data.activeUsers || 0,
    };
  } catch (e: any) {
    throw new Error(`Failed to fetch router status: ${e.message}`);
  }
};

export const updateRouterProfileAPI = async (
  id: string,
  data: {
    name?: string;
    user?: string;
    password?: string;
    model?: string;
    owners?: string[];
    wifiName?: string;
    supportName?: string;
    supportPhone?: string;
    timezone?: string;
    hotspotWifiName?: string;
    useCustomHotspotName?: boolean;
    cardPrintLabel?: string;
    useCustomPrintLabel?: boolean;
  }
) => {
  return await callServerAPI(`/api/routers/${id}`, {
    method: 'PUT',
    body: data,
  });
};

export const deleteRouterProfileAPI = async (id: string) => {
  return await callServerAPI(`/api/routers/${id}`, {
    method: 'DELETE',
  });
};

export const generateCloudScriptAPI = async (payload: {
  id?: string;
  name: string;
  model?: string;
  wifiName?: string;
  user?: string;
  pass?: string;
  password?: string;
  owners?: string[];
  timezone?: string;
  vpsPublicIp?: string;
}) => {
  return await callServerAPI('/api/routers/generate-script', {
    method: 'POST',
    body: payload,
  });
};

export const provisionWifiSSIDAPI = async (id: string, wifiName: string) => {
  return await callServerAPI(`/api/routers/${id}/provision/wifi-ssid`, {
    method: 'POST',
    body: { wifiName },
  });
};

export const provisionHotspotServerAPI = async (id: string) => {
  return await callServerAPI(`/api/routers/${id}/provision/hotspot-server`, {
    method: 'POST',
  });
};

export const provisionHotspotFilesAPI = async (
  id: string,
  data: { wifiName?: string; supportName?: string; supportPhone?: string }
) => {
  return await callServerAPI(`/api/routers/${id}/provision/hotspot-files`, {
    method: 'POST',
    body: data,
  });
};

export const fetchHotspotUploadJobStatusAPI = async (id: string, jobId: string) => {
  return await callServerAPI(`/api/routers/${id}/provision/hotspot-files/status/${jobId}`);
};

export const provisionRestOfConfigAPI = async (): Promise<{ success: boolean; message: string }> => {
  const routerId = await getActiveRouterId();
  return await callServerAPI(`/api/routers/${routerId}/provision-rest`, { method: 'POST' });
};

// ─── Profiles ───
export const fetchProfilesAPI = async (explicitId?: string): Promise<ProfileItem[]> => {
  const routerId = await getActiveRouterId(explicitId);
  const res = await callServerAPI(`/api/routers/${routerId}/profiles`);
  let list: any[] = [];
  if (Array.isArray(res)) list = res;
  else if (res && Array.isArray(res.profiles)) list = res.profiles;
  else if (res && Array.isArray(res.data)) list = res.data;

  return list
    .map((p: any) => {
      let rev = p.revenue ?? p.price;
      const script = String(p['on-login'] || p.onlogin || p.comment || '');
      if ((rev === undefined || rev === null || rev === '') && script) {
        const match = script.match(/(?:price|revenue|rev)\s*[:=]?\s*\$?\s*(\d+(?:\.\d+)?)/i);
        if (match) rev = parseFloat(match[1]);
      }
      const numRev = rev !== undefined && rev !== null && rev !== '' ? Number(rev) : null;

      let val = p.validity;
      if (!val && script) {
        const matchVal = script.match(/(?:validity|rem|time)\s*[:=]?\s*["']?(\d+\s*[a-zA-Z]+)["']?/i);
        if (matchVal) val = matchVal[1];
      }
      if (!val && p['session-timeout']) {
        val = String(p['session-timeout']).split(' ')[0];
      }

      let mb = p.limitMB;
      if ((mb === undefined || mb === null) && script) {
        const matchMb = script.match(/(?:limitMB|limit|data)\s*[:=]?\s*["']?(\d+(?:\.\d+)?)\s*(MB|GB|mb|gb|M|G)?["']?/i);
        if (matchMb) {
          const num = parseFloat(matchMb[1]);
          const unit = (matchMb[2] || 'M').toUpperCase();
          mb = unit.startsWith('G') ? Math.round(num * 1024) : Math.round(num);
        }
      }

      return {
        ...p,
        '.id': p['.id'] || p.id || p.name,
        validity: val || p.validity,
        limitMB: mb !== undefined && mb !== null ? mb : p.limitMB,
        revenue: numRev !== null && !isNaN(numRev) ? numRev : p.revenue ?? p.price,
        price: numRev !== null && !isNaN(numRev) ? numRev : p.price ?? p.revenue,
      };
    })
    .filter((p: any) => String(p.name || '').toLowerCase().trim() !== 'default');
};

export const getProfileNamesAPI = async (explicitId?: string): Promise<string[]> => {
  const profiles = await fetchProfilesAPI(explicitId);
  return profiles.map((p) => p.name);
};

export const createProfileAPI = async (
  name: string,
  validity: string,
  limitMB?: number,
  isUnlimited?: boolean,
  printLabel?: string,
  revenue?: string | number,
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/profiles/add`, {
    method: 'POST',
    body: { name, validity, limitMB, isUnlimited, printLabel, revenue },
  });
};

export const renameProfileAPI = async (
  id: string,
  newName: string,
  printLabel?: string,
  revenue?: string | number,
  validity?: string,
  limitMB?: number,
  isUnlimited?: boolean,
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  await callServerAPI(`/api/routers/${routerId}/profiles/set`, {
    method: 'POST',
    body: { id, name: newName, printLabel, revenue, validity, limitMB, isUnlimited },
  });
};

export const deleteProfileAPI = async (id: string, explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  await callServerAPI(`/api/routers/${routerId}/profiles/remove`, {
    method: 'POST',
    body: { id },
  });
};

// ─── Vouchers & Batches ───
export const createVouchersAPI = async (
  profile: string,
  count: number,
  length: number,
  comment?: string,
  limitBytesTotal?: number,
  explicitId?: string
): Promise<{ pins: string[]; jobId?: string; batchId?: string }> => {
  const routerId = await getActiveRouterId(explicitId);
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/vouchers/create`, {
      method: 'POST',
      body: { count, length, profile, comment, limitBytesTotal },
    });
    return { pins: data?.pins || [], jobId: data?.jobId, batchId: data?.batchId };
  } catch (e: any) {
    // Fallback to legacy route if server doesn't have /vouchers/create
    if (e?.status === 404) {
      const data = await callServerAPI(`/api/routers/${routerId}/vouchers`, {
        method: 'POST',
        body: { count, length, profile, comment, limitBytesTotal },
      });
      return { pins: data?.pins || [], jobId: data?.jobId, batchId: data?.batchId };
    }
    throw new Error(`Failed to create vouchers: ${e.message}`);
  }
};

export const fetchVoucherJobStatusAPI = async (jobId: string, explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/vouchers/jobs/${jobId}`);
};

export const fetchVoucherBatchesAPI = async (explicitId?: string): Promise<VoucherBatch[]> => {
  const routerId = await getActiveRouterId(explicitId);
  const res = await callServerAPI(`/api/routers/${routerId}/vouchers/batches`);
  return Array.isArray(res) ? res : [];
};

export const fetchVoucherBatchDetailAPI = async (
  profile: string,
  comment?: string,
  printLabel?: string,
  batchId?: string,
  explicitId?: string
): Promise<VoucherBatchDetail> => {
  const routerId = await getActiveRouterId(explicitId);
  const params = new URLSearchParams();
  params.append('profile', profile);
  if (comment) params.append('comment', comment);
  if (printLabel) params.append('printLabel', printLabel);
  if (batchId) params.append('batchId', batchId);
  return await callServerAPI(`/api/routers/${routerId}/vouchers/batches/detail?${params.toString()}`);
};

export const getVoucherCodesAPI = async (
  profile: string,
  comment?: string,
  printLabel?: string,
  status?: 'unused' | 'active' | 'expired' | 'all',
  batchId?: string,
  explicitId?: string
): Promise<{ codes: string[]; total: number }> => {
  const routerId = await getActiveRouterId(explicitId);
  const params = new URLSearchParams();
  params.append('profile', profile);
  if (comment) params.append('comment', comment);
  if (printLabel) params.append('printLabel', printLabel);
  if (status) params.append('status', status);
  if (batchId) params.append('batchId', batchId);
  return await callServerAPI(`/api/routers/${routerId}/vouchers/batches/detail/codes?${params.toString()}`);
};

export const deleteVouchersAPI = async (ids: string[], sync = false, explicitId?: string) => {
  if (!ids || ids.length === 0) return;
  const routerId = await getActiveRouterId(explicitId);
  await callServerAPI(
    `/api/routers/${routerId}/vouchers/delete${sync ? '?sync=true' : ''}`,
    {
      method: 'POST',
      body: { ids },
    }
  );
};

export const cleanupExpiredBatchVouchersAPI = async (
  params: { profile: string; comment?: string; printLabel?: string; batchId?: string; dryRun?: boolean },
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/vouchers/batches/cleanup`, {
    method: 'POST',
    body: params,
  });
};

// ─── Users & Devices (APs / IP Bindings / Port Forwards) ───
export const fetchNetworkClientsAPI = async (explicitId?: string): Promise<NetworkClient[]> => {
  const routerId = await getActiveRouterId(explicitId);
  const res = await callServerAPI(`/api/routers/${routerId}/network-clients`);
  if (Array.isArray(res)) return res;
  return res?.clients || res?.data || [];
};

export const removeActiveSessionAPI = async (id: string, explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  await callServerAPI(`/api/routers/${routerId}/sessions/active/remove`, {
    method: 'POST',
    body: { id },
  });
};

export const fetchIpBindingsAPI = async (explicitId?: string): Promise<any[]> => {
  const routerId = await getActiveRouterId(explicitId);
  const res = await callServerAPI(`/api/routers/${routerId}/ip-bindings`);
  return Array.isArray(res) ? res : [];
};

export const addIpBindingAPI = async (
  macAddress: string,
  ipAddress: string,
  comment: string,
  type = 'bypassed',
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/ip-bindings/add`, {
    method: 'POST',
    body: { macAddress, ipAddress, comment, type },
  });
};

export const removeIpBindingAPI = async (id: string, explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/ip-bindings/remove`, {
    method: 'POST',
    body: { id },
  });
};

export const fetchTetherBypassAPI = async (explicitId?: string): Promise<any[]> => {
  const routerId = await getActiveRouterId(explicitId);
  const res = await callServerAPI(`/api/routers/${routerId}/tether-bypass`);
  return Array.isArray(res) ? res : [];
};

export const addTetherBypassAPI = async (
  macAddress: string,
  ipAddress: string,
  comment: string,
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/tether-bypass/add`, {
    method: 'POST',
    body: { macAddress, ipAddress, comment },
  });
};

export const removeTetherBypassAPI = async (
  id?: string,
  ipAddress?: string,
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/tether-bypass/remove`, {
    method: 'POST',
    body: { id, ipAddress },
  });
};

export const fetchPortForwardsAPI = async (explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/port-forwards`);
};

export const addPortForwardAPI = async (
  data: { toAddress: string; toPort?: number | string; dstPort: number | string; protocol?: string; comment?: string },
  explicitId?: string
) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/port-forwards/add`, {
    method: 'POST',
    body: data,
  });
};

export const removePortForwardAPI = async (id?: string, toAddress?: string, explicitId?: string) => {
  const routerId = await getActiveRouterId(explicitId);
  return await callServerAPI(`/api/routers/${routerId}/port-forwards/remove`, {
    method: 'POST',
    body: { id, toAddress },
  });
};

// ─── Revenue ───
export const fetchRevenueStatsAPI = async (
  startDate?: string,
  endDate?: string,
  explicitId?: string
): Promise<RevenueStatsResponse> => {
  const routerId = await getActiveRouterId(explicitId);
  const params = new URLSearchParams();
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  const qs = params.toString();
  return await callServerAPI(`/api/routers/${routerId}/revenue-stats${qs ? `?${qs}` : ''}`);
};

// ─── Push Notifications ───
export interface NotificationPreferences {
  routerOffline: boolean;
  routerOnline: boolean;
  routerReboot: boolean;
  highTemp: boolean;
  peakUsers: boolean;
  lowStock: boolean;
  dailySales: boolean;
  dailySalesHour: number;
  timezone: string;
}

export interface NotificationPrefsResponse {
  preferences: NotificationPreferences;
  registeredDevices: number;
}

export const registerPushTokenAPI = async (payload: {
  token: string;
  platform?: string;
  deviceName?: string | null;
  timezone?: string;
}): Promise<{ ok: boolean; registeredDevices: number; preferences: NotificationPreferences }> => {
  return await callServerAPI('/api/notifications/register', {
    method: 'POST',
    body: payload,
  });
};

export const unregisterPushTokenAPI = async (token: string): Promise<{ ok: boolean }> => {
  return await callServerAPI('/api/notifications/unregister', {
    method: 'POST',
    body: { token },
  });
};

export const fetchNotificationPrefsAPI = async (): Promise<NotificationPrefsResponse> => {
  return await callServerAPI('/api/notifications/preferences');
};

export const updateNotificationPrefsAPI = async (
  patch: Partial<NotificationPreferences>
): Promise<{ ok: boolean; preferences: NotificationPreferences }> => {
  return await callServerAPI('/api/notifications/preferences', {
    method: 'PUT',
    body: patch,
  });
};

export const sendTestNotificationAPI = async (): Promise<{
  ok: boolean;
  sent: number;
  deviceCount: number;
}> => {
  return await callServerAPI('/api/notifications/test', {
    method: 'POST',
  });
};

// ─── Formatting ───
export const formatUptimeAPI = (uptime?: string | null): string => {
  if (!uptime || uptime === '0s' || uptime === '00:00:00' || uptime === 'Offline' || uptime === '—' || uptime === 'N/A') {
    return uptime === 'Offline' ? 'Offline' : '—';
  }

  let totalMins = 0;
  const weekMatch = uptime.match(/(\d+)w/);
  if (weekMatch) totalMins += parseInt(weekMatch[1], 10) * 7 * 24 * 60;
  const dayMatch = uptime.match(/(\d+)d/);
  if (dayMatch) totalMins += parseInt(dayMatch[1], 10) * 24 * 60;

  const timePart = uptime.match(/(\d{1,2}:){1,2}\d{1,2}/);
  if (timePart) {
    const parts = timePart[0].split(':').map((p) => parseInt(p, 10));
    if (parts.length === 3) totalMins += parts[0] * 60 + parts[1];
    else if (parts.length === 2) totalMins += parts[0];
  } else {
    const hourMatch = uptime.match(/(\d+)h/);
    if (hourMatch) totalMins += parseInt(hourMatch[1], 10) * 60;
    const minMatch = uptime.match(/(\d+)m/);
    if (minMatch) totalMins += parseInt(minMatch[1], 10);
  }

  if (totalMins === 0) return '0M';
  const d = Math.floor(totalMins / (24 * 60));
  const h = Math.floor((totalMins % (24 * 60)) / 60);
  const m = totalMins % 60;

  if (d > 0) return `${d}D ${h}H`;
  if (h > 0) return `${h}H ${m}M`;
  return `${m}M`;
};
