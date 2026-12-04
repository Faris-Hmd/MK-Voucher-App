import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import { fetchRevenueStatsAPI, RevenueStatsResponse } from '../api';
import { formatCurrency } from '../lib/helpers';

export default function RevenueScreen() {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [range, setRange] = useState<'last30' | 'last7' | 'all'>('last30');
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<RevenueStatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);
  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const dateBounds = useMemo(() => {
    if (range === 'all') return { startDate: undefined, endDate: undefined };
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - (range === 'last7' ? 7 : 30));
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
    };
  }, [range]);

  const loadStats = useCallback(async (isRef = false) => {
    const reqId = ++reqIdRef.current;
    if (!isRef) setLoading(true);
    setError(null);
    try {
      const res = await fetchRevenueStatsAPI(dateBounds.startDate, dateBounds.endDate);
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      setData(res);
      setSelectedBarIdx(null);
    } catch (e: any) {
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      setError(e?.message || 'Failed to load revenue statistics');
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [dateBounds]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const dailyBars = useMemo(() => {
    const raw = data?.daily || [];
    return raw.slice(-14).map((d) => ({
      date: d.date,
      revenue: Number(d.revenue || 0),
      count: Number(d.count ?? d.vouchers ?? 0),
    }));
  }, [data]);

  const maxBarRev = useMemo(
    () => Math.max(...dailyBars.map((d) => d.revenue), 1),
    [dailyBars]
  );

  const profileBreakdown = useMemo(() => {
    if (Array.isArray(data?.profiles) && data!.profiles.length > 0) {
      return data!.profiles;
    }
    if (data?.profilesSummary) {
      const total = Math.max(1, Number(data.totalRevenue || 0));
      return Object.entries(data.profilesSummary).map(([profile, val]) => ({
        profile,
        revenue: Number(val.revenue || 0),
        count: Number(val.vouchers || 0),
        percentage: Math.round((Number(val.revenue || 0) / total) * 100),
      }));
    }
    return [];
  }, [data]);

  const periodRows = useMemo(() => {
    if (!data) return [];
    if (viewMode === 'weekly' && Array.isArray(data.weekly)) {
      return data.weekly.map((w) => ({ label: w.label, revenue: w.revenue, count: w.count }));
    }
    if (viewMode === 'monthly' && Array.isArray(data.monthly)) {
      return data.monthly.map((m) => ({ label: m.label, revenue: m.revenue, count: m.count }));
    }
    return [...(data.daily || [])]
      .reverse()
      .slice(0, 20)
      .map((d) => ({ label: d.date, revenue: d.revenue, count: d.count ?? d.vouchers ?? 0 }));
  }, [data, viewMode]);

  const totalRev = Number(data?.totalRevenue || 0);
  const totalVouchers = Number(data?.totalVouchers || 0);
  const avgPrice = totalVouchers > 0 ? totalRev / totalVouchers : 0;
  const avgDaily = dailyBars.length > 0 ? totalRev / Math.max(1, (data?.daily || []).length) : 0;

  const profileColors = [colors.primary, colors.success, colors.warning, colors.primaryText, colors.successText];

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadStats(true);
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      <PageHeaderCard
        icon="trending-up-outline"
        title="Revenue"
        subtitle="Sales analytics & voucher reports"
      />

      {/* Range Selector */}
      <View style={s.segmentRow}>
        {([
          { key: 'last7', label: '7 Days' },
          { key: 'last30', label: '30 Days' },
          { key: 'all', label: 'All Time' },
        ] as const).map((item) => {
          const active = range === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setRange(item.key)}
              style={[s.segmentBtn, active && s.segmentBtnActive]}
            >
              <Text style={[s.segmentText, active && s.segmentTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={[styles.card, s.errorCard]}>
          <Ionicons name="alert-circle-outline" size={32} color={colors.danger} />
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadStats()} style={styles.button}>
            <Text style={styles.buttonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* 4 KPI Cards */}
          <View style={s.kpiGrid}>
            <StatCard icon="cash-outline" label="Total Revenue" value={formatCurrency(totalRev)} iconColor={colors.successText} />
            <StatCard icon="ticket-outline" label="Vouchers Sold" value={totalVouchers} iconColor={colors.primaryText} />
            <StatCard icon="pricetag-outline" label="Avg Price" value={formatCurrency(avgPrice)} iconColor={colors.warningText} />
            <StatCard icon="calendar-outline" label="Daily Avg" value={formatCurrency(avgDaily)} />
          </View>

          {/* Daily Revenue Bar Chart */}
          <View style={styles.card}>
            <View style={s.cardHead}>
              <Text style={s.cardTitle}>Daily Trend</Text>
              {selectedBarIdx !== null && dailyBars[selectedBarIdx] ? (
                <Text style={s.selectedBarText}>
                  {dailyBars[selectedBarIdx].date}: {formatCurrency(dailyBars[selectedBarIdx].revenue)} ({dailyBars[selectedBarIdx].count})
                </Text>
              ) : null}
            </View>

            {dailyBars.length === 0 ? (
              <Text style={s.emptyChartText}>No sales data in this period.</Text>
            ) : (
              <View style={s.chartWrap}>
                {dailyBars.map((d, i) => {
                  const pct = Math.max(6, Math.round((d.revenue / maxBarRev) * 100));
                  const isSel = selectedBarIdx === i;
                  const dayLabel = d.date.split('-').slice(-1)[0];
                  return (
                    <TouchableOpacity
                      key={d.date}
                      onPress={() => setSelectedBarIdx(isSel ? null : i)}
                      style={s.barCol}
                      activeOpacity={0.75}
                    >
                      <View style={s.barTrack}>
                        <View
                          style={[
                            s.barFill,
                            isSel && s.barFillSelected,
                            { height: `${pct}%` },
                          ]}
                        />
                      </View>
                      <Text style={[s.barLabel, isSel && s.barLabelSelected]}>
                        {dayLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Profile Breakdown */}
          {profileBreakdown.length > 0 ? (
            <View style={styles.card}>
              <Text style={[s.cardTitle, s.cardTitleGap]}>By Profile</Text>
              <View style={s.profileList}>
                {profileBreakdown.map((item, idx) => (
                  <View key={item.profile} style={s.profileItem}>
                    <View style={s.profileHeaderRow}>
                      <Text style={s.profileName}>{item.profile}</Text>
                      <Text style={s.profileRev}>
                        {formatCurrency(item.revenue)} · {item.count}
                      </Text>
                    </View>
                    <View style={s.progressTrack}>
                      <View
                        style={[
                          s.progressFill,
                          {
                            width: `${Math.min(100, Math.max(4, item.percentage || 0))}%`,
                            backgroundColor: profileColors[idx % profileColors.length],
                          },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Period Breakdown */}
          <View style={styles.card}>
            <View style={[s.cardHead, s.cardHeadTight]}>
              <Text style={s.cardTitle}>Period Breakdown</Text>
              <View style={s.modeRow}>
                {(['daily', 'weekly', 'monthly'] as const).map((m) => {
                  const active = viewMode === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setViewMode(m)}
                      style={[s.modePill, active && s.modePillActive]}
                    >
                      <Text style={[s.modePillText, active && s.modePillTextActive]}>{m}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {periodRows.length === 0 ? (
              <Text style={s.emptyPeriodText}>No records available.</Text>
            ) : (
              periodRows.map((row, idx) => (
                <View
                  key={`${row.label}_${idx}`}
                  style={[s.periodRow, idx < periodRows.length - 1 && s.periodRowBorder]}
                >
                  <Text style={s.periodLabel}>{row.label}</Text>
                  <View style={s.periodRight}>
                    <Text style={s.periodCount}>{row.count} cards</Text>
                    <Text style={s.periodRev}>{formatCurrency(row.revenue)}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: 28 },
    segmentRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
    segmentBtn: {
      flex: 1,
      paddingVertical: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      alignItems: 'center',
    },
    segmentBtnActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    segmentText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.bold,
    },
    segmentTextActive: {
      color: c.white,
    },
    center: { paddingVertical: 40, alignItems: 'center' },
    errorCard: {
      alignItems: 'center',
      gap: 10,
      paddingVertical: spacing['2xl'],
    },
    errorText: {
      color: c.foreground,
      fontSize: fontSizes.base,
      ...fonts.bold,
    },
    kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
    cardHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    cardHeadTight: { marginBottom: 10 },
    cardTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.extrabold,
    },
    cardTitleGap: { marginBottom: 10 },
    selectedBarText: {
      fontSize: fontSizes.xs,
      color: c.primaryText,
      ...fonts.bold,
    },
    emptyChartText: {
      color: c.textMuted,
      fontSize: fontSizes.xs,
      textAlign: 'center',
      paddingVertical: spacing.xl,
      ...fonts.regular,
    },
    chartWrap: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      height: 120,
      gap: spacing.xs,
      paddingTop: spacing.sm,
    },
    barCol: {
      flex: 1,
      height: '100%',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xs,
    },
    barTrack: {
      flex: 1,
      width: '100%',
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    barFill: {
      width: '72%',
      borderRadius: radii.xs,
      backgroundColor: c.primary,
    },
    barFillSelected: {
      backgroundColor: c.success,
    },
    barLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.bold,
    },
    barLabelSelected: {
      color: c.foreground,
    },
    profileList: { gap: 10 },
    profileItem: { gap: spacing.xs },
    profileHeaderRow: { flexDirection: 'row', justifyContent: 'space-between' },
    profileName: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.bold,
    },
    profileRev: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.extrabold,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: c.secondary,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
    },
    modeRow: { flexDirection: 'row', gap: spacing.xs },
    modePill: {
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.sm,
      backgroundColor: c.secondary,
    },
    modePillActive: {
      backgroundColor: c.primary,
    },
    modePillText: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      textTransform: 'capitalize',
      ...fonts.bold,
    },
    modePillTextActive: {
      color: c.white,
    },
    emptyPeriodText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.regular,
    },
    periodRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.sm,
    },
    periodRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
    },
    periodLabel: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.semibold,
    },
    periodRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    periodCount: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.regular,
    },
    periodRev: {
      fontSize: fontSizes.sm,
      color: c.successText,
      ...fonts.extrabold,
    },
  });
