import { requireOptionalNativeModule } from 'expo';

export interface DiscoveredRouter {
  ip: string;
  mac: string;
  identity: string;
  version: string;
  platform: string;
  board: string;
  softwareId: string;
  interfaceName: string;
  uptime: number | null;
  source: 'mndp' | 'gateway' | 'manual';
}

export interface LanInfo {
  gatewayIp: string;
  localIp: string;
  transport: 'wifi' | 'ethernet' | 'none';
}

export interface OcrResult {
  fullText: string;
  lines: string[];
}

export interface RouterApiCommandResult {
  rows: Array<Record<string, string>>;
  ret?: string | null;
}

interface MikrotikLanNativeModule {
  discoverRoutersAsync(durationMs: number): Promise<DiscoveredRouter[]>;
  getLanInfoAsync(): Promise<LanInfo>;
  bindToLanNetworkAsync(): Promise<boolean>;
  unbindNetworkAsync(): Promise<boolean>;
  recognizeTextAsync(imageUri: string): Promise<OcrResult>;
  probeRouterApiAsync?: (ip: string, port: number, timeoutMs: number) => Promise<boolean>;
  routerApiExecAsync?: (
    ip: string,
    port: number,
    username: string,
    password: string,
    commands: string[][],
    timeoutMs: number
  ) => Promise<RouterApiCommandResult[]>;
}

const NativeMikrotikLan = requireOptionalNativeModule<MikrotikLanNativeModule>('MikrotikLan');

export const isMikrotikLanAvailable = Boolean(NativeMikrotikLan);
export const isRouterApiAvailable = Boolean(NativeMikrotikLan?.routerApiExecAsync);

export async function discoverRoutersAsync(durationMs = 3500): Promise<DiscoveredRouter[]> {
  if (!NativeMikrotikLan) return [];
  return NativeMikrotikLan.discoverRoutersAsync(durationMs);
}

export async function getLanInfoAsync(): Promise<LanInfo> {
  if (!NativeMikrotikLan) {
    return { gatewayIp: '', localIp: '', transport: 'none' };
  }
  return NativeMikrotikLan.getLanInfoAsync();
}

export async function bindToLanNetworkAsync(): Promise<boolean> {
  if (!NativeMikrotikLan) return false;
  return NativeMikrotikLan.bindToLanNetworkAsync();
}

export async function unbindNetworkAsync(): Promise<boolean> {
  if (!NativeMikrotikLan) return false;
  return NativeMikrotikLan.unbindNetworkAsync();
}

export async function recognizeTextAsync(imageUri: string): Promise<OcrResult> {
  if (!NativeMikrotikLan) {
    throw new Error('Native OCR module is unavailable. Please rebuild the Android app.');
  }
  return NativeMikrotikLan.recognizeTextAsync(imageUri);
}

export async function probeRouterApiAsync(
  ip: string,
  port = 8728,
  timeoutMs = 2000
): Promise<boolean> {
  if (!NativeMikrotikLan?.probeRouterApiAsync) return false;
  return NativeMikrotikLan.probeRouterApiAsync(ip, port, timeoutMs);
}

export async function routerApiExecAsync(
  ip: string,
  username: string,
  password: string,
  commands: string[][],
  port = 8728,
  timeoutMs = 10000
): Promise<RouterApiCommandResult[]> {
  if (!NativeMikrotikLan?.routerApiExecAsync) {
    throw new Error('NATIVE_API_UNAVAILABLE');
  }
  return NativeMikrotikLan.routerApiExecAsync(ip, port, username, password, commands, timeoutMs);
}
