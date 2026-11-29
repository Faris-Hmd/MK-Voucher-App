import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  Image,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { RouterConfig } from '../store';
import {
  fetchRouterProfilesWithUserAPI,
  fetchAllRoutersStatusAPI,
  formatUptimeAPI,
  UserData,
} from '../api';
import { getRouterAsset } from '../lib/helpers';
import { CircularRing } from '../components/Gauges';
import DirectProvisionScreen from './DirectProvisionScreen';

type RouterFilterMode = 'online-first' | 'default' | 'online-only';

interface RouterSelectionScreenProps {
  userEmail?: string;
  userData?: UserData | null;
  savedRouters: RouterConfig[];
  onUpdateSavedRouters: (routers: RouterConfig[]) => Promise<void>;
  onConnectRouter: (router: RouterConfig, useVpn: boolean) => Promise<boolean>;
  onOpenAccount: () => void;
}

const FILTER_OPTIONS: Array<{ value: RouterFilterMode; label: string }> = [
  { value: 'online-first', label: 'Online First' },
  { value: 'default', label: 'Default Order' },
  { value: 'online-only', label: 'Online Only' },
];

export default function RouterSelectionScreen({
  userEmail,
  userData,
  savedRouters,
  onUpdateSavedRouters,
  onConnectRouter,
  onOpenAccount,
}: RouterSelectionScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [statuses, setStatuses] = useState<Record<string, any>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState<RouterFilterMode>('online-first');
  const [filterOpen, setFilterOpen] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  // Add Router Wizard
  const [directProvisionOpen, setDirectProvisionOpen] = useState(false);

  const fetchStatuses = useCallback(async () => {
    try {
      const list = await fetchAllRoutersStatusAPI();
      const map: Record<string, any> = {};
      list.forEach((item: any) => {
        if (item.id) map[item.id] = item;
      });
      setStatuses(map);
    } catch {}
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [{ profiles }] = await Promise.all([
        fetchRouterProfilesWithUserAPI(),
        fetchStatuses(),
      ]);
      if (profiles && profiles.length > 0) {
        const mapped = profiles.map((p) => ({ ...p, isCloudManaged: true }));
        await onUpdateSavedRouters(mapped);
      }
    } finally {
      setRefreshing(false);
    }
  }, [fetchStatuses, onUpdateSavedRouters]);

  useEffect(() => {
    fetchStatuses();
    const interval = setInterval(fetchStatuses, 30000);
    return () => clearInterval(interval);
  }, [fetchStatuses]);

  const sortedRouters = useMemo(() => {
    const mapped = savedRouters.map((router, idx) => {
      const st = router.id ? statuses[router.id] : undefined;
      const isOnline = Boolean(st?.online || st?.status === 'online');
      return { router, status: st, isOnline, idx };
    });

    const filtered = filterMode === 'online-only' ? mapped.filter((r) => r.isOnline) : mapped;
    return filtered.sort((a, b) => {
      if (filterMode === 'online-first' && a.isOnline !== b.isOnline) {
        return a.isOnline ? -1 : 1;
      }
      return a.idx - b.idx;
    });
  }, [savedRouters, statuses, filterMode]);

  const handleSelectRouter = async (router: RouterConfig) => {
    setConnectingId(router.id || router.name || 'connecting');
    try {
      await onConnectRouter({ ...router, isCloudManaged: true }, false);
    } finally {
      setConnectingId(null);
    }
  };

  const userName = userData?.name || (userEmail ? userEmail.split('@')[0] : 'Admin');
  const maxRouters = userData?.maxRouters || 1;
  const remainingDays =
    userData?.remainingDays != null
      ? userData.remainingDays
      : userData?.expiresAt
      ? Math.max(0, Math.ceil((new Date(userData.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : null;

  const activeFilterLabel = FILTER_OPTIONS.find((o) => o.value === filterMode)?.label || 'Online First';

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      {/* Header Row (matches Landing.css .landing-header) */}
      <View style={s.topRow}>
        <Text style={s.pageTitle}>Dashboard</Text>
        <TouchableOpacity
          onPress={() => setDirectProvisionOpen(true)}
          style={s.addBtn}
        >
          <Ionicons name="add" size={16} color={colors.white} />
          <Text style={s.addBtnText}>Add Router</Text>
        </TouchableOpacity>
      </View>

      {/* Account Status Bar (matches mikman-app .account-status-bar mobile 2-row layout) */}
      <TouchableOpacity activeOpacity={0.8} onPress={onOpenAccount} style={s.accountBar}>
        <View style={s.accountRow}>
          <View style={s.accountIdentity}>
            <View style={s.avatar}>
              <Ionicons name="person-outline" size={13} color={colors.primary} />
            </View>
            <Text style={s.accountName} numberOfLines={1}>
              {userName}
            </Text>
          </View>

          <View style={s.settingsIconBtn}>
            <Ionicons name="settings-outline" size={13} color={colors.textMuted} />
          </View>
        </View>

        <View style={s.accountRow}>
          <View style={s.accountPlanRow}>
            <Text style={s.accountQuotaText}>
              {(userData?.quota || 'Standard').toUpperCase()}
            </Text>
            {remainingDays != null ? (
              <Text style={s.accountRemainingText}>
                • {remainingDays > 0 ? `${remainingDays} d` : 'Expired'}
              </Text>
            ) : null}
          </View>

          <View style={s.accountCountRow}>
            <Ionicons name="server-outline" size={13} color={colors.primary} />
            <Text style={s.accountQuotaText}>
              {savedRouters.length}/{maxRouters}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* Routers Bar + Filter Dropdown (matches .landing-routers-bar) */}
      <View style={s.filterBar}>
        <Text style={s.sectionTitle}>Registered Routers</Text>
        <TouchableOpacity onPress={() => setFilterOpen(true)} style={s.filterBtn}>
          <Ionicons name="swap-vertical-outline" size={13} color={colors.primaryText} />
          <Text style={s.filterBtnText}>{activeFilterLabel}</Text>
          <Ionicons name="chevron-down" size={13} color={colors.primaryText} />
        </TouchableOpacity>
      </View>

      {/* Router Cards (matches mikman-app .landing-router-card pixel-for-pixel) */}
      {sortedRouters.length === 0 ? (
        <View style={s.emptyCard}>
          <Ionicons name="server-outline" size={30} color={colors.primaryText} />
          <Text style={s.emptyTitle}>
            {savedRouters.length === 0 ? 'No Routers Registered' : 'No Online Routers'}
          </Text>
          <TouchableOpacity
            onPress={() =>
              savedRouters.length === 0 ? setDirectProvisionOpen(true) : setFilterMode('online-first')
            }
            style={[styles.button, s.emptyActionBtn]}
          >
            <Text style={styles.buttonText}>
              {savedRouters.length === 0 ? 'Add Router' : 'Show All Routers'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.routersList}>
          {sortedRouters.map(({ router, status, isOnline }) => {
            const isConnecting = connectingId === (router.id || router.name);
            const img = getRouterAsset(router);
            const ramPct =
              isOnline && status?.totalMemory > 0 && status?.freeMemory != null
                ? Math.min(100, Math.max(0, Math.round(((status.totalMemory - status.freeMemory) / status.totalMemory) * 100)))
                : null;
            const ramTone = ramPct == null ? 'normal' : ramPct >= 90 ? 'crit' : ramPct >= 75 ? 'warn' : 'normal';
            const rawTemp = isOnline && status?.temperature != null ? Number(status.temperature) : NaN;
            const tempVal = isOnline && status
              ? status.temperature_display || (status.temperature != null ? `${status.temperature}°` : '—')
              : '—';
            const tempPct = !isOnline || isNaN(rawTemp) ? 0 : Math.min(100, Math.max(0, rawTemp));
            const tempTone = !isOnline || isNaN(rawTemp) ? 'normal' : rawTemp >= 80 ? 'crit' : rawTemp >= 65 ? 'warn' : 'normal';

            const usersVal = isOnline && status ? status.activeUsers ?? 0 : '—';
            const uptimeVal = isOnline && status ? formatUptimeAPI(status.uptime || status.uptime_display) : '—';

            const ramColor =
              ramTone === 'crit' ? colors.danger : ramTone === 'warn' ? colors.warning : colors.primaryText;
            const ramTextColor =
              ramTone === 'crit' ? colors.dangerText : ramTone === 'warn' ? colors.warningText : colors.foreground;

            const tempColor =
              tempTone === 'crit' ? colors.danger : tempTone === 'warn' ? colors.warning : colors.success;
            const tempTextColor =
              tempTone === 'crit' ? colors.dangerText : tempTone === 'warn' ? colors.warningText : colors.foreground;

            return (
              <TouchableOpacity
                key={router.id || router.name}
                activeOpacity={0.78}
                disabled={Boolean(connectingId)}
                onPress={() => handleSelectRouter(router)}
                style={s.routerCard}
              >
                {/* Edge Column: Router Picture + Top-Right Status Dot + Router Name */}
                <View style={s.routerLeft}>
                  <View style={s.routerImgWrap}>
                    {img ? (
                      <Image
                        source={img}
                        style={[s.routerImg, !isOnline && s.routerImgOffline]}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={s.routerFallbackIcon}>
                        <Ionicons name="hardware-chip-outline" size={24} color={colors.primary} />
                      </View>
                    )}
                    <View
                      style={[
                        s.statusDot,
                        isOnline ? s.statusDotOnline : s.statusDotOffline,
                      ]}
                    />
                  </View>
                  <Text style={s.routerName} numberOfLines={1}>
                    {router.name || 'MikroTik Router'}
                  </Text>
                </View>

                {/* Stats Area: Single Row (Stacked Horizontal Stat Rows + Side-by-Side Rings) */}
                {isConnecting ? (
                  <View style={s.connectingWrap}>
                    <ActivityIndicator color={colors.primary} />
                  </View>
                ) : (
                  <View style={s.statsPanel}>
                    <View style={s.statCol}>
                      <View style={s.statItem}>
                        <View style={s.statLabelRow}>
                          <Ionicons name="people-outline" size={11} color={colors.textMuted} />
                          <Text style={s.statLabel} numberOfLines={1}>
                            Users
                          </Text>
                        </View>
                        <Text style={s.statVal} numberOfLines={1}>
                          {usersVal}
                        </Text>
                      </View>

                      <View style={[s.statItem, s.statItemDivider]}>
                        <View style={s.statLabelRow}>
                          <Ionicons name="time-outline" size={11} color={colors.textMuted} />
                          <Text style={s.statLabel} numberOfLines={1}>
                            Uptime
                          </Text>
                        </View>
                        <Text style={s.statVal} numberOfLines={1}>
                          {uptimeVal}
                        </Text>
                      </View>
                    </View>

                    <View style={s.ringsCol}>
                      <CircularRing
                        size={42}
                        strokeWidth={3}
                        percent={ramPct ?? 0}
                        color={ramColor}
                        trackColor={colors.glassBorderStrong}
                        centerText={ramPct != null ? `${ramPct}%` : '—'}
                        subLabel="RAM"
                        centerFontSize={9.5}
                        subFontSize={fontSizes.micro}
                        textColor={ramTextColor}
                        subTextColor={colors.textMuted}
                      />
                      <CircularRing
                        size={42}
                        strokeWidth={3}
                        percent={tempPct}
                        color={tempColor}
                        trackColor={colors.glassBorderStrong}
                        centerText={tempVal}
                        subLabel="Temp"
                        centerFontSize={9.5}
                        subFontSize={fontSizes.micro}
                        textColor={tempTextColor}
                        subTextColor={colors.textMuted}
                      />
                    </View>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Filter Dropdown Modal */}
      <Modal visible={filterOpen} transparent animationType="fade" onRequestClose={() => setFilterOpen(false)}>
        <TouchableOpacity
          style={s.dropdownOverlay}
          activeOpacity={1}
          onPress={() => setFilterOpen(false)}
        >
          <View style={s.dropdownMenu}>
            {FILTER_OPTIONS.map((opt) => {
              const active = opt.value === filterMode;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => {
                    setFilterMode(opt.value);
                    setFilterOpen(false);
                  }}
                  style={[s.dropdownItem, active && s.dropdownItemActive]}
                >
                  <Text style={[s.dropdownItemText, active && s.dropdownItemTextActive]}>
                    {opt.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={16} color={colors.primaryText} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Add Router Full-Page Wizard */}
      <DirectProvisionScreen
        visible={directProvisionOpen}
        userEmail={userEmail}
        onClose={() => setDirectProvisionOpen(false)}
        onProvisioned={async () => {
          await handleRefresh();
        }}
        onOpenRouter={(router) => {
          handleSelectRouter(router);
        }}
      />
    </ScrollView>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { paddingVertical: spacing.md, paddingHorizontal: 10, paddingBottom: spacing['3xl'] },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    pageTitle: {
      fontSize: fontSizes.lg,
      color: c.foreground,
      ...fonts.bold,
    },
    addBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      height: 32,
      borderRadius: radii.md,
      backgroundColor: c.primary,
    },
    addBtnText: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    accountBar: {
      flexDirection: 'column',
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      marginBottom: 14,
      gap: spacing.sm,
    },
    accountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      width: '100%',
    },
    accountIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
      minWidth: 0,
    },
    avatar: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: c.primaryBorderSubtle,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    accountName: {
      fontSize: fontSizes.base,
      color: c.foreground,
      flexShrink: 1,
      ...fonts.bold,
    },
    settingsIconBtn: {
      width: 26,
      height: 26,
      borderRadius: radii.sm,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    accountPlanRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    accountQuotaText: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.bold,
    },
    accountRemainingText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.medium,
    },
    accountCountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    filterBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    filterBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.md,
      backgroundColor: c.primaryBgSubtle,
    },
    filterBtnText: {
      fontSize: fontSizes['2xs'],
      color: c.primaryText,
      ...fonts.bold,
    },
    emptyCard: {
      padding: 28,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      borderStyle: 'dashed',
      alignItems: 'center',
      gap: spacing.sm,
    },
    emptyTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.bold,
    },
    emptyActionBtn: {
      marginTop: 6,
    },
    routersList: {
      gap: 14,
    },
    routerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingLeft: 6,
      paddingRight: spacing.sm,
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      overflow: 'hidden',
    },
    routerLeft: {
      width: 66,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    routerImgWrap: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      flexShrink: 0,
    },
    routerImg: { width: 48, height: 48 },
    routerImgOffline: { opacity: 0.65 },
    routerFallbackIcon: {
      width: 48,
      height: 48,
      borderRadius: radii.lg,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusDot: {
      width: 11,
      height: 11,
      borderRadius: 5.5,
      borderWidth: 2,
      borderColor: c.cardBg,
      position: 'absolute',
      top: 0,
      right: 0,
    },
    statusDotOnline: { backgroundColor: c.success },
    statusDotOffline: { backgroundColor: c.textDim },
    routerName: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      textAlign: 'center',
      width: '100%',
      ...fonts.medium,
    },
    connectingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statsPanel: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    statCol: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'column',
      justifyContent: 'center',
    },
    statItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minWidth: 0,
    },
    statItemDivider: {
      marginTop: spacing.xs,
      paddingTop: spacing.xs,
      borderTopWidth: 1,
      borderTopColor: c.glassBorder,
    },
    statLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 1,
    },
    statLabel: {
      fontSize: 9.5,
      color: c.textMuted,
      ...fonts.regular,
    },
    statVal: {
      fontSize: fontSizes['3xs'],
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      flexShrink: 0,
      ...fonts.medium,
    },
    ringsCol: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    dropdownOverlay: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 40,
      backgroundColor: c.modalOverlay,
    },
    dropdownMenu: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.modalBg,
      padding: 6,
      gap: spacing.xxs,
    },
    dropdownItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderRadius: radii.md,
    },
    dropdownItemActive: {
      backgroundColor: c.primaryBgSubtle,
    },
    dropdownItemText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.semibold,
    },
    dropdownItemTextActive: {
      color: c.primaryText,
      ...fonts.bold,
    },
  });
