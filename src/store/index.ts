import AsyncStorage from '@react-native-async-storage/async-storage';

export interface RouterConfig {
  id?: string;
  name?: string;
  ip: string;
  user: string;
  pass: string;
  wifiName?: string;
  hotspotWifiName?: string;
  cardPrintLabel?: string;
  useCustomHotspotName?: boolean;
  useCustomPrintLabel?: boolean;
  supportName?: string;
  supportPhone?: string;
  timezone?: string;
  owners?: string[];
  owner?: string;
  primary_owner?: string;
  vpnIp?: string;
  useVpn?: boolean;
  isCloudManaged?: boolean;
  wgClientPrivateKey?: string;
  wgClientIp?: string;
  wgServerPublicKey?: string;
  wgEndpointHost?: string;
  wgEndpointPort?: string;
  wgAllowedIps?: string;
  model?: string;
  created_at?: string;
  createdAt?: string;
}

const CONFIG_KEY = '@router_config';
const SAVED_ROUTERS_KEY = '@saved_routers';
const SERVER_URL_KEY = '@server_url';

export const saveConfig = async (config: RouterConfig | null) => {
  try {
    if (!config) {
      await AsyncStorage.removeItem(CONFIG_KEY);
      return;
    }
    await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch (e) {
    console.error('Failed to save config', e);
  }
};

export const loadConfig = async (): Promise<RouterConfig | null> => {
  try {
    const jsonValue = await AsyncStorage.getItem(CONFIG_KEY);
    return jsonValue != null ? JSON.parse(jsonValue) : null;
  } catch (e) {
    console.error('Failed to load config', e);
    return null;
  }
};

export const saveSavedRouters = async (routers: RouterConfig[]) => {
  try {
    await AsyncStorage.setItem(SAVED_ROUTERS_KEY, JSON.stringify(routers));
  } catch (e) {
    console.error('Failed to save routers list', e);
  }
};

export const loadSavedRouters = async (): Promise<RouterConfig[]> => {
  try {
    const jsonValue = await AsyncStorage.getItem(SAVED_ROUTERS_KEY);
    if (jsonValue != null) {
      const parsed = JSON.parse(jsonValue);
      if (!Array.isArray(parsed)) {
        if (typeof parsed === 'object' && parsed !== null && Object.keys(parsed).length > 0) {
          return [parsed as RouterConfig];
        }
        return [];
      }
      return parsed;
    }
    return [];
  } catch (e) {
    console.error('Failed to load routers list', e);
    return [];
  }
};

export const saveServerUrl = async (url: string) => {
  try {
    await AsyncStorage.setItem(SERVER_URL_KEY, url);
  } catch (e) {
    console.error('Failed to save server URL', e);
  }
};

export const loadServerUrl = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(SERVER_URL_KEY);
  } catch (e) {
    console.error('Failed to load server URL', e);
    return null;
  }
};
