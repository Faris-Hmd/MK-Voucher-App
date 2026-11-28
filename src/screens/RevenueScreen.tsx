import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import { fetchRevenueStatsAPI, RevenueStatsResponse } from '../api';
import { formatCurrency } from '../lib/helpers';

export default function RevenueScreen() {
  const { colors, styles } = useTheme();
  const [range, setRange] = useState<'last30' | 'last7' | 'all'>('last30');
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<RevenueStatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);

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
    if (!isRef) setLoading(true);
    setError(null);
    try {
      const res = await fetchRevenueStatsAPI(dateBounds.startDate, dateBounds.endDate);
      setData(res);
      setSelectedBarIdx(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load revenue statistics');
    } finally {
      setLoading(false);
      setRefreshing(false);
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
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); loadStats(true); }}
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
      <View style={local.segmentRow}>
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
              style={[
                local.segmentBtn,
                { backgroundColor: active ? colors.primary : colors.cardBg, borderColor: active ? colors.primary : colors.glassBorder },
              ]}
            >
              <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: active ? colors.white : colors.textMuted }}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={local.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={[styles.card, { alignItems: 'center', gap: 10, paddingVertical: 24 }]}>
          <Ionicons name="alert-circle-outline" size={32} color={colors.danger} />
          <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, fontSize: fontSizes.base }}>{error}</Text>
          <TouchableOpacity onPress={() => loadStats()} style={styles.button}>
            <Text style={styles.buttonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* 4 KPI Cards */}
          <View style={local.kpiGrid}>
            <StatCard icon="cash-outline" label="Total Revenue" value={formatCurrency(totalRev)} iconColor={colors.successText} />
            <StatCard icon="ticket-outline" label="Vouchers Sold" value={totalVouchers} iconColor={colors.primaryText} />
            <StatCard icon="pricetag-outline" label="Avg Price" value={formatCurrency(avgPrice)} iconColor={colors.warningText} />
            <StatCard icon="calendar-outline" label="Daily Avg" value={formatCurrency(avgDaily)} />
          </View>

          {/* Daily Revenue Bar Chart */}
          <View style={styles.card}>
            <View style={local.cardHead}>
              <Text style={[local.cardTitle, { color: colors.foreground }]}>Daily Trend</Text>
              {selectedBarIdx !== null && dailyBars[selectedBarIdx] ? (
                <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.primaryText }}>
                  {dailyBars[selectedBarIdx].date}: {formatCurrency(dailyBars[selectedBarIdx].revenue)} ({dailyBars[selectedBarIdx].count})
                </Text>
              ) : null}
            </View>

            {dailyBars.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: fontSizes.xs, textAlign: 'center', paddingVertical: 20 }}>
                No sales data in this period.
              </Text>
            ) : (
              <View style={local.chartWrap}>
                {dailyBars.map((d, i) => {
                  const pct = Math.max(6, Math.round((d.revenue / maxBarRev) * 100));
                  const isSel = selectedBarIdx === i;
                  const dayLabel = d.date.split('-').slice(-1)[0];
                  return (
                    <TouchableOpacity
                      key={d.date}
                      onPress={() => setSelectedBarIdx(isSel ? null : i)}
                      style={local.barCol}
                      activeOpacity={0.75}
                    >
                      <View style={local.barTrack}>
                        <View
                          style={[
                            local.barFill,
                            {
                              height: `${pct}%`,
                              backgroundColor: isSel ? colors.success : colors.primary,
                            },
                          ]}
                        />
                      </View>
                      <Text style={{ fontSize: fontSizes['3xs'], color: isSel ? colors.foreground : colors.textMuted, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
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
              <Text style={[local.cardTitle, { color: colors.foreground, marginBottom: 10 }]}>By Profile</Text>
              <View style={{ gap: 10 }}>
                {profileBreakdown.map((item, idx) => (
                  <View key={item.profile} style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.foreground }}>{item.profile}</Text>
                      <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, color: colors.foreground }}>
                        {formatCurrency(item.revenue)} · {item.count}
                      </Text>
                    </View>
                    <View style={[local.progressTrack, { backgroundColor: colors.secondary }]}>
                      <View
                        style={{
                          width: `${Math.min(100, Math.max(4, item.percentage || 0))}%`,
                          height: '100%',
                          backgroundColor: profileColors[idx % profileColors.length],
                          borderRadius: 3,
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Period Breakdown */}
          <View style={styles.card}>
            <View style={[local.cardHead, { marginBottom: 10 }]}>
              <Text style={[local.cardTitle, { color: colors.foreground }]}>Period Breakdown</Text>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setViewMode(m)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: viewMode === m ? colors.primary : colors.secondary,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: fontSizes['3xs'],
                        fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
                        color: viewMode === m ? colors.white : colors.textMuted,
                        textTransform: 'capitalize',
                      }}
                    >
                      {m}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {periodRows.length === 0 ? (
              <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted }}>No records available.</Text>
            ) : (
              periodRows.map((row, idx) => (
                <View
                  key={`${row.label}_${idx}`}
                  style={[
                    local.periodRow,
                    idx < periodRows.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.glassBorder,
                    },
                  ]}
                >
                  <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, color: colors.foreground }}>{row.label}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ fontSize: fontSizes['2xs'], color: colors.textMuted }}>{row.count} cards</Text>
                    <Text style={{ fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, color: colors.successText }}>
                      {formatCurrency(row.revenue)}
                    </Text>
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

const local = StyleSheet.create({
  container: { padding: 12, paddingBottom: 28 },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  center: { paddingVertical: 40, alignItems: 'center' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false},
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 120,
    gap: 4,
    paddingTop: 8,
  },
  barCol: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '72%',
    borderRadius: 4,
  },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  periodRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
});
