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
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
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

  const { memUsed, memTotal, memPct } = useMemo(() => {
    const total = status?.totalMemory ?? (status?.resources ? Number(status.resources['total-memory']) : null);
    const free = status?.freeMemory ?? (status?.resources ? Number(status.resources['free-memory']) : null);
    if (!isConnected || total == null || free == null || total <= 0) {
      return { memUsed: null, memTotal: null, memPct: null };
    }
    const usedMB = Math.round((total - free) / (1024 * 1024));
    const totalMB = Math.round(total / (1024 * 1024));
    const pct = Math.min(100, Math.max(0, Math.round(((total - free) / total) * 100)));
    return { memUsed: usedMB, memTotal: totalMB, memPct: pct };
  }, [isConnected, status]);

  const tempNum = useMemo(() => {
    if (!isConnected) return null;
    if (status?.temperature != null) return Number(status.temperature);
    const h = status?.health;
    if (Array.isArray(h)) {
      const t = h.find((i: any) => i.name === 'temperature' || i.name === 'cpu-temperature');
      return t ? Number(t.value) : null;
    }
    const val = h?.temperature ?? h?.['cpu-temperature'];
    return val != null ? Number(val) : null;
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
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
      <View style={[local.heroCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
        <View style={local.heroVisual}>
          {routerImg ? (
            <Image
              source={routerImg}
              style={[local.heroImg, !isConnected && { opacity: 0.5 }]}
              resizeMode="contain"
            />
          ) : (
            <View style={[local.heroImgFallback, { backgroundColor: colors.secondary }]}>
              <Ionicons name="hardware-chip-outline" size={28} color={colors.primary} />
            </View>
          )}
        </View>

        <View style={local.heroContent}>
          <View style={local.heroTopRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={local.statusLine}>
                <View
                  style={[
                    local.statusDot,
                    {
                      backgroundColor: isConnected ? colors.successText : colors.dangerText,
                      shadowColor: isConnected ? colors.success : 'transparent',
                    },
                  ]}
                />
                <Text style={[local.statusText, { color: colors.textMuted }]}>
                  {isConnected ? 'Online' : 'Offline'}
                </Text>
                {router?.model ? (
                  <>
                    <Text style={{ color: colors.textDim, fontSize: fontSizes['2xs'] }}>·</Text>
                    <Text style={[local.modelText, { color: colors.textMuted }]}>
                      {router.model.toUpperCase()}
                    </Text>
                  </>
                ) : null}
              </View>
              <Text style={[local.heroTitle, { color: colors.foreground }]} numberOfLines={1}>
                {routerName}
              </Text>
            </View>

            {isConnected && routerTime ? (
              <View style={local.clockBox}>
                <Text style={[local.clockTime, { color: colors.foreground }]}>{routerTime}</Text>
                {routerDate ? (
                  <Text style={[local.clockDate, { color: colors.textMuted }]}>{routerDate}</Text>
                ) : null}
              </View>
            ) : null}
          </View>

          <View style={[local.heroMetaRow, { borderTopColor: colors.glassBorder }]}>
            <View style={local.heroMetaItem}>
              <Text style={[local.heroMetaLabel, { color: colors.textMuted }]}>Uptime</Text>
              <Text style={[local.heroMetaVal, { color: colors.foreground }]}>{uptimeStr}</Text>
            </View>
            {ssid ? (
              <View style={local.heroMetaItem}>
                <Text style={[local.heroMetaLabel, { color: colors.textMuted }]}>SSID</Text>
                <Text style={[local.heroMetaVal, { color: colors.foreground }]} numberOfLines={1}>
                  {ssid}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* System Health Section (flexes to fill available height cleanly without scrolling) */}
      <View style={local.healthSection}>
        <View style={local.sectionHeader}>
          <Ionicons name="pulse-outline" size={13} color={colors.primaryText} />
          <Text style={[local.sectionTitle, { color: colors.textMuted }]}>SYSTEM HEALTH</Text>
        </View>

        <View style={local.bentoRows}>
          <View style={local.bentoRow}>
            {/* CPU Semi-Circular Arc Gauge Card */}
            <View style={[local.gaugeCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              <View style={local.gaugeHead}>
                <Text style={[local.gaugeLabel, { color: colors.textMuted }]}>CPU</Text>
                <Ionicons name="hardware-chip-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={local.gaugeCenter}>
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
              <Text style={[local.gaugeSub, { color: colors.textMuted }]} numberOfLines={1}>
                {status?.resources?.['board-name'] || 'MikroTik'}
              </Text>
            </View>

            {/* RAM Circular Ring Gauge Card */}
            <View style={[local.gaugeCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              <View style={local.gaugeHead}>
                <Text style={[local.gaugeLabel, { color: colors.textMuted }]}>RAM</Text>
                <Ionicons name="analytics-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={local.gaugeCenter}>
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
              <Text style={[local.gaugeSub, { color: colors.textMuted }]} numberOfLines={1}>
                {isConnected && memUsed != null && memTotal != null ? `${memUsed} / ${memTotal} MB` : '—'}
              </Text>
            </View>
          </View>

          <View style={local.bentoRow}>
            {/* Active Sessions Hero Card */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => onNavigateTab('users')}
              style={[local.gaugeCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
            >
              <View style={local.gaugeHead}>
                <Text style={[local.gaugeLabel, { color: colors.textMuted }]}>USERS</Text>
                <Ionicons name="people-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={local.gaugeCenter}>
                <Text style={[local.heroMetricNum, { color: colors.foreground }]}>
                  {isConnected ? status?.activeUsers ?? 0 : '—'}
                </Text>
              </View>
              <Text style={[local.gaugeSub, { color: colors.textMuted }]} numberOfLines={1}>
                {isConnected && ssid ? ssid : '—'}
              </Text>
            </TouchableOpacity>

            {/* Temperature Scale Card */}
            <View style={[local.gaugeCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              <View style={local.gaugeHead}>
                <Text style={[local.gaugeLabel, { color: colors.textMuted }]}>TEMP</Text>
                <Ionicons name="thermometer-outline" size={14} color={colors.textMuted} />
              </View>
              <View style={local.gaugeCenter}>
                <Text style={[local.heroMetricNum, { color: colors.foreground }]}>
                  {isConnected && tempNum != null ? `${tempNum}°C` : '—'}
                </Text>
              </View>
              <View style={[local.tempTrack, { backgroundColor: colors.secondary }]}>
                <View
                  style={[
                    local.tempFill,
                    {
                      width: `${isConnected && tempNum != null ? Math.min(100, Math.max(0, tempNum)) : 0}%`,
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
      <View style={local.actionsSection}>
        <View style={local.sectionHeader}>
          <Ionicons name="ticket-outline" size={13} color={colors.primaryText} />
          <Text style={[local.sectionTitle, { color: colors.textMuted }]}>QUICK ACTIONS</Text>
        </View>

        <View style={local.actionsGrid}>
          {QUICK_ACTIONS.map((item) => (
            <TouchableOpacity
              key={item.key}
              activeOpacity={0.75}
              onPress={() => {
                if (item.target === 'devices') onOpenDevices();
                else onNavigateTab(item.target);
              }}
              style={[local.actionCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
            >
              <View
                style={[
                  local.actionIconBox,
                  { backgroundColor: colors.primaryBgSubtle },
                ]}
              >
                <Ionicons name={item.icon} size={16} color={colors.primaryText} />
              </View>
              <Text style={[local.actionLabel, { color: colors.foreground }]} numberOfLines={1}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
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
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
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
  heroImgFallback: {
    width: 52,
    height: 52,
    borderRadius: 12,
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
    gap: 8,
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
    borderRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 4,
  },
  statusText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  modelText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  heroTitle: {
    fontSize: fontSizes.lg,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    letterSpacing: -0.3,
  },
  clockBox: {
    alignItems: 'flex-end',
  },
  clockTime: {
    fontSize: fontSizes.sm,
    fontVariant: ['tabular-nums'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  clockDate: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  heroMetaRow: {
    flexDirection: 'row',
    gap: 14,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  heroMetaItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    minWidth: 0,
  },
  heroMetaLabel: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  heroMetaVal: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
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
    letterSpacing: 0.6,
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  bentoRows: {
    flex: 1,
    gap: 8,
  },
  bentoRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  gaugeCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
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
    letterSpacing: 0.4,
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  gaugeCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  heroMetricNum: {
    fontSize: fontSizes['3xl'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  tempTrack: {
    width: '100%',
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  tempFill: {
    height: '100%',
    borderRadius: 4,
  },
  gaugeSub: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    textAlign: 'center',
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  actionCard: {
    width: '31%',
    flexGrow: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  actionIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
});
