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
} from '../api';
import { getRouterAsset } from '../lib/helpers';
import {
  getMemoryFleetStatuses,
  loadCachedFleetStatuses,
  saveCachedFleetStatuses,
} from '../lib/dashboardCache';
import { CircularRing } from '../components/Gauges';
import DirectProvisionScreen from './DirectProvisionScreen';

type RouterFilterMode = 'online-first' | 'default' | 'online-only';

interface RouterSelectionScreenProps {
  userEmail?: string;
  savedRouters: RouterConfig[];
  onUpdateSavedRouters: (routers: RouterConfig[]) => Promise<void>;
  onConnectRouter: (router: RouterConfig, useVpn: boolean) => Promise<boolean>;
}

const FILTER_OPTIONS: Array<{ value: RouterFilterMode; label: string }> = [
  { value: 'online-first', label: 'Online First' },
  { value: 'default', label: 'Default Order' },
  { value: 'online-only', label: 'Online Only' },
];

export default function RouterSelectionScreen({
  userEmail,
  savedRouters,
  onUpdateSavedRouters,
  onConnectRouter,
}: RouterSelectionScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [statuses, setStatuses] = useState<Record<string, any>>(
    () => getMemoryFleetStatuses() || {}
  );
  const [statusesLoaded, setStatusesLoaded] = useState<boolean>(
    () => Boolean(getMemoryFleetStatuses())
  );
  const [refreshing, setRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState<RouterFilterMode>('online-first');
  const [filterOpen, setFilterOpen] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  // Add Router Wizard
  const [directProvisionOpen, setDirectProvisionOpen] = useState(false);

  const mountedRef = React.useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchStatuses = useCallback(async () => {
    try {
      const list = await fetchAllRoutersStatusAPI();
      if (!mountedRef.current) return;
      const map: Record<string, any> = {};
      list.forEach((item: any) => {
        if (item.id) map[item.id] = item;
      });
      setStatuses(map);
      setStatusesLoaded(true);
      saveCachedFleetStatuses(map);
    } catch {
      if (mountedRef.current) setStatusesLoaded(true);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [{ profiles }] = await Promise.all([
        fetchRouterProfilesWithUserAPI(),
        fetchStatuses(),
      ]);
      if (Array.isArray(profiles)) {
        const mapped = profiles.map((p) => ({ ...p, isCloudManaged: true }));
        await onUpdateSavedRouters(mapped);
      }
    } catch (err) {
      console.warn('Failed to refresh routers:', err);
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [fetchStatuses, onUpdateSavedRouters]);

  useEffect(() => {
    let active = true;
    loadCachedFleetStatuses().then((cached) => {
      if (active && cached && Object.keys(cached).length > 0) {
        setStatuses((prev) => (Object.keys(prev).length > 0 ? prev : cached));
        setStatusesLoaded(true);
      }
    });
    fetchStatuses();
    const interval = setInterval(fetchStatuses, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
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

  const fleetStats = useMemo(() => {
    let onlineCount = 0;
    let totalUsers = 0;
    let ramSum = 0;
    let ramCount = 0;

    savedRouters.forEach((router) => {
      const st = router.id ? statuses[router.id] : undefined;
      const isOnline = Boolean(st?.online || st?.status === 'online');
      if (isOnline) {
        onlineCount += 1;
        totalUsers += Number(st?.activeUsers ?? 0) || 0;
        if (st?.totalMemory > 0 && st?.freeMemory != null) {
          const pct = Math.min(
            100,
            Math.max(0, Math.round(((st.totalMemory - st.freeMemory) / st.totalMemory) * 100))
          );
          ramSum += pct;
          ramCount += 1;
        }
      }
    });

    const avgRam = ramCount > 0 ? Math.round(ramSum / ramCount) : null;
    return {
      total: savedRouters.length,
      onlineCount,
      totalUsers,
      avgRam,
    };
  }, [savedRouters, statuses]);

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

      {/* Compact Fleet Stats Bar */}
      <View style={s.fleetBar}>
        <View style={s.fleetCell}>
          <View style={s.fleetLabelRow}>
            <View
              style={[
                s.fleetDot,
                fleetStats.onlineCount > 0 ? s.statusDotOnline : s.statusDotOffline,
              ]}
            />
            <Text style={s.fleetLabel} numberOfLines={1}>
              Online
            </Text>
          </View>
          <Text style={s.fleetValue} numberOfLines={1}>
            <Text style={fleetStats.onlineCount > 0 ? s.fleetValueSuccess : undefined}>
              {statusesLoaded ? fleetStats.onlineCount : '—'}
            </Text>
            <Text style={s.fleetValueMuted}>/{fleetStats.total}</Text>
          </Text>
        </View>

        <View style={s.fleetDivider} />

        <View style={s.fleetCell}>
          <View style={s.fleetLabelRow}>
            <Ionicons name="people-outline" size={11} color={colors.primaryText} />
            <Text style={s.fleetLabel} numberOfLines={1}>
              Active Users
            </Text>
          </View>
          <Text style={s.fleetValue} numberOfLines={1}>
            {statusesLoaded ? fleetStats.totalUsers : '—'}
          </Text>
        </View>

        <View style={s.fleetDivider} />

        <View style={s.fleetCell}>
          <View style={s.fleetLabelRow}>
            <Ionicons name="hardware-chip-outline" size={11} color={colors.textMuted} />
            <Text style={s.fleetLabel} numberOfLines={1}>
              Avg RAM
            </Text>
          </View>
          <Text
            style={[
              s.fleetValue,
              fleetStats.avgRam != null && fleetStats.avgRam >= 90
                ? s.fleetValueDanger
                : fleetStats.avgRam != null && fleetStats.avgRam >= 75
                ? s.fleetValueWarn
                : undefined,
            ]}
            numberOfLines={1}
          >
            {fleetStats.avgRam != null ? `${fleetStats.avgRam}%` : '—'}
          </Text>
        </View>
      </View>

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
    fleetBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 6,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      marginBottom: 14,
    },
    fleetCell: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 4,
    },
    fleetDivider: {
      width: StyleSheet.hairlineWidth,
      height: 28,
      backgroundColor: c.glassBorderStrong,
    },
    fleetLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    fleetDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    fleetLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    fleetValue: {
      fontSize: fontSizes.md,
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    fleetValueSuccess: {
      color: c.successText,
    },
    fleetValueWarn: {
      color: c.warningText,
    },
    fleetValueDanger: {
      color: c.dangerText,
    },
    fleetValueMuted: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.semibold,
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
