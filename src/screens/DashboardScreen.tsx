import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { RouterConfig } from '../store';
import { RouterStatusResponse, formatUptimeAPI } from '../api';
import { cleanDisplayName, getRouterAsset } from '../lib/helpers';
import { CircularRing, SemiCircleArc } from '../components/Gauges';

export type RouterTabKey = 'home' | 'vouchers' | 'profiles' | 'revenue' | 'users' | 'settings';

interface DashboardScreenProps {
  router: RouterConfig | null;
  status: RouterStatusResponse | null;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: RouterTabKey) => void;
  onOpenDevices: () => void;
}

const QUICK_ACTIONS: Array<{
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  target: RouterTabKey | 'devices';
}> = [
  { key: 'vouchers', label: 'Vouchers', icon: 'ticket-outline', target: 'vouchers' },
  { key: 'profiles', label: 'Profiles', icon: 'layers-outline', target: 'profiles' },
  { key: 'revenue', label: 'Revenue', icon: 'trending-up-outline', target: 'revenue' },
  { key: 'users', label: 'Users', icon: 'people-outline', target: 'users' },
  { key: 'devices', label: 'Devices', icon: 'laptop-outline', target: 'devices' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline', target: 'settings' },
];

export default function DashboardScreen({
  router,
  status,
  onRefresh,
  onNavigateTab,
  onOpenDevices,
}: DashboardScreenProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const isConnected = Boolean(status?.online || status?.status === 'online');
  const routerName = cleanDisplayName(
    router?.name || router?.wifiName || status?.wifiName,
    router?.id || 'MikroTik'
  );
  const routerImg = useMemo(() => getRouterAsset(router), [router]);

  const cpuVal = useMemo(() => {
    if (!isConnected) return 0;
    const raw = status?.cpuLoad ?? (status?.resources ? Number(status.resources['cpu-load']) : null);
    if (raw == null || isNaN(Number(raw))) return 0;
    return Math.min(100, Math.max(0, Math.round(Number(raw))));
  }, [isConnected, status]);

  const toFiniteNum = (val: unknown): number | null => {
    if (val == null || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const { memUsed, memTotal, memPct } = useMemo(() => {
    const total = toFiniteNum(status?.totalMemory ?? status?.resources?.['total-memory']);
    const free = toFiniteNum(status?.freeMemory ?? status?.resources?.['free-memory']);
    if (!isConnected || total == null || free == null || total <= 0) {
      return { memUsed: null, memTotal: null, memPct: null };
    }
    const usedMB = Math.max(0, Math.round((total - free) / (1024 * 1024)));
    const totalMB = Math.round(total / (1024 * 1024));
    const pct = Math.min(100, Math.max(0, Math.round(((total - free) / total) * 100)));
    return { memUsed: usedMB, memTotal: totalMB, memPct: pct };
  }, [isConnected, status]);

  const tempNum = useMemo(() => {
    if (!isConnected) return null;
    if (status?.temperature != null) return toFiniteNum(status.temperature);
    const h = status?.health;
    if (Array.isArray(h)) {
      const t = h.find((i: any) => i.name === 'temperature' || i.name === 'cpu-temperature');
      return t ? toFiniteNum(t.value) : null;
    }
    const val = h?.temperature ?? h?.['cpu-temperature'];
    return toFiniteNum(val);
  }, [isConnected, status]);

  const uptimeStr = isConnected
    ? formatUptimeAPI(status?.uptime || status?.uptime_display || status?.resources?.uptime)
    : '—';

  const ssid = status?.wifiName || router?.wifiName || null;

  const routerTime = useMemo(() => {
    const tz = status?.timezone || router?.timezone;
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: tz || undefined,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);
    } catch {
      return null;
    }
  }, [now, status?.timezone, router?.timezone]);

  const routerDate = useMemo(() => {
    const tz = status?.timezone || router?.timezone;
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: tz || undefined,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(now);
    } catch {
      return null;
    }
  }, [now, status?.timezone, router?.timezone]);

  const getTierColor = (val: number, warnAt: number, critAt: number) => {
    if (val >= critAt) return colors.danger;
    if (val >= warnAt) return colors.warning;
    return colors.primary;
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const tempPct = isConnected && tempNum != null ? Math.min(100, Math.max(0, tempNum)) : 0;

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
      showsVerticalScrollIndicator={false}
    >
      {/* Hero Router Showcase (matches Dashboard.css .dash-hero-card) */}
      <View style={s.heroCard}>
        <View style={s.heroVisual}>
          {routerImg ? (
            <Image
              source={routerImg}
              style={[s.heroImg, !isConnected && s.heroImgOffline]}
              resizeMode="contain"
            />
          ) : (
            <View style={s.heroImgFallback}>
              <Ionicons name="hardware-chip-outline" size={28} color={colors.primary} />
            </View>
          )}
        </View>

        <View style={s.heroContent}>
          <View style={s.heroTopRow}>
            <View style={s.heroTitleCol}>
              <View style={s.statusLine}>
                <View
                  style={[
                    s.statusDot,
                    isConnected ? s.statusDotOnline : s.statusDotOffline,
                  ]}
                />
                <Text style={s.statusText}>{isConnected ? 'Online' : 'Offline'}</Text>
                {router?.model ? (
                  <>
                    <Text style={s.statusDotSep}>·</Text>
                    <Text style={s.modelText}>{router.model.toUpperCase()}</Text>
                  </>
                ) : null}
              </View>
              <Text style={s.heroTitle} numberOfLines={1}>
                {routerName}
              </Text>
            </View>

            {isConnected && routerTime ? (
              <View style={s.clockBox}>
                <Text style={s.clockTime}>{routerTime}</Text>
                {routerDate ? <Text style={s.clockDate}>{routerDate}</Text> : null}
              </View>
            ) : null}
          </View>

          <View style={s.heroMetaRow}>
            <View style={s.heroMetaItem}>
              <Text style={s.heroMetaLabel}>Uptime</Text>
              <Text style={s.heroMetaVal}>{uptimeStr}</Text>
            </View>
            {ssid ? (
              <View style={s.heroMetaItem}>
                <Text style={s.heroMetaLabel}>SSID</Text>
                <Text style={s.heroMetaVal} numberOfLines={1}>
                  {ssid}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* System Health Section (flexes to fill available height cleanly without scrolling) */}
      <View style={s.healthSection}>
        <View style={s.sectionHeader}>
          <Ionicons name="pulse-outline" size={13} color={colors.primaryText} />
          <Text style={s.sectionTitle}>SYSTEM HEALTH</Text>
        </View>

        <View style={s.bentoRows}>
          <View style={s.bentoRow}>
            {/* CPU Semi-Circular Arc Gauge Card */}
            <View style={s.gaugeCard}>
              <View style={s.gaugeHead}>
                <Text style={s.gaugeLabel}>CPU</Text>
                <Ionicons name="hardware-chip-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={s.gaugeCenter}>
                <SemiCircleArc
                  width={98}
                  strokeWidth={8}
                  percent={isConnected ? cpuVal : 0}
                  color={getTierColor(cpuVal, 60, 80)}
                  trackColor={colors.secondary}
                  centerText={isConnected ? `${cpuVal}%` : '—'}
                  textColor={colors.foreground}
                  fontSize={fontSizes.lg}
                />
              </View>
              <Text style={s.gaugeSub} numberOfLines={1}>
                {status?.resources?.['board-name'] || 'MikroTik'}
              </Text>
            </View>

            {/* RAM Circular Ring Gauge Card */}
            <View style={s.gaugeCard}>
              <View style={s.gaugeHead}>
                <Text style={s.gaugeLabel}>RAM</Text>
                <Ionicons name="analytics-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={s.gaugeCenter}>
                <CircularRing
                  size={68}
                  strokeWidth={7}
                  percent={isConnected && memPct != null ? memPct : 0}
                  color={getTierColor(memPct ?? 0, 75, 90)}
                  trackColor={colors.secondary}
                  centerText={isConnected && memPct != null ? `${memPct}%` : '—'}
                  centerFontSize={fontSizes.base}
                  textColor={colors.foreground}
                />
              </View>
              <Text style={s.gaugeSub} numberOfLines={1}>
                {isConnected && memUsed != null && memTotal != null ? `${memUsed} / ${memTotal} MB` : '—'}
              </Text>
            </View>
          </View>

          <View style={s.bentoRow}>
            {/* Active Sessions Hero Card */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => onNavigateTab('users')}
              style={s.gaugeCard}
            >
              <View style={s.gaugeHead}>
                <Text style={s.gaugeLabel}>USERS</Text>
                <Ionicons name="people-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={s.gaugeCenter}>
                <Text style={s.heroMetricNum}>
                  {isConnected ? status?.activeUsers ?? 0 : '—'}
                </Text>
              </View>
              <Text style={s.gaugeSub} numberOfLines={1}>
                {isConnected && ssid ? ssid : '—'}
              </Text>
            </TouchableOpacity>

            {/* Temperature Scale Card */}
            <View style={s.gaugeCard}>
              <View style={s.gaugeHead}>
                <Text style={s.gaugeLabel}>TEMP</Text>
                <Ionicons name="thermometer-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={s.gaugeCenter}>
                <Text style={s.heroMetricNum}>
                  {isConnected && tempNum != null ? `${tempNum}°C` : '—'}
                </Text>
              </View>
              <View style={s.tempTrack}>
                <View
                  style={[
                    s.tempFill,
                    {
                      width: `${tempPct}%`,
                      backgroundColor: getTierColor(tempNum ?? 0, 55, 70),
                    },
                  ]}
                />
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Quick Actions */}
      <View style={s.actionsSection}>
        <View style={s.sectionHeader}>
          <Ionicons name="ticket-outline" size={13} color={colors.primaryText} />
          <Text style={s.sectionTitle}>QUICK ACTIONS</Text>
        </View>

        <View style={s.actionsGrid}>
          {QUICK_ACTIONS.map((item) => (
            <TouchableOpacity
              key={item.key}
              activeOpacity={0.75}
              onPress={() => {
                if (item.target === 'devices') onOpenDevices();
                else onNavigateTab(item.target);
              }}
              style={s.actionCard}
            >
              <View style={s.actionIconBox}>
                <Ionicons name={item.icon} size={16} color={colors.primaryText} />
              </View>
              <Text style={s.actionLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: {
      flex: 1,
      backgroundColor: c.background,
    },
    container: {
      flexGrow: 1,
      paddingHorizontal: 10,
      paddingVertical: 10,
      gap: 10,
    },
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: spacing.md,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    heroVisual: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    heroImg: {
      width: 58,
      height: 58,
    },
    heroImgOffline: {
      opacity: 0.5,
    },
    heroImgFallback: {
      width: 52,
      height: 52,
      borderRadius: radii.xl,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroContent: {
      flex: 1,
      minWidth: 0,
      gap: 6,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    heroTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    statusLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 1,
    },
    statusDot: {
      width: 7,
      height: 7,
      borderRadius: radii.xs,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.7,
      shadowRadius: 4,
    },
    statusDotOnline: {
      backgroundColor: c.successText,
      shadowColor: c.success,
    },
    statusDotOffline: {
      backgroundColor: c.dangerText,
      shadowColor: 'transparent',
    },
    statusText: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.semibold,
    },
    statusDotSep: {
      color: c.textDim,
      fontSize: fontSizes['2xs'],
    },
    modelText: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.bold,
    },
    heroTitle: {
      fontSize: fontSizes.lg,
      color: c.foreground,
      letterSpacing: -0.3,
      ...fonts.extrabold,
    },
    clockBox: {
      alignItems: 'flex-end',
    },
    clockTime: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.semibold,
    },
    clockDate: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    heroMetaRow: {
      flexDirection: 'row',
      gap: 14,
      paddingTop: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
    },
    heroMetaItem: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 5,
      minWidth: 0,
    },
    heroMetaLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    heroMetaVal: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      ...fonts.semibold,
    },
    healthSection: {
      flex: 1,
      gap: 6,
    },
    actionsSection: {
      gap: 6,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    sectionTitle: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      letterSpacing: 0.6,
      ...fonts.semibold,
    },
    bentoRows: {
      flex: 1,
      gap: spacing.sm,
    },
    bentoRow: {
      flex: 1,
      flexDirection: 'row',
      gap: spacing.sm,
    },
    gaugeCard: {
      flex: 1,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: 10,
      minHeight: 112,
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    gaugeHead: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    gaugeLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      letterSpacing: 0.4,
      ...fonts.semibold,
    },
    gaugeCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xxs,
    },
    heroMetricNum: {
      fontSize: fontSizes['3xl'],
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      letterSpacing: -0.5,
      ...fonts.bold,
    },
    tempTrack: {
      width: '100%',
      height: 7,
      borderRadius: radii.xs,
      backgroundColor: c.secondary,
      overflow: 'hidden',
    },
    tempFill: {
      height: '100%',
      borderRadius: radii.xs,
    },
    gaugeSub: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      textAlign: 'center',
      ...fonts.medium,
    },
    actionsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    actionCard: {
      width: '31%',
      flexGrow: 1,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      paddingVertical: 9,
      paddingHorizontal: 6,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    actionIconBox: {
      width: 30,
      height: 30,
      borderRadius: radii.md,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionLabel: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      ...fonts.bold,
    },
  });
