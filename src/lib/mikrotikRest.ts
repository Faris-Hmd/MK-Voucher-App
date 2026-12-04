import {
  isRouterApiAvailable,
  probeRouterApiAsync,
  routerApiExecAsync,
} from '../../modules/mikrotik-lan';

export type MikrotikErrorCode =
  | 'UNREACHABLE'
  | 'UNAUTHORIZED'
  | 'ROS_V6_UNSUPPORTED'
  | 'SCRIPT_FAILED'
  | 'HTTP_ERROR';

export class MikrotikRestError extends Error {
  code: MikrotikErrorCode;
  status?: number;

  constructor(code: MikrotikErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'MikrotikRestError';
    this.code = code;
    this.status = status;
  }
}

export interface MikrotikDeviceInfo {
  ip: string;
  identity: string;
  boardName: string;
  version: string;
  majorVersion: number;
  architecture: string;
  uptime: string;
  mappedModel: string;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';

function encodeUtf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if ((code & 0xfc00) === 0xd800 && i + 1 < input.length) {
      const next = input.charCodeAt(++i);
      const cp = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

export function toBase64(input: string): string {
  const bytes = encodeUtf8Bytes(input);
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const hasB2 = i + 1 < bytes.length;
    const hasB3 = i + 2 < bytes.length;
    const b2 = hasB2 ? bytes[i + 1] : 0;
    const b3 = hasB3 ? bytes[i + 2] : 0;

    const enc1 = b1 >> 2;
    const enc2 = ((b1 & 3) << 4) | (b2 >> 4);
    const enc3 = hasB2 ? ((b2 & 15) << 2) | (b3 >> 6) : 64;
    const enc4 = hasB3 ? b3 & 63 : 64;

    output +=
      BASE64_CHARS.charAt(enc1) +
      BASE64_CHARS.charAt(enc2) +
      BASE64_CHARS.charAt(enc3) +
      BASE64_CHARS.charAt(enc4);
  }
  return output;
}

export function mapBoardToModelId(boardName?: string | null): string {
  const b = (boardName || '').toLowerCase();
  if (b.includes('ax3') || b.includes('ax^3') || b.includes('ax³') || b.includes('c53uig')) {
    return 'hap-ax3';
  }
  if (b.includes('ax2') || b.includes('ax^2') || b.includes('ax²') || b.includes('c52ig')) {
    return 'hap-ax2';
  }
  if (b.includes('ac2') || b.includes('ac^2') || b.includes('ac²') || b.includes('rbd52')) {
    return 'hap-ac2';
  }
  if (b.includes('l009')) {
    return 'l009';
  }
  if (b.includes('chr') || b.includes('x86')) {
    return 'chr';
  }
  return 'other';
}

export function parseMajorRosVersion(version?: string | null): number {
  if (!version) return 0;
  const match = String(version).trim().match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function buildAuthHeader(username: string, password: string): string {
  return `Basic ${toBase64(`${username}:${password}`)}`;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new MikrotikRestError(
        'UNREACHABLE',
        'Connection timed out. Make sure your phone is connected to the MikroTik Wi-Fi or LAN (ether2).'
      );
    }
    throw new MikrotikRestError(
      'UNREACHABLE',
      'Cannot reach the router IP. Ensure your phone is on the router LAN (Wi-Fi or AP on ether2).'
    );
  } finally {
    clearTimeout(timer);
  }
}

function normalizeHost(ip: string): string {
  return ip.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
}

function isAuthApiError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'AUTH_FAILED' ||
    msg.includes('invalid user name or password') ||
    msg.includes('cannot log in') ||
    msg.includes('login failure')
  );
}

/**
 * Lightweight probe to check if an IP has RouterOS API (port 8728) or REST API (port 80) listening.
 */
