import React, { useState, useEffect, useRef, useCallback } from 'react';
import { requireOptionalNativeModule } from 'expo';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  TouchableOpacity,
  Text,
  StyleSheet,
  Modal,
  ActivityIndicator,
  ScrollView,
  Alert,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import PagerView from 'react-native-pager-view';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import type { User as SupabaseUser } from '@supabase/supabase-js';

import { ThemeProvider, useTheme } from './src/ThemeContext';
import { darkColors, fontSizes } from './src/theme';
import {
  fetchRouterStatusAPI,
  fetchRouterProfilesWithUserAPI,
  registerUserAPI,
  setSupabaseIdToken,
  RouterStatusResponse,
  formatUptimeAPI,
  setServerUrl,
  UserData,
} from './src/api';
import {
  saveConfig,
  saveSavedRouters,
  loadSavedRouters,
  loadServerUrl,
  RouterConfig,
} from './src/store';
import { supabase } from './src/lib/supabase';
import { cleanDisplayName, getRouterAsset } from './src/lib/helpers';

import BrandLogo from './src/components/BrandLogo';
import DashboardScreen, { RouterTabKey } from './src/screens/DashboardScreen';
import VouchersScreen from './src/screens/VouchersScreen';
import VoucherProfilesScreen from './src/screens/VoucherProfilesScreen';
import RevenueScreen from './src/screens/RevenueScreen';
import UsersScreen from './src/screens/UsersScreen';
import RouterSettingsScreen from './src/screens/RouterSettingsScreen';
import DevicesScreen from './src/screens/DevicesScreen';
import AccountScreen from './src/screens/AccountScreen';
import LoginScreen from './src/screens/LoginScreen';
import PendingScreen from './src/screens/PendingScreen';
import RouterSelectionScreen from './src/screens/RouterSelectionScreen';

try {
  const DevMenuPreferences = requireOptionalNativeModule('DevMenuPreferences');
  DevMenuPreferences?.setPreferencesAsync({
    showFloatingActionButton: false,
  });
} catch {}

const TABS: Array<{ key: RouterTabKey; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: 'home', label: 'Home', icon: 'grid-outline' },
  { key: 'vouchers', label: 'Vouchers', icon: 'ticket-outline' },
  { key: 'profiles', label: 'Profiles', icon: 'layers-outline' },
  { key: 'revenue', label: 'Revenue', icon: 'trending-up-outline' },
  { key: 'users', label: 'Users', icon: 'people-outline' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline' },
];

const TAB_TITLES: Record<RouterTabKey, string> = {
  home: 'Home',
  vouchers: 'Vouchers',
  profiles: 'Profiles',
  revenue: 'Revenue',
  users: 'Users',
  settings: 'Settings',
};

interface UserContextType {
  userData: UserData | null;
  userEmail: string | null;
}

const UserContext = React.createContext<UserContextType>({ userData: null, userEmail: null });
export const useUser = () => React.useContext(UserContext);

