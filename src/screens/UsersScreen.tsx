import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  TextInput,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import BottomDrawer from '../components/BottomDrawer';
import ConfirmModal from '../components/ConfirmModal';
import {
  removeActiveSessionAPI,
  formatUptimeAPI,
  fetchNetworkClientsAPI,
  NetworkClient,
} from '../api';
import { formatBytes } from '../lib/helpers';

export default function UsersScreen() {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clients, setClients] = useState<NetworkClient[]>([]);
  const [activeTab, setActiveTab] = useState<'signedIn' | 'waiting' | 'all'>('signedIn');
  const [search, setSearch] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getClientKey = (c: NetworkClient) =>
    String(c.sessionId || c.id || c.mac || c.ip || c.user || '');

  const selectedClient = useMemo(
    () => (selectedClientKey ? clients.find((c) => getClientKey(c) === selectedClientKey) ?? null : null),
    [clients, selectedClientKey]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async (isRef = false) => {
    const reqId = ++reqIdRef.current;
    if (!isRef) setLoading(true);
    try {
      const raw = await fetchNetworkClientsAPI();
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      const normalized = (Array.isArray(raw) ? raw : []).map((c: any) => {
        const isExplicitTrue = c.isSignedIn === true || c.isSignedIn === 'true';
        const hasSession = Boolean(c.sessionId && c.sessionId !== 'null' && c.sessionId !== '');
        const hasUser = Boolean((c.user && c.user.trim()) || (c.voucherCode && c.voucherCode.trim()));
        const hasProfile = Boolean(c.profile && c.profile.trim() && c.profile.toLowerCase() !== 'waiting');
        const hasUptime = Boolean(c.uptime && c.uptime.trim());
        const isSignedIn = isExplicitTrue || hasSession || hasUser || (hasProfile && hasUptime);

        return {
          ...c,
          ip: c.ip || c.ipAddress || '',
          mac: c.mac || c.macAddress || '',
          user: c.user || c.voucherCode || '',
          voucherCode: c.voucherCode || c.user || '',
          isSignedIn,
        };
      });
      setClients(normalized);
    } catch (e) {
      if (mountedRef.current && reqId === reqIdRef.current) {
        console.error('Error loading users:', e);
      }
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 20000);
    return () => clearInterval(interval);
  }, [loadData]);

  const signedInClients = useMemo(() => clients.filter((c) => c.isSignedIn), [clients]);
  const waitingClients = useMemo(() => clients.filter((c) => !c.isSignedIn), [clients]);

  const filteredClients = useMemo(() => {
    const base =
      activeTab === 'signedIn'
        ? signedInClients
        : activeTab === 'waiting'
        ? waitingClients
        : clients;
    if (!search.trim()) return base;
    const q = search.toLowerCase().trim();
    return base.filter(
      (c) =>
        (c.dhcpHostName || c.name || '').toLowerCase().includes(q) ||
        (c.user || c.voucherCode || '').toLowerCase().includes(q) ||
        (c.ip || '').toLowerCase().includes(q) ||
        (c.mac || '').toLowerCase().includes(q) ||
        (c.profile || '').toLowerCase().includes(q)
    );
  }, [activeTab, signedInClients, waitingClients, clients, search]);

  const groups = useMemo(() => {
    const map = new Map<string, NetworkClient[]>();
    filteredClients.forEach((c) => {
      const key = c.profile || (c.isSignedIn ? 'Active Profile' : 'Waiting');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    });
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'Waiting') return 1;
      if (b === 'Waiting') return -1;
      return a.localeCompare(b);
    });
  }, [filteredClients]);

  const [pendingDisconnect, setPendingDisconnect] = useState<NetworkClient | null>(null);

  const handleDisconnect = (client: NetworkClient) => {
    setSelectedClientKey(null);
    if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current);
    disconnectTimerRef.current = setTimeout(() => {
      setPendingDisconnect(client);
    }, 240);
  };

  const executeDisconnect = async () => {
    if (!pendingDisconnect) return;
    const target =
      pendingDisconnect.sessionId ||
      pendingDisconnect.user ||
      pendingDisconnect.name ||
      pendingDisconnect.mac ||
      pendingDisconnect.ip ||
      '';
    if (!target) {
      setPendingDisconnect(null);
      Alert.alert('Error', 'Missing session identifier for this user.');
      return;
    }
    try {
      setDisconnecting(true);
      await removeActiveSessionAPI(target);
      setPendingDisconnect(null);
      setSelectedClientKey(null);
      await loadData(true);
    } catch (e: any) {
      setPendingDisconnect(null);
      Alert.alert('Error', e?.message || 'Failed to disconnect user');
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadData(true);
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      <PageHeaderCard
        icon="people-outline"
        title="Connected Users"
        subtitle="Active hotspot sessions & waiting devices"
      />

      {/* Interactive Filter Stat Cards */}
      <View style={s.statsRow}>
        <StatCard
          icon="person-outline"
          label="Signed In"
          value={signedInClients.length}
          iconColor={colors.successText}
          active={activeTab === 'signedIn'}
          onPress={() => setActiveTab('signedIn')}
        />
        <StatCard
          icon="hourglass-outline"
          label="Waiting"
          value={waitingClients.length}
          iconColor={colors.warningText}
          active={activeTab === 'waiting'}
          onPress={() => setActiveTab('waiting')}
        />
        <StatCard
          icon="people-outline"
          label="All"
          value={clients.length}
          iconColor={colors.primaryText}
          active={activeTab === 'all'}
          onPress={() => setActiveTab('all')}
        />
      </View>

      <View style={s.searchBox}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, voucher, IP, MAC..."
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : groups.length === 0 ? (
        <View style={s.emptyCard}>
          <Ionicons name="people-outline" size={28} color={colors.textMuted} />
          <Text style={s.emptyTitle}>No users found</Text>
        </View>
      ) : (
        <View style={s.groupsList}>
          {groups.map(([groupTitle, list]) => (
            <View key={groupTitle} style={s.groupCard}>
              <View style={s.groupHeader}>
                <View style={s.groupTitleRow}>
                  <Ionicons name="layers-outline" size={14} color={colors.primaryText} />
                  <Text style={s.groupTitle}>{groupTitle}</Text>
                </View>
                <Text style={s.groupCount}>{list.length}</Text>
              </View>

              {list.map((client, idx) => {
                const devName = client.dhcpHostName || client.name || client.ip || 'Device';
                const remTime = client.remainingTime || client.timeLeft || client.timeLeftText;
                const remData =
                  client.dataLeft || (client.remainingBytes != null ? formatBytes(client.remainingBytes) : null);

                return (
                  <TouchableOpacity
                    key={client.id || client.mac || `${devName}_${idx}`}
                    activeOpacity={0.7}
                    onPress={() => setSelectedClientKey(getClientKey(client))}
                    style={[s.clientRow, idx < list.length - 1 && s.clientRowBorder]}
                  >
                    <View style={[s.clientIcon, client.isSignedIn && s.clientIconSignedIn]}>
                      <Ionicons
                        name="phone-portrait-outline"
                        size={14}
                        color={client.isSignedIn ? colors.successText : colors.textMuted}
                      />
                    </View>
                    <View style={s.clientInfo}>
                      <Text style={s.clientName} numberOfLines={1}>
                        {devName}
                      </Text>
                      <Text style={s.clientSub} numberOfLines={1}>
                        {[client.user, client.ip].filter(Boolean).join(' · ') || client.mac}
                      </Text>
                    </View>
                    {remTime || remData ? (
                      <View style={s.remainBadgesCol}>
                        {remTime ? (
                          <View style={[s.remainPill, s.remainPillPrimary]}>
                            <Ionicons name="time-outline" size={11} color={colors.primaryText} />
                            <Text style={[s.remainPillText, s.remainPillTextPrimary]} numberOfLines={1}>
                              {remTime}
                            </Text>
                          </View>
                        ) : null}
                        {remData ? (
                          <View style={[s.remainPill, s.remainPillSuccess]}>
                            <Ionicons name="cloud-download-outline" size={11} color={colors.successText} />
                            <Text style={[s.remainPillText, s.remainPillTextSuccess]} numberOfLines={1}>
                              {remData}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      )}

      {/* Client Detail Drawer */}
      <BottomDrawer
        visible={Boolean(selectedClient)}
        onClose={() => setSelectedClientKey(null)}
        dismissDisabled={disconnecting}
        title={selectedClient?.dhcpHostName || selectedClient?.name || 'Client Details'}
        heightRatio={0.62}
        footer={
          selectedClient?.isSignedIn ? (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={disconnecting}
              onPress={() => handleDisconnect(selectedClient)}
              style={[
                styles.buttonDanger,
                s.drawerPrimaryBtn,
                disconnecting && styles.buttonDisabled,
              ]}
            >
              {disconnecting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <>
                  <Ionicons name="power-outline" size={16} color={colors.white} />
                  <Text style={styles.buttonText}>Disconnect Session</Text>
                </>
              )}
            </TouchableOpacity>
          ) : undefined
        }
      >
        {selectedClient ? (
          <View style={s.detailBody}>
            {selectedClient.isSignedIn ? (
              <View style={s.remainCardsRow}>
                <View style={[s.remainStatCard, s.remainStatCardPrimary]}>
                  <View style={s.remainStatHead}>
                    <Ionicons name="time-outline" size={13} color={colors.primaryText} />
                    <Text style={[s.remainStatLabel, s.remainPillTextPrimary]}>Time Left</Text>
                  </View>
                  <Text style={s.remainStatVal} numberOfLines={1}>
                    {selectedClient.remainingTime || selectedClient.timeLeft || selectedClient.timeLeftText || 'Unlimited'}
                  </Text>
                </View>

                <View style={[s.remainStatCard, s.remainStatCardSuccess]}>
                  <View style={s.remainStatHead}>
                    <Ionicons name="cloud-download-outline" size={13} color={colors.successText} />
                    <Text style={[s.remainStatLabel, s.remainPillTextSuccess]}>Data Left</Text>
                  </View>
                  <Text style={s.remainStatVal} numberOfLines={1}>
                    {selectedClient.dataLeft ||
                      (selectedClient.remainingBytes != null ? formatBytes(selectedClient.remainingBytes) : 'Unlimited')}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={s.detailBox}>
              <DetailLine label="Voucher / User" value={selectedClient.user || '—'} />
              <DetailLine label="Profile" value={selectedClient.profile || '—'} />
              <DetailLine label="IP Address" value={selectedClient.ip || '—'} />
              <DetailLine label="MAC Address" value={(selectedClient.mac || '—').toUpperCase()} />
              <DetailLine
                label="Uptime"
                value={selectedClient.uptime ? formatUptimeAPI(selectedClient.uptime) : '—'}
              />
              <DetailLine
                label="Data Used"
                value={selectedClient.bytesOut ? formatBytes(selectedClient.bytesOut) : '—'}
              />
            </View>
          </View>
        ) : null}
      </BottomDrawer>

      <ConfirmModal
        visible={Boolean(pendingDisconnect)}
        onClose={() => setPendingDisconnect(null)}
        onConfirm={executeDisconnect}
        busy={disconnecting}
        variant="danger"
        icon="power-outline"
        title="Disconnect User"
        message={`Disconnect ${pendingDisconnect?.dhcpHostName || pendingDisconnect?.user || pendingDisconnect?.ip || 'this user'} from the hotspot?`}
        confirmLabel="Disconnect"
      />
    </ScrollView>
  );
}

function DetailLine({ label, value }: { label: string; value: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.detailLine}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue}>{value}</Text>
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: 28 },
    statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      height: 42,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      marginBottom: spacing.md,
    },
    searchInput: {
      flex: 1,
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.regular,
    },
    center: { paddingVertical: 40, alignItems: 'center' },
    emptyCard: {
      padding: 28,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      alignItems: 'center',
      gap: spacing.sm,
    },
    emptyTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.bold,
    },
    groupsList: { gap: spacing.md },
    groupCard: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      overflow: 'hidden',
    },
    groupHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
    },
    groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    groupTitle: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.extrabold,
    },
    groupCount: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.extrabold,
    },
    clientRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
    },
    clientRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
    },
    clientIcon: {
      width: 30,
      height: 30,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    clientIconSignedIn: {
      backgroundColor: c.successBgSubtle,
    },
    clientInfo: { flex: 1, minWidth: 0 },
    clientName: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    clientSub: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: 1,
      ...fonts.medium,
    },
    remainBadgesCol: {
      alignItems: 'flex-end',
      gap: spacing.xs,
      flexShrink: 0,
    },
    remainPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 7,
      borderWidth: 1,
    },
    remainPillPrimary: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    remainPillSuccess: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    remainPillText: {
      fontSize: fontSizes['3xs'],
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    remainPillTextPrimary: { color: c.primaryText },
    remainPillTextSuccess: { color: c.successText },
    detailBody: { gap: 10 },
    remainCardsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    remainStatCard: {
      flex: 1,
      borderRadius: radii.xl,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      gap: spacing.xs,
    },
    remainStatCardPrimary: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    remainStatCardSuccess: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    remainStatHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    remainStatLabel: {
      fontSize: fontSizes['2xs'],
      ...fonts.bold,
    },
    remainStatVal: {
      fontSize: fontSizes.md,
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    drawerPrimaryBtn: {
      minHeight: 44,
    },
    detailBox: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.md,
    },
    detailLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    detailLabel: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.medium,
    },
    detailValue: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.bold,
    },
  });