export async function probeRouterOsRest(ip: string, timeoutMs = 2200): Promise<boolean> {
  const host = normalizeHost(ip);
  if (!host) return false;

  // Prefer native RouterOS API TCP probe (port 8728) — works on all v7 versions and behind Hotspot
  if (isRouterApiAvailable) {
    const apiOpen = await probeRouterApiAsync(host, 8728, timeoutMs).catch(() => false);
    if (apiOpen) return true;
  }

  try {
    const res = await fetchWithTimeout(
      `http://${host}/rest/system/resource`,
      { method: 'GET' },
      timeoutMs
    );
    if (res.status === 200) return true;
    if (res.status === 401) {
      const wwwAuth = (res.headers.get('www-authenticate') || '').toLowerCase();
      return wwwAuth.includes('basic') || wwwAuth.includes('mikrotik') || res.status === 401;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Authenticate against MikroTik RouterOS (Native API on port 8728 first, HTTP REST fallback)
 * and verify RouterOS >= 7.
 */
export async function testMikrotikConnection(
  ip: string,
  username: string,
  password: string
): Promise<MikrotikDeviceInfo> {
  const host = normalizeHost(ip);
  if (!host) {
    throw new MikrotikRestError('UNREACHABLE', 'Please enter a valid router IP address.');
  }

  // 1. Try Native RouterOS API on TCP port 8728 (enabled by default on all MikroTik routers,
  //    works on RouterOS v7.0-v7.8 where HTTP /rest returns 404 AND when Hotspot runs on port 80)
  if (isRouterApiAvailable) {
    try {
      const results = await routerApiExecAsync(
        host,
        username,
        password,
        [['/system/resource/print'], ['/system/identity/print']],
        8728,
        7000
      );
      const resource = results[0]?.rows?.[0] || {};
      const identityRow = results[1]?.rows?.[0] || {};

      const version = String(resource.version || '');
      const majorVersion = parseMajorRosVersion(version);
      if (majorVersion > 0 && majorVersion < 7) {
        throw new MikrotikRestError(
          'ROS_V6_UNSUPPORTED',
          `Detected RouterOS v${majorVersion} (${version}). Direct provisioning requires RouterOS v7 or newer.`
        );
      }

      const boardName = String(resource['board-name'] || resource.platform || 'MikroTik');
      const identity = String(identityRow.name || 'MikroTik');

      return {
        ip: host,
        identity,
        boardName,
        version,
        majorVersion: majorVersion || 7,
        architecture: String(resource['architecture-name'] || ''),
        uptime: String(resource.uptime || ''),
        mappedModel: mapBoardToModelId(boardName),
      };
    } catch (err: any) {
      if (err instanceof MikrotikRestError) throw err;
      if (isAuthApiError(err)) {
        throw new MikrotikRestError(
          'UNAUTHORIZED',
          'Invalid username or password. Check the password on the back of your MikroTik.',
          401
        );
      }
      // Otherwise fall through to HTTP REST API (e.g., if port 8728 is disabled on this router)
    }
  }

  // 2. Fallback: HTTP REST API on port 80 (RouterOS v7.9+ with www service)
  const headers: Record<string, string> = {
    Authorization: buildAuthHeader(username, password),
    Accept: 'application/json',
  };

  const res = await fetchWithTimeout(`http://${host}/rest/system/resource`, {
    method: 'GET',
    headers,
  });

  if (res.status === 401) {
    throw new MikrotikRestError(
      'UNAUTHORIZED',
      'Invalid username or password. Check the sticker password on the back of your MikroTik.',
      401
    );
  }

  if (res.status === 404) {
    throw new MikrotikRestError(
      'ROS_V6_UNSUPPORTED',
      isRouterApiAvailable
        ? 'Could not connect via RouterOS API (port 8728) or REST API. Make sure the router is running RouterOS v7+ with the api or www service enabled.'
        : 'RouterOS HTTP REST API returned 404. Rebuild the app with native RouterOS API (port 8728) support or upgrade router to RouterOS v7.9+.',
      404
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new MikrotikRestError(
      'HTTP_ERROR',
      `Router responded with HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
      res.status
    );
  }

  let resource: any = {};
  try {
    resource = await res.json();
  } catch {
    throw new MikrotikRestError(
      'ROS_V6_UNSUPPORTED',
      'Unexpected response from router. Please ensure this device is running RouterOS v7+.'
    );
  }

  const version = String(resource?.version || '');
  const majorVersion = parseMajorRosVersion(version);
  if (majorVersion > 0 && majorVersion < 7) {
    throw new MikrotikRestError(
      'ROS_V6_UNSUPPORTED',
      `Detected RouterOS v${majorVersion} (${version}). Direct provisioning requires RouterOS v7 or newer.`
    );
  }

  const boardName = String(resource?.['board-name'] || resource?.platform || 'MikroTik');
  let identity = 'MikroTik';

  try {
    const idRes = await fetchWithTimeout(
      `http://${host}/rest/system/identity`,
      { method: 'GET', headers },
      4000
    );
    if (idRes.ok) {
      const idJson = await idRes.json();
      if (idJson?.name) identity = String(idJson.name);
    }
  } catch {
    // Non-fatal
  }

  return {
    ip: host,
    identity,
    boardName,
    version,
    majorVersion: majorVersion || 7,
    architecture: String(resource?.['architecture-name'] || ''),
    uptime: String(resource?.uptime || ''),
    mappedModel: mapBoardToModelId(boardName),
  };
}

/**
 * Checks whether the MikroTik itself can reach the internet (e.g. Starlink plugged into ether1).
 */
export async function checkRouterHasInternet(
  ip: string,
  username: string,
  password: string
): Promise<boolean> {
  const host = normalizeHost(ip);

  if (isRouterApiAvailable) {
    try {
      const results = await routerApiExecAsync(
        host,
        username,
        password,
        [['/ping', '=address=1.1.1.1', '=count=2']],
        8728,
        7000
      );
      const rows = results[0]?.rows || [];
      return rows.some((entry) => Number(entry.received || 0) > 0 || Boolean(entry.time));
    } catch {
      // Fall through to HTTP REST
    }
  }

  const headers: Record<string, string> = {
    Authorization: buildAuthHeader(username, password),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  try {
    const res = await fetchWithTimeout(
      `http://${host}/rest/ping`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ address: '1.1.1.1', count: '2' }),
      },
      6000
    );
    if (!res.ok) return false;
    const data = await res.json();
    if (Array.isArray(data)) {
      return data.some((entry: any) => Number(entry?.received || 0) > 0 || Boolean(entry?.time));
    }
    return false;
  } catch {
    return false;
  }
}

const SCRIPT_NAME = 'mikman-provision';

/**
 * Uploads the WireGuard provisioning script to `/system/script` and executes it on RouterOS v7.
 * Prefers Native RouterOS API (port 8728) and falls back to HTTP REST (port 80).
 */
export async function uploadAndRunProvisionScript(params: {
  ip: string;
  currentUser: string;
  currentPassword: string;
  newUser: string;
  newPassword: string;
  script: string;
}): Promise<void> {
  const host = normalizeHost(params.ip);

  if (isRouterApiAvailable) {
    let shouldFallbackToRest = false;
    let reachedUploadOrRun = false;
    let createdId: string | null = null;
    try {
      // 1. Find any leftover temporary mikman-provision script
      const existingRes = await routerApiExecAsync(
        host,
        params.currentUser,
        params.currentPassword,
        [['/system/script/print', `?name=${SCRIPT_NAME}`]],
        8728,
        7000
      );
      const existingIds = (existingRes[0]?.rows || [])
        .map((r) => r['.id'])
        .filter((id): id is string => Boolean(id));

      // 2. Remove leftovers + add fresh script
      reachedUploadOrRun = true;
      const setupCommands: string[][] = existingIds.map((id) => [
        '/system/script/remove',
        `=.id=${id}`,
      ]);
      setupCommands.push([
        '/system/script/add',
        `=name=${SCRIPT_NAME}`,
        `=source=${params.script}`,
        '=policy=ftp,reboot,read,write,policy,test,password,sniff,sensitive,romon',
        '=dont-require-permissions=yes',
      ]);

      const addResults = await routerApiExecAsync(
        host,
        params.currentUser,
        params.currentPassword,
        setupCommands,
        8728,
        12000
      );
      createdId = addResults[addResults.length - 1]?.ret || SCRIPT_NAME;

      // 3. Execute the provisioning script
      await routerApiExecAsync(
        host,
        params.currentUser,
        params.currentPassword,
        [['/system/script/run', `=.id=${createdId}`]],
        8728,
        20000
      );

      return;
    } catch (err: any) {
      if (isAuthApiError(err)) {
        throw new MikrotikRestError(
          'UNAUTHORIZED',
          'Authentication failed while uploading script. Please check the router password.',
          401
        );
      }
      const code = String(err?.code || '').toUpperCase();
      if (
        !reachedUploadOrRun &&
        (code === 'UNREACHABLE' || String(err?.message || '').includes('NATIVE_API_UNAVAILABLE'))
      ) {
        shouldFallbackToRest = true;
      } else {
        throw new MikrotikRestError(
          'SCRIPT_FAILED',
          err?.message || 'Failed to apply provisioning script via RouterOS API.'
        );
      }
    } finally {
      if (createdId) {
        // Best-effort cleanup trying new credentials first, then current credentials
        const removeCmd = [['/system/script/remove', `=.id=${createdId}`]];
        await routerApiExecAsync(host, params.newUser, params.newPassword, removeCmd, 8728, 5000)
          .catch(() =>
            routerApiExecAsync(
              host,
              params.currentUser,
              params.currentPassword,
              removeCmd,
              8728,
              5000
            )
          )
          .catch(() => {});
      }
    }

    if (!shouldFallbackToRest) return;
  }

  // Fallback: HTTP REST API on port 80
  const currentHeaders: Record<string, string> = {
    Authorization: buildAuthHeader(params.currentUser, params.currentPassword),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  // 1. Remove any leftover temporary mikman-provision script
  try {
    const existingRes = await fetchWithTimeout(
      `http://${host}/rest/system/script?name=${encodeURIComponent(SCRIPT_NAME)}`,
      { method: 'GET', headers: currentHeaders },
      5000
    );
    if (existingRes.ok) {
      const list = await existingRes.json();
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item?.['.id']) {
            await fetchWithTimeout(
              `http://${host}/rest/system/script/${encodeURIComponent(item['.id'])}`,
              { method: 'DELETE', headers: currentHeaders },
              4000
            ).catch(() => {});
          }
        }
      }
    }
  } catch {
    // Continue to creation
  }

  // 2. Upload script via PUT /rest/system/script
  const createRes = await fetchWithTimeout(
    `http://${host}/rest/system/script`,
    {
      method: 'PUT',
      headers: currentHeaders,
      body: JSON.stringify({
        name: SCRIPT_NAME,
        source: params.script,
        policy: 'ftp,reboot,read,write,policy,test,password,sniff,sensitive,romon',
        'dont-require-permissions': 'yes',
      }),
    },
    10000
  );

  if (createRes.status === 401) {
    throw new MikrotikRestError(
      'UNAUTHORIZED',
      'Authentication failed while uploading script. Please check the router password.',
      401
    );
  }

  if (!createRes.ok) {
    const body = await createRes.text().catch(() => '');
    throw new MikrotikRestError(
      'SCRIPT_FAILED',
      `Failed to upload provisioning script (HTTP ${createRes.status})${body ? `: ${body.slice(0, 160)}` : ''}`,
      createRes.status
    );
  }

  let createdId = SCRIPT_NAME;
  try {
    const created = await createRes.json();
    if (created?.['.id']) {
      createdId = String(created['.id']);
    }
  } catch {
    // Fallback to script name
  }

  // 3. Execute script via POST /rest/system/script/run & always attempt cleanup
  try {
    const runRes = await fetchWithTimeout(
      `http://${host}/rest/system/script/run`,
      {
        method: 'POST',
        headers: currentHeaders,
        body: JSON.stringify({ '.id': createdId }),
      },
      15000
    );

    if (!runRes.ok) {
      const body = await runRes.text().catch(() => '');
      throw new MikrotikRestError(
        'SCRIPT_FAILED',
        `Failed to execute provisioning script (HTTP ${runRes.status})${body ? `: ${body.slice(0, 160)}` : ''}`,
        runRes.status
      );
    }
  } finally {
    const cleanupUrl = `http://${host}/rest/system/script/${encodeURIComponent(createdId)}`;
    const newCredHeaders: Record<string, string> = {
      Authorization: buildAuthHeader(params.newUser, params.newPassword),
      Accept: 'application/json',
    };
    try {
      const delRes = await fetchWithTimeout(
        cleanupUrl,
        { method: 'DELETE', headers: newCredHeaders },
        4000
      );
      if (!delRes.ok) {
        await fetchWithTimeout(cleanupUrl, { method: 'DELETE', headers: currentHeaders }, 4000).catch(
          () => {}
        );
      }
    } catch {
      await fetchWithTimeout(cleanupUrl, { method: 'DELETE', headers: currentHeaders }, 4000).catch(
        () => {}
      );
    }
  }
}

