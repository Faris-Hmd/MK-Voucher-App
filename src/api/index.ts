import { loadConfig } from '../store';

export let SERVER_URL = 'https://187-127-234-201.nip.io';
export const API_KEY = 'mk-voucher-secret-2026';
export const setServerUrl = (url: string) => {
  SERVER_URL = url;
};

const callServerAPI = async (endpoint: string, options: { method?: string; body?: any } = {}) => {
  const { method = 'GET', body } = options;
  const res = await fetch(`${SERVER_URL}${endpoint}`, {
    method,
    headers: {
      'x-api-key': API_KEY,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`(${res.status}) ${txt.substring(0, 100)}`);
  }
  return await res.json();
};

export const fetchRouterProfilesAPI = async (): Promise<Array<{ id: string; name: string; user: string; pass: string; isCloudManaged: boolean; vpnIp?: string }>> => {
  try {
    return await callServerAPI('/api/routers/profiles');
  } catch (e) {
    return [];
  }
};

export const fetchProfilesAPI = async () => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    return await callServerAPI(`/api/routers/${routerId}/profiles`);
  } catch (e: any) {
    throw new Error(`Failed to fetch profiles: ${e.message}`);
  }
};

export const getProfileNamesAPI = async (): Promise<string[]> => {
  const profiles = await fetchProfilesAPI();
  return profiles.map((p: any) => p.name);
};

export const deleteProfileAPI = async (id: string) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    await callServerAPI(`/api/routers/${routerId}/profiles/remove`, {
      method: 'POST',
      body: { id }
    });
  } catch (e: any) {
    throw new Error(`Failed to delete profile: ${e.message}`);
  }
};

export const renameProfileAPI = async (id: string, newName: string) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    await callServerAPI(`/api/routers/${routerId}/profiles/set`, {
      method: 'POST',
      body: { id, name: newName }
    });
  } catch (e: any) {
    throw new Error(`Failed to rename profile: ${e.message}`);
  }
};

export const createProfileAPI = async (name: string, validity: string, limitMB?: number, isUnlimited?: boolean, printLabel?: string) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    return await callServerAPI(`/api/routers/${routerId}/profiles/add`, {
      method: 'POST',
      body: { name, validity, limitMB, isUnlimited, printLabel }
    });
  } catch (e: any) {
    throw new Error(`Failed to create profile: ${e.message}`);
  }
};

export const createVouchersAPI = async (profile: string, count: number, length: number, comment?: string, limitBytesTotal?: number) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/vouchers`, {
      method: 'POST',
      body: { count, length, profile, comment, limitBytesTotal }
    });
    return data.pins;
  } catch (e: any) {
    throw new Error(`Failed to create vouchers: ${e.message}`);
  }
};

export const deleteVouchersAPI = async (ids: string[]) => {
  if (!ids || ids.length === 0) return;
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    await callServerAPI(`/api/routers/${routerId}/vouchers/delete`, {
      method: 'POST',
      body: { ids }
    });
  } catch (e: any) {
    throw new Error(`Failed to delete vouchers: ${e.message}`);
  }
};

export interface RouterStatusResponse {
  online: boolean;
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

export const fetchRouterStatusAPI = async (): Promise<RouterStatusResponse> => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/status`);
    const online = data.status === 'online';
    if (!online) {
      return { online: false, resources: null, health: null, activeUsers: 0 };
    }

    const r = data.resource || {};
    const resources = {
      'uptime': data.uptime,
      'cpu-load': data.cpuLoad !== null ? String(data.cpuLoad) : '0',
      'free-memory': data.freeMemory !== null ? String(data.freeMemory) : '0',
      'total-memory': data.totalMemory !== null ? String(data.totalMemory) : '1',
      'board-name': data.identity || 'Mikrotik',
      'cpu': r.cpu || 'cpu',
      'cpu-frequency': r['cpu-frequency'] || '0',
      'cpu-count': r['cpu-count'] || '1',
      'total-hdd-space': r['total-hdd-space'] || '1',
      'free-hdd-space': r['free-hdd-space'] || '0',
      'architecture-name': r['architecture-name'] || 'arm',
      'version': r.version || '7.x',
      'build-time': r['build-time'] || '',
      'factory-software': r['factory-software'] || '',
      'bad-blocks': r['bad-blocks'] || '0'
    };

    return {
      online: true,
      resources,
      health: data.health || null,
      activeUsers: data.activeUsers || 0
    };
  } catch (e: any) {
    throw new Error(`Failed to fetch router status: ${e.message}`);
  }
};

export const removeActiveSessionAPI = async (id: string) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    await callServerAPI(`/api/routers/${routerId}/sessions/active/remove`, {
      method: 'POST',
      body: { id }
    });
  } catch (e: any) {
    throw new Error(`Failed to kick user: ${e.message}`);
  }
};