function AppInner() {
  const { userData, userEmail } = useUser();
  const { mode, colors, toggleTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const pagerRef = useRef<PagerView>(null);

  const [activeTab, setActiveTab] = useState<RouterTabKey>('home');
  const [overlayPage, setOverlayPage] = useState<'none' | 'account' | 'devices'>('none');
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const [isRouterConnected, setIsRouterConnected] = useState(false);
  const [activeRouter, setActiveRouter] = useState<RouterConfig | null>(null);
  const [savedRouters, setSavedRouters] = useState<RouterConfig[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [routerStatus, setRouterStatus] = useState<RouterStatusResponse | null>(null);

  useEffect(() => {
    (async () => {
      const localRouters = await loadSavedRouters();
      setSavedRouters(localRouters);

      const savedServerUrl = await loadServerUrl();
      if (savedServerUrl && !savedServerUrl.includes('187.127.234.201') && !savedServerUrl.includes('nip.io')) {
        setServerUrl(savedServerUrl);
      }

      try {
        const { profiles } = await fetchRouterProfilesWithUserAPI();
        if (profiles && profiles.length > 0) {
          setSavedRouters(profiles);
          await saveSavedRouters(profiles);
        }
      } catch (err) {
        console.warn('Failed to fetch saved routers:', err);
      }

      setIsInitialLoading(false);
    })();
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!activeRouter) return;
    try {
      const data = await fetchRouterStatusAPI(activeRouter.id);
      setRouterStatus(data);
    } catch {
      setRouterStatus({ online: false, status: 'offline', resources: null, health: null, activeUsers: 0 });
    }
  }, [activeRouter]);

  useEffect(() => {
    if (!isRouterConnected || !activeRouter) return;
    refreshStatus();
    const interval = setInterval(refreshStatus, 20000);
    return () => clearInterval(interval);
  }, [isRouterConnected, activeRouter, refreshStatus]);

  const updateSavedRouters = async (routers: RouterConfig[]) => {
    setSavedRouters(routers);
    await saveSavedRouters(routers);
  };

  const connectRouter = async (router: RouterConfig, useVpn: boolean): Promise<boolean> => {
    const targetConfig = { ...router, useVpn, isCloudManaged: true };
    await saveConfig(targetConfig);
    setActiveRouter(targetConfig);
    setRouterStatus(null);
    setOverlayPage('none');
    setActiveTab('home');
    setIsRouterConnected(true);

    try {
      const data = await fetchRouterStatusAPI(targetConfig.id);
      setRouterStatus(data);
    } catch {
      setRouterStatus({ online: false, status: 'offline', resources: null, health: null, activeUsers: 0 });
    }

    return true;
  };

  const disconnectRouter = async () => {
    await saveConfig(null);
    setActiveRouter(null);
    setRouterStatus(null);
    setIsRouterConnected(false);
    setOverlayPage('none');
  };

  const handleNavigateTab = (tab: RouterTabKey) => {
    setOverlayPage('none');
    setActiveTab(tab);
    const idx = TABS.findIndex((t) => t.key === tab);
    if (idx >= 0) pagerRef.current?.setPage(idx);
  };

  const handleSignOut = () => {
    setMenuOpen(false);
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await GoogleSignin.signOut().catch(() => {});
            await supabase.auth.signOut();
          } catch {}
        },
      },
    ]);
  };

  const headerSubtitle =
    overlayPage === 'account'
      ? 'Account'
      : overlayPage === 'devices'
      ? 'Devices'
      : !isRouterConnected
      ? 'Home'
      : TAB_TITLES[activeTab];

  const userInitial = (userData?.name || userEmail || 'U').charAt(0).toUpperCase();
  const isOnline = Boolean(routerStatus?.online || routerStatus?.status === 'online');
  const routerDisplayName = cleanDisplayName(activeRouter?.name || activeRouter?.wifiName, 'MikroTik');

  if (isInitialLoading) {
    return (
      <View style={[local.centered, { backgroundColor: colors.background }]}>
        <BrandLogo size={54} iconSize={28} />
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 18 }} />
        <Text style={{ color: colors.textMuted, fontSize: fontSizes.xs, marginTop: 10 }}>Loading routers...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />

      {/* ─── Global Top Header (matches mikman-app Header.tsx) ─── */}
      <View
        style={[
          local.appHeader,
          { backgroundColor: colors.headerBg, borderBottomColor: colors.glassBorder },
        ]}
      >
        <View style={local.headerLeft}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={local.headerIconBtn}>
            <Ionicons name="menu" size={22} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity onPress={disconnectRouter} activeOpacity={0.75}>
            <BrandLogo size={32} iconSize={17} showText textTitle="MIKMAN" subtitle={headerSubtitle} />
          </TouchableOpacity>
        </View>

        <View style={local.headerRight}>
          <TouchableOpacity onPress={toggleTheme} style={local.headerIconBtn}>
            <Ionicons
              name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={colors.primaryText}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setOverlayPage(overlayPage === 'account' ? 'none' : 'account')}
            style={[local.avatarBtn, { backgroundColor: colors.primaryBgSubtle }]}
          >
            <Text style={{ color: colors.primaryText, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false}}>
              {userInitial}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ─── Router Status & Switcher Sub-Header (matches RouterStatusHeader.tsx) ─── */}
      {isRouterConnected && overlayPage !== 'account' ? (
        <View
          style={[
            local.statusHeader,
            { backgroundColor: colors.cardBg, borderBottomColor: colors.glassBorder },
          ]}
        >
          <TouchableOpacity
            onPress={() => setSwitcherOpen(true)}
            activeOpacity={0.75}
            style={[
              local.switcherBtn,
              { backgroundColor: colors.primaryBgSubtle, borderColor: 'transparent' },
            ]}
          >
            <Image source={getRouterAsset(activeRouter)!} style={{ width: 16, height: 16 }} resizeMode="contain" />
            <Text style={[local.switcherText, { color: colors.foreground }]} numberOfLines={1}>
              {routerDisplayName}
            </Text>
            <View
              style={[
                local.statusDot,
                { backgroundColor: routerStatus == null ? colors.warning : isOnline ? colors.success : colors.danger },
              ]}
            />
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={local.telemetryStrip}
          >
            {isOnline && routerStatus ? (
              <>
                <View style={local.telemetryItem}>
                  <Ionicons name="people-outline" size={11} color={colors.primaryText} />
                  <Text style={[local.telemetryText, { color: colors.foreground }]}>
                    {routerStatus.activeUsers ?? 0}
                  </Text>
                </View>
                {routerStatus.cpuLoad != null ? (
                  <View style={local.telemetryItem}>
                    <Ionicons name="hardware-chip-outline" size={11} color={colors.warningText} />
                    <Text style={[local.telemetryText, { color: colors.foreground }]}>
                      {routerStatus.cpuLoad}%
                    </Text>
                  </View>
                ) : null}
                {routerStatus.uptime ? (
                  <View style={local.telemetryItem}>
                    <Ionicons name="time-outline" size={11} color={colors.successText} />
                    <Text style={[local.telemetryText, { color: colors.foreground }]}>
                      {formatUptimeAPI(routerStatus.uptime)}
                    </Text>
                  </View>
                ) : null}
                {routerStatus.temperature != null ? (
                  <View style={local.telemetryItem}>
                    <Ionicons name="thermometer-outline" size={11} color={colors.dangerText} />
                    <Text style={[local.telemetryText, { color: colors.foreground }]}>
                      {routerStatus.temperature}°C
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={{ fontSize: fontSizes['3xs'], fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, color: colors.textMuted }}>
                {routerStatus == null ? 'Connecting...' : 'Offline'}
              </Text>
            )}
          </ScrollView>
        </View>
      ) : null}

      {/* ─── Main Viewport ─── */}
      <View style={{ flex: 1 }}>
        {overlayPage === 'account' ? (
          <AccountScreen
            userEmail={userEmail}
            userData={userData}
            onBack={() => setOverlayPage('none')}
          />
        ) : overlayPage === 'devices' && isRouterConnected ? (
          <DevicesScreen
            key={activeRouter?.id || activeRouter?.name || 'devices'}
            onBack={() => setOverlayPage('none')}
          />
        ) : !isRouterConnected ? (
          <RouterSelectionScreen
            userEmail={userEmail || userData?.email || undefined}
            userData={userData}
            savedRouters={savedRouters}
            onUpdateSavedRouters={updateSavedRouters}
            onConnectRouter={connectRouter}
            onOpenAccount={() => setOverlayPage('account')}
          />
        ) : (
          <PagerView
            key={activeRouter?.id || activeRouter?.name || 'router'}
            ref={pagerRef}
            style={{ flex: 1 }}
            initialPage={0}
            onPageSelected={(e) => setActiveTab(TABS[e.nativeEvent.position].key)}
          >
            <View key="home" style={{ flex: 1 }}>
              <DashboardScreen
                router={activeRouter}
                status={routerStatus}
                onRefresh={refreshStatus}
                onNavigateTab={handleNavigateTab}
                onOpenDevices={() => setOverlayPage('devices')}
              />
            </View>
            <View key="vouchers" style={{ flex: 1 }}>
              <VouchersScreen />
            </View>
            <View key="profiles" style={{ flex: 1 }}>
              <VoucherProfilesScreen />
            </View>
            <View key="revenue" style={{ flex: 1 }}>
              <RevenueScreen />
            </View>
            <View key="users" style={{ flex: 1 }}>
              <UsersScreen />
            </View>
            <View key="settings" style={{ flex: 1 }}>
              <RouterSettingsScreen onRouterDeleted={disconnectRouter} />
            </View>
          </PagerView>
        )}
      </View>

      {/* ─── Bottom Navigation Bar (only inside router, matches BottomNavBar.tsx) ─── */}
      {isRouterConnected && overlayPage === 'none' ? (
        <View
          style={[
            local.bottomBar,
            {
              backgroundColor: colors.headerBg,
              borderTopColor: colors.glassBorder,
              paddingBottom: Math.max(8, insets.bottom),
            },
          ]}
        >
          {TABS.map((tab, index) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={local.tabBtn}
                onPress={() => {
                  setActiveTab(tab.key);
                  pagerRef.current?.setPage(index);
                }}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={tab.icon}
                  size={19}
                  color={active ? colors.primaryText : colors.textMuted}
                />
                <Text
                  style={[
                    local.tabText,
                    {
                      color: active ? colors.primaryText : colors.textMuted,
                      fontFamily: active ? 'PlusJakartaSans-Bold' : 'PlusJakartaSans-Medium', includeFontPadding: false,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* ─── Slide-out Navigation Drawer (matches Sidebar.tsx) ─── */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={[local.drawerOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View
            style={[
              local.drawerSheet,
              {
                backgroundColor: colors.modalBg,
                borderRightColor: colors.glassBorder,
                paddingTop: insets.top + 12,
                paddingBottom: insets.bottom + 16,
              },
            ]}
          >
            <View style={local.drawerHeader}>
              <BrandLogo size={34} iconSize={18} showText textTitle="MIKMAN" subtitle="Menu" />
              <TouchableOpacity onPress={() => setMenuOpen(false)}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {/* Account Card */}
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  setOverlayPage('account');
                }}
                style={[local.drawerAccount, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
              >
                <View style={[local.avatarBtn, { backgroundColor: colors.primaryBgSubtle }]}>
                  <Text style={{ color: colors.primaryText, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, fontSize: fontSizes.sm }}>{userInitial}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, fontSize: fontSizes.sm }} numberOfLines={1}>
                    {userData?.name || userEmail?.split('@')[0] || 'Account'}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: fontSizes['2xs'] }} numberOfLines={1}>
                    {userEmail}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </TouchableOpacity>

              <DrawerLink
                icon="home-outline"
                label="All Routers"
                active={!isRouterConnected && overlayPage === 'none'}
                onPress={() => {
                  setMenuOpen(false);
                  disconnectRouter();
                }}
                colors={colors}
              />
              <DrawerLink
                icon="person-outline"
                label="Account Details"
                active={overlayPage === 'account'}
                onPress={() => {
                  setMenuOpen(false);
                  setOverlayPage('account');
                }}
                colors={colors}
              />

              {isRouterConnected ? (
                <>
                  <View style={[local.drawerDivider, { backgroundColor: colors.glassBorder }]} />
                  <Text style={[local.drawerSectionLabel, { color: colors.textMuted }]}>ROUTER TOOLS</Text>
                  {TABS.map((tab) => (
                    <DrawerLink
                      key={tab.key}
                      icon={tab.icon}
                      label={TAB_TITLES[tab.key]}
                      active={overlayPage === 'none' && activeTab === tab.key}
                      onPress={() => {
                        setMenuOpen(false);
                        handleNavigateTab(tab.key);
                      }}
                      colors={colors}
                    />
                  ))}
                  <DrawerLink
                    icon="radio-outline"
                    label="Devices & APs"
                    active={overlayPage === 'devices'}
                    onPress={() => {
                      setMenuOpen(false);
                      setOverlayPage('devices');
                    }}
                    colors={colors}
                  />
                </>
              ) : null}
            </ScrollView>

            <View style={[local.drawerFooter, { borderTopColor: colors.glassBorder }]}>
              <TouchableOpacity
                onPress={toggleTheme}
                style={[local.drawerFooterBtn, { backgroundColor: colors.slateBtnBg }]}
              >
                <Ionicons name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={17} color={colors.white} />
                <Text style={{ color: colors.white, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                  {mode === 'dark' ? 'Light' : 'Dark'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSignOut}
                style={[local.drawerFooterBtn, { backgroundColor: colors.danger }]}
              >
                <Ionicons name="log-out-outline" size={17} color={colors.white} />
                <Text style={{ color: colors.white, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setMenuOpen(false)} />
        </View>
      </Modal>

      {/* ─── Router Switcher Modal ─── */}
      <Modal visible={switcherOpen} transparent animationType="fade" onRequestClose={() => setSwitcherOpen(false)}>
        <TouchableOpacity
          style={[local.switcherOverlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setSwitcherOpen(false)}
        >
          <View style={[local.switcherCard, { backgroundColor: colors.modalBg, borderColor: colors.glassBorder }]}>
            <Text style={[local.switcherTitle, { color: colors.textMuted }]}>SWITCH ROUTER</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              {savedRouters.map((r) => {
                const isCurrent = r.id === activeRouter?.id;
                return (
                  <TouchableOpacity
                    key={r.id || r.name}
                    onPress={() => {
                      setSwitcherOpen(false);
                      if (!isCurrent) connectRouter(r, false);
                    }}
                    style={[
                      local.switcherItem,
                      isCurrent && { backgroundColor: colors.primaryBgSubtle },
                    ]}
                  >
                    <Image source={getRouterAsset(r)!} style={{ width: 18, height: 18 }} resizeMode="contain" />
                    <Text style={{ flex: 1, color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, fontSize: fontSizes.sm }} numberOfLines={1}>
                      {r.name || r.id}
                    </Text>
                    {isCurrent ? <Ionicons name="checkmark" size={16} color={colors.primaryText} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              onPress={() => {
                setSwitcherOpen(false);
                disconnectRouter();
              }}
              style={[local.allRoutersBtn, { borderTopColor: colors.glassBorder }]}
            >
              <Ionicons name="grid-outline" size={14} color={colors.textMuted} />
              <Text style={{ color: colors.textMuted, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, fontSize: fontSizes.xs }}>All Routers</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function DrawerLink({
  icon,
  label,
  active,
  onPress,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
  colors: any;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        local.drawerLink,
        active && { backgroundColor: colors.primaryBgSubtle },
      ]}
    >
      <Ionicons name={icon} size={18} color={active ? colors.primaryText : colors.textMuted} />
      <Text
        style={{
          color: active ? colors.primaryText : colors.foreground,
          fontSize: fontSizes.sm,
          fontFamily: active ? 'PlusJakartaSans-ExtraBold' : 'PlusJakartaSans-SemiBold', includeFontPadding: false,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function AppAuthGate({ children }: { children: React.ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [authStatus, setAuthStatus] = useState<'pending' | 'approved' | 'expired' | null>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const { colors } = useTheme();

  const evaluateUserStatus = async () => {
    try {
      await registerUserAPI();
      const { userData: fetched } = await fetchRouterProfilesWithUserAPI();
      if (!fetched) {
        setAuthStatus('approved');
        return;
      }
      setUserData(fetched);
      if (fetched.approved === false) {
        setAuthStatus('pending');
        return;
      }
      if (fetched.expiresAt && new Date(fetched.expiresAt) <= new Date()) {
        setAuthStatus('expired');
        return;
      }
      setAuthStatus('approved');
    } catch {
      setAuthStatus('approved');
    }
  };

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active) return;
      if (session?.user) {
        setSupabaseIdToken(session.access_token);
        setUser(session.user);
        await evaluateUserStatus();
      } else {
        setSupabaseIdToken(null);
        setUser(null);
        setAuthStatus(null);
      }
      if (active) setInitializing(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!active) return;
      if (session?.user) {
        setSupabaseIdToken(session.access_token);
        setUser(session.user);
        await evaluateUserStatus();
      } else {
        setSupabaseIdToken(null);
        setUser(null);
        setUserData(null);
        setAuthStatus(null);
      }
      if (active) setInitializing(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (initializing) {
    return (
      <View style={[local.centered, { backgroundColor: colors.background }]}>
        <BrandLogo size={54} iconSize={28} />
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 18 }} />
      </View>
    );
  }

  if (!user) return <LoginScreen />;
  if (authStatus === 'pending') return <PendingScreen email={user.email ?? null} isExpired={false} />;
  if (authStatus === 'expired') return <PendingScreen email={user.email ?? null} isExpired={true} />;

  return (
    <UserContext.Provider value={{ userData, userEmail: user.email ?? null }}>
      {children}
    </UserContext.Provider>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    'PlusJakartaSans-Regular': PlusJakartaSans_400Regular,
    'PlusJakartaSans-Medium': PlusJakartaSans_500Medium,
    'PlusJakartaSans-SemiBold': PlusJakartaSans_600SemiBold,
    'PlusJakartaSans-Bold': PlusJakartaSans_700Bold,
    'PlusJakartaSans-ExtraBold': PlusJakartaSans_800ExtraBold,
  });

  if (!fontsLoaded) {
    return (
      <View style={[local.centered, { backgroundColor: darkColors.background }]}>
        <ActivityIndicator size="large" color={darkColors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppAuthGate>
          <AppInner />
        </AppAuthGate>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const local = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  appHeader: {
    height: 52,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIconBtn: { padding: 4 },
  avatarBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusHeader: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  switcherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: '42%',
    flexShrink: 1,
  },
  switcherText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
    flexShrink: 1,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  telemetryStrip: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 7,
  },
  telemetryItem: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  telemetryText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Medium',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  bottomBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  tabText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  drawerOverlay: { flex: 1, flexDirection: 'row' },
  drawerSheet: {
    width: 270,
    borderRightWidth: 1,
    paddingHorizontal: 14,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  drawerAccount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  drawerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 9,
    marginBottom: 2,
  },
  drawerDivider: { height: 1, marginVertical: 10 },
  drawerSectionLabel: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    letterSpacing: 0.7,
    paddingHorizontal: 10,
    marginBottom: 6,
  },
  drawerFooter: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  drawerFooterBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  switcherOverlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  switcherCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  switcherTitle: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    letterSpacing: 0.7,
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  switcherItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 8,
  },
  allRoutersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 10,
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