export interface ParsedStickerData {
  password?: string;
  wifiPassword?: string;
  wifiSsid?: string;
  mac?: string;
  serial?: string;
  candidates: string[];
  rawLines: string[];
}

/**
 * Parses MikroTik Wi-Fi QR payloads (WIFI:S:MikroTik-XXXX;T:WPA;P:XXXXXXXX;;)
 */
export function parseWifiQrCode(raw: string): { ssid?: string; password?: string } | null {
  if (!raw || !raw.toUpperCase().startsWith('WIFI:')) return null;
  const unescape = (val: string) => val.replace(/\\([;:,\\])/g, '$1').trim();
  const ssidMatch = raw.match(/(?:^WIFI:|;)S:((?:\\.|[^;])*)(?:;|$)/i);
  const passMatch = raw.match(/(?:^WIFI:|;)P:((?:\\.|[^;])*)(?:;|$)/i);
  const ssid = ssidMatch?.[1] ? unescape(ssidMatch[1]) || undefined : undefined;
  const password = passMatch?.[1] ? unescape(passMatch[1]) || undefined : undefined;
  if (!ssid && !password) return null;
  return { ssid, password };
}

/**
 * Parses OCR lines from a MikroTik router back sticker to find the default Password, WiFi key, MAC, and S/N.
 */
