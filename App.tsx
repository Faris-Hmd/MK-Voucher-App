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
  Image,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import PagerView from 'react-native-pager-view';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  useFonts,
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
} from '@expo-google-fonts/nunito';
import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
} from '@expo-google-fonts/cairo';
import type { User as SupabaseUser } from '@supabase/supabase-js';

import { ThemeProvider, useTheme, useThemedStyles } from './src/ThemeContext';
import { ColorPalette, darkColors, fontSizes, fonts, radii, spacing } from './src/theme';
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
import {
  clearDashboardCache,
  getCachedRouterStatus,
  loadCachedRouterStatus,
  saveCachedRouterStatus,
} from './src/lib/dashboardCache';
import {
  syncPushTokenWithBackend,
  unregisterPushTokenFromBackend,
  subscribeToNotificationTaps,
  NotificationTapPayload,
} from './src/lib/notifications';

import BrandLogo from './src/components/BrandLogo';
import UserAvatar from './src/components/UserAvatar';
import ConfirmModal from './src/components/ConfirmModal';
import DashboardScreen, { RouterTabKey } from './src/screens/DashboardScreen';
import VouchersScreen from './src/screens/VouchersScreen';
import VoucherProfilesScreen from './src/screens/VoucherProfilesScreen';
import RevenueScreen from './src/screens/RevenueScreen';
import UsersScreen from './src/screens/UsersScreen';
import RouterSettingsScreen from './src/screens/RouterSettingsScreen';
import DevicesScreen from './src/screens/DevicesScreen';
import AccountScreen from './src/screens/AccountScreen';
import PlansScreen from './src/screens/PlansScreen';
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
  userPhoto: string | null;
  userName: string | null;
}

const UserContext = React.createContext<UserContextType>({
  userData: null,
  userEmail: null,
  userPhoto: null,
  userName: null,
});
export const useUser = () => React.useContext(UserContext);

function extractUserPhoto(user: SupabaseUser | null): string | null {
  if (!user) return null;
  const meta = user.user_metadata as Record<string, any> | undefined;
  const fromMeta = meta?.avatar_url || meta?.picture;
  if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();

  const googleIdentity = user.identities?.find((id) => id.provider === 'google');
  const idData = googleIdentity?.identity_data as Record<string, any> | undefined;
  const fromIdentity = idData?.avatar_url || idData?.picture;
  if (typeof fromIdentity === 'string' && fromIdentity.trim()) return fromIdentity.trim();

  try {
    const googleUser = GoogleSignin.getCurrentUser()?.user;
    if (
      googleUser?.photo &&
      googleUser.email &&
      user.email &&
      googleUser.email.toLowerCase() === user.email.toLowerCase()
    ) {
      return googleUser.photo.trim();
    }
  } catch {}

  return null;
}

function extractUserName(user: SupabaseUser | null): string | null {
  if (!user) return null;
  const meta = user.user_metadata as Record<string, any> | undefined;
  const fromMeta = meta?.full_name || meta?.name;
  if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();

  const googleIdentity = user.identities?.find((id) => id.provider === 'google');
  const idData = googleIdentity?.identity_data as Record<string, any> | undefined;
  const fromIdentity = idData?.full_name || idData?.name;
  if (typeof fromIdentity === 'string' && fromIdentity.trim()) return fromIdentity.trim();

  return null;
}

