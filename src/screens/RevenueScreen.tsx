import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  RefreshControl
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fetchRevenueStatsAPI, RevenueStatsResponse } from '../api';

const { width } = Dimensions.get('window');

export default function RevenueScreen() {
  const { colors, styles } = useTheme();
  const [grouping, setGrouping] = useState<'week' | 'month'>('week');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [data, setData] = useState<RevenueStatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);

  const loadStats = async (isRef = false) => {
    if (!isRef) setLoading(true);
    setError(null);
    try {
      const stats = await fetchRevenueStatsAPI(grouping);
      setData(stats);
      if (stats.daily && stats.daily.length > 0) {
        setSelectedDayIndex(stats.daily.length - 1); // Select today by default
      } else {
        setSelectedDayIndex(null);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load revenue statistics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [grouping]);

  const onRefresh = () => {
    setRefreshing(true);
    loadStats(true);
  };

  // Helper to format date label
  const formatDateLabel = (dateStr: string, isMonth: boolean) => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      
      if (isMonth) {
        // Just return day number for month view to save space
        return date.getDate().toString();
      } else {
        // Return Day abbreviation (e.g. Wed)
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        return days[date.getDay()];
      }
    } catch {
      return dateStr;
    }
  };

  const getProfileColor = (profile: string, index: number) => {
    const profileColors = [
      '#3b82f6', // blue
      '#10b981', // green
      '#f59e0b', // amber
      '#8b5cf6', // purple
      '#ec4899', // pink
      '#06b6d4', // cyan
      '#f97316', // orange
    ];
    return profileColors[index % profileColors.length];
  };

  if (loading && !refreshing) {
    return (
      <View style={[styles.content, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ marginTop: 12, color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
          Loading revenue data...
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.content, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <Ionicons name="alert-circle-outline" size={64} color="#ef4444" />
        <Text style={{ marginTop: 16, color: colors.foreground, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
          Error Loading Revenue
        </Text>
        <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 20 }}>
          {error}
        </Text>
        <TouchableOpacity
          onPress={() => loadStats()}
          style={[styles.button, { paddingHorizontal: 20 }]}
        >
          <Text style={styles.buttonText}>Try Again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const dailyStats = data?.daily || [];
  const profilesSummary = data?.profilesSummary || {};
  const totalRevenue = data?.totalRevenue || 0;
  const totalVouchers = data?.totalVouchers || 0;

  // Calculate maximum revenue for bar chart height scaling
  const maxRevenue = Math.max(...dailyStats.map(d => d.revenue), 1);

  // Get selected day details
  const selectedDay = selectedDayIndex !== null ? dailyStats[selectedDayIndex] : null;

  return (
    <ScrollView
      style={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      {/* Grouping Selector */}
      <View style={localStyles.selectorContainer}>
        <TouchableOpacity
          style={[
            localStyles.selectorButton,
            grouping === 'week' && { backgroundColor: colors.secondary }
          ]}
          onPress={() => setGrouping('week')}
        >
          <Text style={[
            localStyles.selectorText,
            { color: grouping === 'week' ? colors.foreground : colors.textMuted, fontWeight: grouping === 'week' ? '700' : '500' }
          ]}>
            Last 7 Days
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            localStyles.selectorButton,
            grouping === 'month' && { backgroundColor: colors.secondary }
          ]}
          onPress={() => setGrouping('month')}
        >
          <Text style={[
            localStyles.selectorText,
            { color: grouping === 'month' ? colors.foreground : colors.textMuted, fontWeight: grouping === 'month' ? '700' : '500' }
          ]}>
            Last 30 Days
          </Text>
        </TouchableOpacity>
      </View>

      {/* KPI Cards */}
      <View style={localStyles.kpiContainer}>
        <View style={[styles.card, localStyles.kpiCard]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <View style={[localStyles.iconWrapper, { backgroundColor: '#10b98120' }]}>
              <Ionicons name="cash" size={18} color="#10b981" />
            </View>
            <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>Total Income</Text>
          </View>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.foreground }}>
            {totalRevenue.toLocaleString()} <Text style={{ fontSize: 11, fontWeight: '500', color: colors.textMuted }}>IQD</Text>
          </Text>
        </View>

        <View style={[styles.card, localStyles.kpiCard]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <View style={[localStyles.iconWrapper, { backgroundColor: '#3b82f620' }]}>
              <Ionicons name="ticket" size={18} color="#3b82f6" />
            </View>
            <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>Vouchers Sold</Text>
          </View>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.foreground }}>
            {totalVouchers.toLocaleString()} <Text style={{ fontSize: 11, fontWeight: '500', color: colors.textMuted }}>pcs</Text>
          </Text>
        </View>
      </View>

      {/* Daily Revenue Bar Chart */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.foreground }}>
            Daily Sales Chart
          </Text>
          <Text style={{ fontSize: 11, color: colors.textMuted }}>
            {grouping === 'week' ? 'Tap bar to inspect day' : 'Scroll horizontally'}
          </Text>
        </View>

        <ScrollView horizontal={grouping === 'month'} showsHorizontalScrollIndicator={false}>
          <View style={[localStyles.chartWrapper, grouping === 'month' && { width: dailyStats.length * 40 }]}>
            {/* Chart Area */}
            <View style={[localStyles.chartArea, { borderBottomColor: colors.glassBorder }]}>
              {dailyStats.map((item, index) => {
                const heightPercent = (item.revenue / maxRevenue) * 100;
                const isSelected = selectedDayIndex === index;

                return (
                  <TouchableOpacity
                    key={item.date}
                    style={localStyles.barCol}
                    activeOpacity={0.8}
                    onPress={() => setSelectedDayIndex(index)}
                  >
                    <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
                      <View
                        style={[
                          localStyles.barFill,
                          {
                            height: `${Math.max(heightPercent, 3)}%`,
                            backgroundColor: isSelected ? colors.primary : colors.primary + '35',
                            borderTopLeftRadius: 4,
                            borderTopRightRadius: 4,
                          }
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        localStyles.barLabel,
                        {
                          color: isSelected ? colors.foreground : colors.textMuted,
                          fontWeight: isSelected ? '700' : '400',
                          fontSize: grouping === 'month' ? 9 : 10
                        }
                      ]}
                      numberOfLines={1}
                    >
                      {formatDateLabel(item.date, grouping === 'month')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Selected Day Details Panel */}
      {selectedDay && (
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.glassBorder, paddingBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="calendar-outline" size={16} color={colors.primary} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.foreground }}>
                Details for {new Date(selectedDay.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
              </Text>
            </View>
            <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: colors.primary }}>Selected</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
            <View>
              <Text style={{ fontSize: 10, color: colors.textMuted }}>Day's Revenue</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.foreground }}>
                {selectedDay.revenue.toLocaleString()} IQD
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 10, color: colors.textMuted }}>Vouchers Sold</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.foreground }}>
                {selectedDay.vouchers}
              </Text>
            </View>
          </View>

          {/* Profiles sold on this day */}
          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.foreground, marginBottom: 6 }}>
            Profile Breakdown:
          </Text>
          {Object.keys(selectedDay.profiles).length === 0 ? (
            <Text style={{ fontSize: 11, color: colors.textMuted, fontStyle: 'italic' }}>No sales recorded</Text>
          ) : (
            <View style={{ gap: 6 }}>
              {Object.entries(selectedDay.profiles).map(([profileName, profileData], idx) => {
                const color = getProfileColor(profileName, idx);
                return (
                  <View key={profileName} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.secondary + '40', padding: 8, borderRadius: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.foreground }}>{profileName}</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: colors.foreground, fontWeight: '700' }}>
                      {profileData.revenue.toLocaleString()} IQD ({profileData.vouchers} sold)
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Global Profile Breakdown List */}
      <View style={[styles.card, { marginBottom: 30 }]}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: colors.foreground, marginBottom: 14 }}>
          Income Share by Profile
        </Text>

        {Object.keys(profilesSummary).length === 0 ? (
          <View style={{ paddingVertical: 20, alignItems: 'center' }}>
            <Ionicons name="pie-chart-outline" size={36} color={colors.textMuted} />
            <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 12 }}>No profile breakdown data available</Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {Object.entries(profilesSummary)
              .sort((a, b) => b[1].revenue - a[1].revenue)
              .map(([profileName, summary], idx) => {
                const percentage = totalRevenue > 0 ? (summary.revenue / totalRevenue) * 100 : 0;
                const color = getProfileColor(profileName, idx);

                return (
                  <View key={profileName}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.foreground }}>{profileName}</Text>
                        <Text style={{ fontSize: 10, color: colors.textMuted }}>({summary.vouchers} sold)</Text>
                      </View>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.foreground }}>
                        {summary.revenue.toLocaleString()} IQD ({Math.round(percentage)}%)
                      </Text>
                    </View>
                    <View style={[localStyles.progressBarTrack, { backgroundColor: colors.secondary }]}>
                      <View style={[localStyles.progressBarFill, { width: `${percentage}%`, backgroundColor: color }]} />
                    </View>
                  </View>
                );
              })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  selectorContainer: {
    flexDirection: 'row',
    backgroundColor: '#0000000d',
    borderRadius: 10,
    padding: 2,
    marginBottom: 16,
  },
  selectorButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  selectorText: {
    fontSize: 12,
  },
  kpiContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  kpiCard: {
    flex: 1,
    marginBottom: 0,
    padding: 12,
  },
  iconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartWrapper: {
    height: 200,
  },
  chartArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    paddingBottom: 4,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 2,
  },
  barFill: {
    width: 14,
  },
  barLabel: {
    marginTop: 6,
    textAlign: 'center',
  },
  progressBarTrack: {
    height: 8,
    borderRadius: 4,
    width: '100%',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  }
});