export const formatUptimeAPI = (uptime: string): string => {
  if (!uptime || uptime === '0s' || uptime === '00:00:00' || uptime === 'Offline') return uptime === 'Offline' ? 'Offline' : '0m';

  let totalMins = 0;

  // Weeks
  const weekMatch = uptime.match(/(\d+)w/);
  if (weekMatch) totalMins += parseInt(weekMatch[1]) * 7 * 24 * 60;

  // Days
  const dayMatch = uptime.match(/(\d+)d/);
  if (dayMatch) totalMins += parseInt(dayMatch[1]) * 24 * 60;

  // Time part (HH:MM:SS or MM:SS)
  const timePart = uptime.match(/(\d{1,2}:){1,2}\d{1,2}/);
  if (timePart) {
    const parts = timePart[0].split(':').map(p => parseInt(p));
    if (parts.length === 3) { // HH:MM:SS
      totalMins += parts[0] * 60 + parts[1];
    } else if (parts.length === 2) { // MM:SS
      totalMins += parts[0];
    }
  } else {
    // Check for "5m2s" style
    const minMatch = uptime.match(/(\d+)m/);
    if (minMatch) totalMins += parseInt(minMatch[1]);
    const hourMatch = uptime.match(/(\d+)h/);
    if (hourMatch) totalMins += parseInt(hourMatch[1]) * 60;
  }

  if (totalMins === 0) return '0m';

  const d = Math.floor(totalMins / (24 * 60));
  const h = Math.floor((totalMins % (24 * 60)) / 60);
  const m = totalMins % 60;

  let res = '';
  if (d > 0) res += `${d}d `;
  if (h > 0) res += `${h}h `;
  if (m > 0 || res === '') res += `${m}m`;

  return res.trim();
};

export const fetchNetworkClientsAPI = async () => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    return await callServerAPI(`/api/routers/${routerId}/network-clients`);
  } catch (e: any) {
    throw new Error(`Failed to fetch network clients: ${e.message}`);
  }
};

export const fetchVoucherBatchesAPI = async () => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/vouchers/batches`);
    return data;
  } catch (e: any) {
    throw new Error(`Failed to fetch voucher batches: ${e.message}`);
  }
};

export const fetchVoucherBatchDetailAPI = async (profile: string, comment: string) => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    const data = await callServerAPI(`/api/routers/${routerId}/vouchers/batches/detail?profile=${encodeURIComponent(profile)}&comment=${encodeURIComponent(comment)}`);
    return data;
  } catch (e: any) {
    throw new Error(`Failed to fetch voucher batch details: ${e.message}`);
  }
};

export const provisionRestOfConfigAPI = async (): Promise<{ success: boolean; message: string }> => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    return await callServerAPI(`/api/routers/${routerId}/provision-rest`, {
      method: 'POST'
    });
  } catch (e: any) {
    throw new Error(`Failed to provision router configuration: ${e.message}`);
  }
};


const getAuthHeaders = async (): Promise<Record<string, string>> => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured. Please go to Settings.");

  const auth = btoa(`${config.user}:${config.pass}`);
  return {
    'Authorization': `Basic ${auth}`,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  };
};

const getBaseUrl = async () => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  let ip = (config.useVpn && config.vpnIp) ? config.vpnIp.trim() : config.ip.trim();
  if (!ip.startsWith('http://') && !ip.startsWith('https://')) {
    ip = `http://${ip}`;
  }
  return ip;
};

const callRouterREST = async (path: string, options: RequestInit = {}) => {
  const baseUrl = await getBaseUrl();
  const headers = await getAuthHeaders();

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...headers,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Router REST error (${response.status}): ${text}`);
  }

  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return text;
  }
};

export const executeRouterScriptAPI = async (script: string) => {
  const scriptName = "provisioning_tmp";

  // 1. Try to clean up any existing script with the same name
  try {
    await callRouterREST('/rest/system/script/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numbers: scriptName }),
    });
  } catch (e) {
    // Ignore error if it doesn't exist
  }

  // 2. Add the script
  await callRouterREST('/rest/system/script', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: scriptName,
      source: script,
    }),
  });

  // 3. Run the script
  let runError: any = null;
  try {
    await callRouterREST('/rest/system/script/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: scriptName }),
    });
  } catch (e: any) {
    runError = e;
  }

  // 4. Delete the script (cleanup)
  try {
    await callRouterREST('/rest/system/script/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numbers: scriptName }),
    });
  } catch (e) {
    // Ignore error on cleanup
  }

  if (runError) {
    throw new Error(`Failed to run provisioning script: ${runError.message}`);
  }

  return { success: true };
};

export interface RevenueStatsResponse {
  success: boolean;
  daily: Array<{
    date: string;
    revenue: number;
    vouchers: number;
    profiles: Record<string, { revenue: number; vouchers: number }>;
  }>;
  profilesSummary: Record<string, { revenue: number; vouchers: number }>;
  totalRevenue: number;
  totalVouchers: number;
}

export const fetchRevenueStatsAPI = async (grouping: 'week' | 'month' = 'week'): Promise<RevenueStatsResponse> => {
  const config = await loadConfig();
  if (!config) throw new Error("Router not configured.");

  const routerId = config.id || 'ROUTER_01';
  try {
    return await callServerAPI(`/api/routers/${routerId}/revenue-stats?grouping=${grouping}`);
  } catch (e: any) {
    throw new Error(`Failed to fetch revenue stats: ${e.message}`);
  }
};