function AppInner() {
  const { userData, userEmail, userPhoto, userName } = useUser();
  const { mode, colors, toggleTheme } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const pagerRef = useRef<PagerView>(null);

  const [activeTab, setActiveTab] = useState<RouterTabKey>('home');
  const [overlayPage, setOverlayPage] = useState<'none' | 'account' | 'plans' | 'devices'>('none');
  const [plansReturnTo, setPlansReturnTo] = useState<'none' | 'account'>('none');
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [isRouterConnected, setIsRouterConnected] = useState(false);
  const [activeRouter, setActiveRouter] = useState<RouterConfig | null>(null);
  const [savedRouters, setSavedRouters] = useState<RouterConfig[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [routerStatus, setRouterStatus] = useState<RouterStatusResponse | null>(null);

  const savedRoutersRef = useRef<RouterConfig[]>([]);
  const activeRouterRef = useRef<RouterConfig | null>(null);
  const pendingNotifRef = useRef<NotificationTapPayload | null>(null);
  savedRoutersRef.current = savedRouters;
  activeRouterRef.current = activeRouter;

  useEffect(() => {
    syncPushTokenWithBackend().catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      const [localRouters, savedServerUrl] = await Promise.all([
        loadSavedRouters(),
        loadServerUrl(),
      ]);

      if (savedServerUrl && !savedServerUrl.includes('187.127.234.201') && !savedServerUrl.includes('nip.io')) {
        setServerUrl(savedServerUrl);
      }

      if (localRouters.length > 0) {
        setSavedRouters(localRouters);
        setIsInitialLoading(false);
      }

      try {
        const { profiles } = await fetchRouterProfilesWithUserAPI();
        if (Array.isArray(profiles)) {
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
    const target = activeRouterRef.current;
    if (!target?.id) return;
    const routerId = target.id;
    try {
      const data = await fetchRouterStatusAPI(routerId);
      if (activeRouterRef.current?.id !== routerId) return;
      setRouterStatus(data);
      saveCachedRouterStatus(routerId, data);
    } catch {
      if (activeRouterRef.current?.id !== routerId) return;
      const offline: RouterStatusResponse = {
        online: false,
        status: 'offline',
        resources: null,
        health: null,
        activeUsers: 0,
      };
      setRouterStatus(offline);
    }
  }, []);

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

  const connectRouter = useCallback(async (router: RouterConfig, useVpn: boolean): Promise<boolean> => {
    const targetConfig = { ...router, useVpn, isCloudManaged: true };
    await saveConfig(targetConfig);
    activeRouterRef.current = targetConfig;
    setActiveRouter(targetConfig);
    const cachedStatus =
      getCachedRouterStatus(targetConfig.id) ??
      (await loadCachedRouterStatus(targetConfig.id));
    if (activeRouterRef.current?.id === targetConfig.id) {
      setRouterStatus(cachedStatus);
    }
    setOverlayPage('none');
    setActiveTab('home');
    setIsRouterConnected(true);
    return true;
  }, []);

  const disconnectRouter = async () => {
    await saveConfig(null);
    activeRouterRef.current = null;
    setActiveRouter(null);
    setRouterStatus(null);
    setIsRouterConnected(false);
    setOverlayPage('none');
  };

  const handleNavigateTab = useCallback((tab: RouterTabKey) => {
    setOverlayPage('none');
    setActiveTab(tab);
    const idx = TABS.findIndex((t) => t.key === tab);
    if (idx >= 0) pagerRef.current?.setPage(idx);
  }, []);

  const applyNotificationTap = useCallback(
    (payload: NotificationTapPayload): boolean => {
      const targetTab: RouterTabKey =
        payload.tab && TABS.some((t) => t.key === payload.tab)
          ? (payload.tab as RouterTabKey)
          : payload.type === 'daily_sales'
          ? 'revenue'
          : 'home';

      const targetRouterId = payload.routerId;
      if (targetRouterId) {
        if (activeRouterRef.current?.id === targetRouterId) {
          handleNavigateTab(targetTab);
          return true;
        }
        const match = savedRoutersRef.current.find((r) => r.id === targetRouterId);
        if (match) {
          connectRouter(match, true).then(() => {
            if (targetTab !== 'home') {
              setTimeout(() => handleNavigateTab(targetTab), 150);
            }
          });
          return true;
        }
        return false;
      }

      if (activeRouterRef.current) {
        handleNavigateTab(targetTab);
        return true;
      }
      return false;
    },
    [connectRouter, handleNavigateTab]
  );

  useEffect(() => {
    return subscribeToNotificationTaps((payload) => {
      if (!applyNotificationTap(payload)) {
        pendingNotifRef.current = payload;
      }
    });
  }, [applyNotificationTap]);

  useEffect(() => {
    if (!pendingNotifRef.current || savedRouters.length === 0) return;
    const pending = pendingNotifRef.current;
    if (applyNotificationTap(pending)) {
      pendingNotifRef.current = null;
    }
  }, [savedRouters, applyNotificationTap]);

  const handleSignOut = () => {
    setMenuOpen(false);
    setTimeout(() => setSignOutOpen(true), 120);
  };

  const confirmSignOut = async () => {
    try {
      setSigningOut(true);
      await unregisterPushTokenFromBackend().catch(() => {});
      await GoogleSignin.signOut().catch(() => {});
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (err: any) {
      setSigningOut(false);
      setSignOutOpen(false);
      Alert.alert('Sign Out Failed', err?.message || 'Could not sign out. Please try again.');
    }
  };

  const headerSubtitle =
    overlayPage === 'account'
      ? 'Account'
      : overlayPage === 'plans'
      ? 'Plans'
      : overlayPage === 'devices'
      ? 'Devices'
      : !isRouterConnected
      ? 'Home'
      : TAB_TITLES[activeTab];

  const userInitial = (userData?.name || userName || userEmail || 'U').charAt(0).toUpperCase();
  const isOnline = Boolean(routerStatus?.online || routerStatus?.status === 'online');
  const routerDisplayName = cleanDisplayName(activeRouter?.name || activeRouter?.wifiName, 'MikroTik');

  if (isInitialLoading) {
    return (
      <View style={s.centered}>
        <BrandLogo size={54} iconSize={28} />
        <ActivityIndicator size="large" color={colors.primary} style={s.loadingSpinner} />
        <Text style={s.loadingText}>Loading routers...</Text>
      </View>
    );
  }

  return (
    <View style={[s.screenRoot, { paddingTop: insets.top }]}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />

      {/* ─── Global Top Header (matches mikman-app Header.tsx) ─── */}
      <View style={s.appHeader}>
        <View style={s.headerLeft}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={s.headerIconBtn}>
            <Ionicons name="menu" size={22} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity onPress={disconnectRouter} activeOpacity={0.75}>
            <BrandLogo size={32} iconSize={17} showText textTitle="MIKMAN" subtitle={headerSubtitle} />
          </TouchableOpacity>
        </View>

        <View style={s.headerRight}>
          <TouchableOpacity onPress={toggleTheme} style={s.headerIconBtn}>
            <Ionicons
              name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={colors.primaryText}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setOverlayPage(overlayPage === 'account' ? 'none' : 'account')}
            activeOpacity={0.8}
          >
            <UserAvatar uri={userPhoto} size={28} initial={userInitial} fontSize={fontSizes.xs} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ─── Router Status & Switcher Sub-Header (matches RouterStatusHeader.tsx) ─── */}
      {isRouterConnected && overlayPage !== 'account' && overlayPage !== 'plans' ? (
        <View style={s.statusHeader}>
          <TouchableOpacity
            onPress={() => setSwitcherOpen(true)}
            activeOpacity={0.75}
            style={s.switcherBtn}
          >
            <Image source={getRouterAsset(activeRouter)!} style={s.switcherIcon} resizeMode="contain" />
            <Text style={s.switcherText} numberOfLines={1}>
              {routerDisplayName}
            </Text>
            <View
              style={[
                s.statusDot,
                routerStatus == null
                  ? s.statusDotWarning
                  : isOnline
                  ? s.statusDotSuccess
                  : s.statusDotDanger,
              ]}
            />
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.flex1}
            contentContainerStyle={s.telemetryStrip}
          >
            {isOnline && routerStatus ? (
              <>
                <View style={s.telemetryItem}>
                  <Ionicons name="people-outline" size={11} color={colors.primaryText} />
                  <Text style={s.telemetryText}>{routerStatus.activeUsers ?? 0}</Text>
                </View>
                {routerStatus.cpuLoad != null ? (
                  <View style={s.telemetryItem}>
                    <Ionicons name="hardware-chip-outline" size={11} color={colors.warningText} />
                    <Text style={s.telemetryText}>{routerStatus.cpuLoad}%</Text>
                  </View>
                ) : null}
                {routerStatus.uptime ? (
                  <View style={s.telemetryItem}>
                    <Ionicons name="time-outline" size={11} color={colors.successText} />
                    <Text style={s.telemetryText}>{formatUptimeAPI(routerStatus.uptime)}</Text>
                  </View>
                ) : null}
                {routerStatus.temperature != null ? (
                  <View style={s.telemetryItem}>
                    <Ionicons name="thermometer-outline" size={11} color={colors.dangerText} />
                    <Text style={s.telemetryText}>{routerStatus.temperature}°C</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={s.offlineText}>
                {routerStatus == null ? 'Connecting...' : 'Offline'}
              </Text>
            )}
          </ScrollView>
        </View>
      ) : null}

      {/* ─── Main Viewport ─── */}
      <View style={s.flex1}>
        {overlayPage === 'account' ? (
          <AccountScreen
            userEmail={userEmail}
            userData={userData}
            userPhoto={userPhoto}
            userName={userName}
            onBack={() => setOverlayPage('none')}
            onOpenPlans={() => {
              setPlansReturnTo('account');
              setOverlayPage('plans');
            }}
          />
        ) : overlayPage === 'plans' ? (
          <PlansScreen
            userEmail={userEmail}
            userData={userData}
            routersCount={savedRouters.length}
            onBack={() => setOverlayPage(plansReturnTo)}
          />
        ) : overlayPage === 'devices' && isRouterConnected ? (
          <DevicesScreen
            key={activeRouter?.id || activeRouter?.name || 'devices'}
            onBack={() => setOverlayPage('none')}
          />
        ) : !isRouterConnected ? (
          <RouterSelectionScreen
            userEmail={userEmail || userData?.email || undefined}
            savedRouters={savedRouters}
            onUpdateSavedRouters={updateSavedRouters}
            onConnectRouter={connectRouter}
          />
        ) : (
          <PagerView
            key={activeRouter?.id || activeRouter?.name || 'router'}
            ref={pagerRef}
            style={s.flex1}
            initialPage={Math.max(0, TABS.findIndex((t) => t.key === activeTab))}
            onPageSelected={(e) => setActiveTab(TABS[e.nativeEvent.position].key)}
          >
            <View key="home" style={s.flex1}>
              <DashboardScreen
                router={activeRouter}
                status={routerStatus}
                onRefresh={refreshStatus}
                onNavigateTab={handleNavigateTab}
                onOpenDevices={() => setOverlayPage('devices')}
              />
            </View>
            <View key="vouchers" style={s.flex1}>
              <VouchersScreen />
            </View>
            <View key="profiles" style={s.flex1}>
              <VoucherProfilesScreen />
            </View>
            <View key="revenue" style={s.flex1}>
              <RevenueScreen />
            </View>
            <View key="users" style={s.flex1}>
              <UsersScreen />
            </View>
            <View key="settings" style={s.flex1}>
              <RouterSettingsScreen onRouterDeleted={disconnectRouter} />
            </View>
          </PagerView>
        )}
      </View>

      {/* ─── Bottom Navigation Bar (only inside router, matches BottomNavBar.tsx) ─── */}
      {isRouterConnected && overlayPage === 'none' ? (
        <View style={[s.bottomBar, { paddingBottom: Math.max(8, insets.bottom) }]}>
          {TABS.map((tab, index) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={s.tabBtn}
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
                <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* ─── Slide-out Navigation Drawer (matches Sidebar.tsx) ─── */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={s.drawerOverlay}>
          <View
            style={[
              s.drawerSheet,
              { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 },
            ]}
          >
            <View style={s.drawerHeader}>
              <BrandLogo size={34} iconSize={18} showText textTitle="MIKMAN" subtitle="Menu" />
              <TouchableOpacity onPress={() => setMenuOpen(false)}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={s.flex1} showsVerticalScrollIndicator={false}>
              {/* Account Card */}
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  setOverlayPage('account');
                }}
                style={s.drawerAccount}
              >
                <UserAvatar uri={userPhoto} size={32} initial={userInitial} fontSize={fontSizes.sm} />
                <View style={s.drawerAccountMeta}>
                  <Text style={s.drawerAccountName} numberOfLines={1}>
                    {userData?.name || userName || userEmail?.split('@')[0] || 'Account'}
                  </Text>
                  <Text style={s.drawerAccountEmail} numberOfLines={1}>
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
              />
              <DrawerLink
                icon="person-outline"
                label="Account Details"
                active={overlayPage === 'account'}
                onPress={() => {
                  setMenuOpen(false);
                  setOverlayPage('account');
                }}
              />
              <DrawerLink
                icon="sparkles-outline"
                label="Plans"
                active={overlayPage === 'plans'}
                onPress={() => {
                  setMenuOpen(false);
                  setPlansReturnTo('none');
                  setOverlayPage('plans');
                }}
              />

              {isRouterConnected ? (
                <>
                  <View style={s.drawerDivider} />
                  <Text style={s.drawerSectionLabel}>ROUTER TOOLS</Text>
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
                  />
                </>
              ) : null}
            </ScrollView>

            <View style={s.drawerFooter}>
              <TouchableOpacity
                onPress={toggleTheme}
                activeOpacity={0.75}
                style={[s.drawerFooterBtn, s.drawerThemeBtn]}
              >
                <Ionicons
                  name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={16}
                  color={colors.primaryText}
                />
                <Text style={s.drawerThemeBtnText}>{mode === 'dark' ? 'Light' : 'Dark'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSignOut}
                activeOpacity={0.75}
                style={[s.drawerFooterBtn, s.drawerSignOutBtn]}
              >
                <Ionicons name="log-out-outline" size={16} color={colors.dangerText} />
                <Text style={s.drawerSignOutBtnText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={s.flex1} activeOpacity={1} onPress={() => setMenuOpen(false)} />
        </View>
      </Modal>

      {/* ─── Router Switcher Modal ─── */}
      <Modal visible={switcherOpen} transparent animationType="fade" onRequestClose={() => setSwitcherOpen(false)}>
        <TouchableOpacity
          style={s.switcherOverlay}
          activeOpacity={1}
          onPress={() => setSwitcherOpen(false)}
        >
          <View style={s.switcherCard}>
            <Text style={s.switcherTitle}>SWITCH ROUTER</Text>
            <ScrollView style={s.switcherScroll}>
              {savedRouters.map((r) => {
                const isCurrent = r.id === activeRouter?.id;
                return (
                  <TouchableOpacity
                    key={r.id || r.name}
                    onPress={() => {
                      setSwitcherOpen(false);
                      if (!isCurrent) connectRouter(r, false);
                    }}
                    style={[s.switcherItem, isCurrent && s.switcherItemActive]}
                  >
                    <Image source={getRouterAsset(r)!} style={s.switcherItemIcon} resizeMode="contain" />
                    <Text style={s.switcherItemName} numberOfLines={1}>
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
              style={s.allRoutersBtn}
            >
              <Ionicons name="grid-outline" size={14} color={colors.textMuted} />
              <Text style={s.allRoutersText}>All Routers</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      {/* ─── Sign Out Confirmation Modal ─── */}
      <ConfirmModal
        visible={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        onConfirm={confirmSignOut}
        title="Sign Out"
        message="Are you sure you want to sign out from MIKMAN?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        variant="danger"
        icon="log-out-outline"
        busy={signingOut}
      />
    </View>
  );
}

function DrawerLink({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);

  return (
    <TouchableOpacity onPress={onPress} style={[s.drawerLink, active && s.drawerLinkActive]}>
      <Ionicons name={icon} size={18} color={active ? colors.primaryText : colors.textMuted} />
      <Text style={[s.drawerLinkText, active && s.drawerLinkTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function AppAuthGate({ children }: { children: React.ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [googlePhotoFallback, setGooglePhotoFallback] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<'pending' | 'approved' | 'expired' | 'error' | null>(null);
  const [authErrorMsg, setAuthErrorMsg] = useState<string | null>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const evalIdRef = useRef(0);
  const mountedRef = useRef(true);
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const evaluateUserStatus = useCallback(async () => {
    const reqId = ++evalIdRef.current;
    try {
      setAuthErrorMsg(null);
      await registerUserAPI();
      const { userData: fetched } = await fetchRouterProfilesWithUserAPI();
      if (!mountedRef.current || reqId !== evalIdRef.current) return;
      if (!fetched) {
        setAuthErrorMsg('Unable to verify account status.');
        setAuthStatus('error');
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
    } catch (err: any) {
      if (!mountedRef.current || reqId !== evalIdRef.current) return;
      setAuthErrorMsg(err?.message || 'Could not reach server to verify account.');
      setAuthStatus('error');
    }
  }, []);

  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (session?.user) {
        setSupabaseIdToken(session.access_token);
        setUser((prev) => {
          if (prev?.id !== session.user.id) {
            setAuthStatus(null);
            setUserData(null);
          }
          return session.user;
        });
        if (event !== 'TOKEN_REFRESHED') {
          await evaluateUserStatus();
        }
      } else {
        evalIdRef.current += 1;
        setSupabaseIdToken(null);
        setUser(null);
        setUserData(null);
        setAuthStatus(null);
        setAuthErrorMsg(null);
        clearDashboardCache();
        saveSavedRouters([]);
        saveConfig(null);
      }
      if (active) setInitializing(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [evaluateUserStatus]);

  const userPhoto = extractUserPhoto(user) || googlePhotoFallback;
  const userName = extractUserName(user);

  useEffect(() => {
    if (!user) {
      setGooglePhotoFallback(null);
      return;
    }
    if (extractUserPhoto(user)) {
      setGooglePhotoFallback(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (!GoogleSignin.hasPreviousSignIn()) return;
        const res = await GoogleSignin.signInSilently();
        if (cancelled || res.type !== 'success') return;
        const gUser = res.data?.user;
        if (
          gUser?.photo &&
          gUser.email &&
          user.email &&
          gUser.email.toLowerCase() === user.email.toLowerCase()
        ) {
          setGooglePhotoFallback(gUser.photo.trim());
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (initializing || (user && authStatus === null)) {
    return (
      <View style={s.centered}>
        <BrandLogo size={54} iconSize={28} />
        <ActivityIndicator size="large" color={colors.primary} style={s.loadingSpinner} />
      </View>
    );
  }

  if (!user) return <LoginScreen />;
  if (authStatus === 'error') {
    return (
      <View style={s.centered}>
        <BrandLogo size={54} iconSize={28} />
        <Text style={[s.loadingText, { textAlign: 'center', marginTop: 18, paddingHorizontal: 24 }]}>
          {authErrorMsg || 'Could not verify your account. Check your connection and try again.'}
        </Text>
        <TouchableOpacity
          style={{
            marginTop: 18,
            paddingHorizontal: 22,
            paddingVertical: 11,
            borderRadius: radii.md,
            backgroundColor: colors.primary,
          }}
          onPress={() => {
            setAuthStatus(null);
            evaluateUserStatus();
          }}
        >
          <Text style={[{ color: '#fff', fontSize: fontSizes.sm }, fonts.bold]}>
            Retry
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{ marginTop: 12, paddingHorizontal: 16, paddingVertical: 8 }}
          onPress={async () => {
            await GoogleSignin.signOut().catch(() => {});
            const { error } = await supabase.auth.signOut();
            if (error) {
              Alert.alert('Sign Out Failed', error.message || 'Could not sign out.');
            }
          }}
        >
          <Text style={[{ color: colors.textMuted, fontSize: fontSizes.sm }, fonts.semibold]}>
            Sign Out
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (authStatus === 'pending') return <PendingScreen email={user.email ?? null} isExpired={false} />;
  if (authStatus === 'expired') {
    return (
      <PlansScreen
        isExpired
        userEmail={user.email ?? null}
        userData={userData}
        onRefreshStatus={evaluateUserStatus}
      />
    );
  }

  return (
    <UserContext.Provider
      value={{
        userData,
        userEmail: user.email ?? null,
        userPhoto,
        userName,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    'Nunito-Regular': Nunito_400Regular,
    'Nunito-Medium': Nunito_500Medium,
    'Nunito-SemiBold': Nunito_600SemiBold,
    'Nunito-Bold': Nunito_700Bold,
    'Nunito-ExtraBold': Nunito_800ExtraBold,
    'Cairo-Regular': Cairo_400Regular,
    'Cairo-Medium': Cairo_500Medium,
    'Cairo-SemiBold': Cairo_600SemiBold,
    'Cairo-Bold': Cairo_700Bold,
    'Cairo-ExtraBold': Cairo_800ExtraBold,
  });

  if (!fontsLoaded) {
    return (
      <View style={bootStyles.centered}>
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

const bootStyles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: darkColors.background,
  },
});

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    flex1: { flex: 1 },
    screenRoot: {
      flex: 1,
      backgroundColor: c.background,
    },
    centered: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: c.background,
    },
    loadingSpinner: {
      marginTop: 18,
    },
    loadingText: {
      color: c.textMuted,
      fontSize: fontSizes.xs,
      marginTop: 10,
      ...fonts.regular,
    },
    appHeader: {
      height: 52,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
      backgroundColor: c.headerBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    headerIconBtn: { padding: spacing.xs },
    statusHeader: {
      paddingHorizontal: spacing.md,
      paddingVertical: 7,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
      backgroundColor: c.cardBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    switcherBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: c.primaryBgSubtle,
      maxWidth: '42%',
      flexShrink: 1,
    },
    switcherIcon: { width: 16, height: 16 },
    switcherText: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      flexShrink: 1,
      ...fonts.semibold,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusDotWarning: { backgroundColor: c.warning },
    statusDotSuccess: { backgroundColor: c.success },
    statusDotDanger: { backgroundColor: c.danger },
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
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.medium,
    },
    offlineText: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    bottomBar: {
      flexDirection: 'row',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
      backgroundColor: c.headerBg,
      paddingTop: spacing.sm,
    },
    tabBtn: {
      flex: 1,
      alignItems: 'center',
      gap: 3,
    },
    tabText: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    tabTextActive: {
      color: c.primaryText,
      ...fonts.bold,
    },
    drawerOverlay: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: c.modalOverlay,
    },
    drawerSheet: {
      width: 270,
      borderRightWidth: 1,
      borderRightColor: c.glassBorder,
      backgroundColor: c.modalBg,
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
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      marginBottom: spacing.md,
    },
    drawerAccountMeta: {
      flex: 1,
      minWidth: 0,
    },
    drawerAccountName: {
      color: c.foreground,
      fontSize: fontSizes.sm,
      ...fonts.bold,
    },
    drawerAccountEmail: {
      color: c.textMuted,
      fontSize: fontSizes['2xs'],
      ...fonts.regular,
    },
    drawerLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 9,
      marginBottom: spacing.xxs,
    },
    drawerLinkActive: {
      backgroundColor: c.primaryBgSubtle,
    },
    drawerLinkText: {
      color: c.foreground,
      fontSize: fontSizes.sm,
      ...fonts.semibold,
    },
    drawerLinkTextActive: {
      color: c.primaryText,
      ...fonts.extrabold,
    },
    drawerDivider: {
      height: 1,
      marginVertical: 10,
      backgroundColor: c.glassBorder,
    },
    drawerSectionLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      letterSpacing: 0.7,
      paddingHorizontal: 10,
      marginBottom: 6,
      ...fonts.extrabold,
    },
    drawerFooter: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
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
    drawerThemeBtn: {
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    drawerSignOutBtn: {
      backgroundColor: c.dangerBgSubtle,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
    },
    drawerThemeBtnText: {
      color: c.foreground,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    drawerSignOutBtnText: {
      color: c.dangerText,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    switcherOverlay: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 28,
      backgroundColor: c.modalOverlay,
    },
    switcherCard: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.modalBg,
      padding: spacing.md,
    },
    switcherTitle: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      letterSpacing: 0.7,
      paddingHorizontal: spacing.sm,
      marginBottom: spacing.sm,
      ...fonts.extrabold,
    },
    switcherScroll: {
      maxHeight: 280,
    },
    switcherItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: radii.md,
    },
    switcherItemActive: {
      backgroundColor: c.primaryBgSubtle,
    },
    switcherItemIcon: { width: 18, height: 18 },
    switcherItemName: {
      flex: 1,
      color: c.foreground,
      fontSize: fontSizes.sm,
      ...fonts.bold,
    },
    allRoutersBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingTop: 10,
      marginTop: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
    },
    allRoutersText: {
      color: c.textMuted,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
  });