export function parseMikrotikStickerText(lines: string[], fullText = ''): ParsedStickerData {
  const cleanedLines = lines.map((l) => l.trim()).filter(Boolean);
  const combined = fullText || cleanedLines.join('\n');

  let password: string | undefined;
  let wifiPassword: string | undefined;
  let wifiSsid: string | undefined;
  let mac: string | undefined;
  let serial: string | undefined;
  const candidates: string[] = [];

  const addCandidate = (val?: string) => {
    const v = (val || '').trim();
    if (v.length >= 4 && v.length <= 32 && !candidates.includes(v)) {
      candidates.push(v);
    }
  };

  for (let i = 0; i < cleanedLines.length; i++) {
    const line = cleanedLines[i];
    const nextLine = cleanedLines[i + 1] || '';

    // Admin Password patterns: "Password: XXXXXXXX", "Pass: XXXXXXXX", "PWD: XXXXXXXX", "RouterOS password: ..."
    const passInline = line.match(/(?:^|\b)(?:password|passwd|pass|pwd)\s*[:=\-]?\s*([A-Za-z0-9!@#$%^&*_\-+=.?]{4,32})/i);
    if (passInline && !/wifi|wlan|wpa|key/i.test(line.slice(0, passInline.index || 0))) {
      const val = passInline[1].trim();
      if (!/^(is|for|wifi|wpa|key|admin)$/i.test(val)) {
        if (!password) password = val;
        addCandidate(val);
      }
    } else if (/^(?:password|passwd|pass|pwd)\s*[:=\-]?$/i.test(line) && nextLine) {
      const nextToken = nextLine.split(/\s+/)[0];
      if (nextToken && nextToken.length >= 4 && nextToken.length <= 32) {
        if (!password) password = nextToken;
        addCandidate(nextToken);
      }
    }

    // WiFi password / key patterns: "WiFi password: ...", "WiFi key: ...", "WPA: ..."
    const wifiPassMatch = line.match(/(?:wi-?fi\s*(?:pass(?:word)?|key)|wpa\d?\s*(?:key|pass(?:word)?)?|wireless\s*key)\s*[:=\-]?\s*([A-Za-z0-9!@#$%^&*_\-+=.?]{6,32})/i);
    if (wifiPassMatch) {
      const val = wifiPassMatch[1].trim();
      if (!wifiPassword) wifiPassword = val;
      addCandidate(val);
    }

    // SSID pattern: "MikroTik-XXXXXX"
    const ssidMatch = line.match(/\b(MikroTik-[A-Za-z0-9_-]{3,20})\b/i);
    if (ssidMatch && !wifiSsid) {
      wifiSsid = ssidMatch[1];
    }

    // MAC address
    const macMatch = line.match(/([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}/);
    if (macMatch && !mac) {
      mac = macMatch[0].toUpperCase().replace(/-/g, ':');
    }

    // Serial number
    const snMatch = line.match(/(?:s\/?n|serial)\s*[:=\-]?\s*([A-Za-z0-9]{8,20})/i);
    if (snMatch && !serial) {
      serial = snMatch[1];
    }
  }

  // Also check if any isolated high-entropy alphanumeric token (8-12 chars with mixed letters & digits) looks like a MikroTik factory password
  const tokenRegex = /\b([A-Za-z0-9]{8,14})\b/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(combined)) !== null) {
    const token = m[1];
    const hasLetter = /[A-Za-z]/.test(token);
    const hasDigit = /\d/.test(token);
    const isHexMac = /^[0-9A-Fa-f]{12}$/.test(token);
    const isSerial = serial && token.toLowerCase() === serial.toLowerCase();
    const isModel = /^(rb\d+|l009|hap|crs\d+|ccr\d+|c52ig|c53uig)/i.test(token);
    if (hasLetter && hasDigit && !isHexMac && !isSerial && !isModel) {
      addCandidate(token);
    }
  }

  // If no explicit "Password:" label matched, fallback to WiFi password (many MikroTiks share it)
  if (!password && wifiPassword) {
    password = wifiPassword;
  }

  return {
    password,
    wifiPassword,
    wifiSsid,
    mac,
    serial,
    candidates: candidates.slice(0, 6),
    rawLines: cleanedLines,
  };
}
