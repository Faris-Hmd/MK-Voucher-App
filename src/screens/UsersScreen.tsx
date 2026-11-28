import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clients, setClients] = useState<NetworkClient[]>([]);
  const [activeTab, setActiveTab] = useState<'signedIn' | 'waiting' | 'all'>('signedIn');
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<NetworkClient | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadData = useCallback(async (isRef = false) => {
    if (!isRef) setLoading(true);
    try {
      const raw = await fetchNetworkClientsAPI();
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
      console.error('Error loading users:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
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
    setPendingDisconnect(client);
  };

  const executeDisconnect = async () => {
    if (!pendingDisconnect) return;
    try {
      setDisconnecting(true);
      const target =
        pendingDisconnect.sessionId ||
        pendingDisconnect.user ||
        pendingDisconnect.name ||
        pendingDisconnect.mac ||
        pendingDisconnect.ip ||
        '';
      await removeActiveSessionAPI(target);
      setPendingDisconnect(null);
      setSelectedClient(null);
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
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); loadData(true); }}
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
      <View style={local.statsRow}>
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

      <View style={[local.searchBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, voucher, IP, MAC..."
          placeholderTextColor={colors.textMuted}
          style={[local.searchInput, { color: colors.foreground }]}
        />
      </View>

      {loading ? (
        <View style={local.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : groups.length === 0 ? (
        <View style={[local.emptyCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="people-outline" size={28} color={colors.textMuted} />
          <Text style={[local.emptyTitle, { color: colors.foreground }]}>No users found</Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {groups.map(([groupTitle, list]) => (
            <View
              key={groupTitle}
              style={[local.groupCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
            >
              <View style={[local.groupHeader, { borderBottomColor: colors.glassBorder }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="layers-outline" size={14} color={colors.primaryText} />
                  <Text style={[local.groupTitle, { color: colors.foreground }]}>{groupTitle}</Text>
                </View>
                <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, color: colors.textMuted }}>
                  {list.length}
                </Text>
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
                    onPress={() => setSelectedClient(client)}
                    style={[
                      local.clientRow,
                      idx < list.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.glassBorder,
                      },
                    ]}
                  >
                    <View
                      style={[
                        local.clientIcon,
                        { backgroundColor: client.isSignedIn ? colors.successBgSubtle : colors.secondary },
                      ]}
                    >
                      <Ionicons
                        name="phone-portrait-outline"
                        size={14}
                        color={client.isSignedIn ? colors.successText : colors.textMuted}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[local.clientName, { color: colors.foreground }]} numberOfLines={1}>
                        {devName}
                      </Text>
                      <Text style={[local.clientSub, { color: colors.textMuted }]} numberOfLines={1}>
                        {[client.user, client.ip].filter(Boolean).join(' · ') || client.mac}
                      </Text>
                    </View>
                    {remTime || remData ? (
                      <View style={local.remainBadgesCol}>
                        {remTime ? (
                          <View
                            style={[
                              local.remainPill,
                              {
                                backgroundColor: colors.primaryBgSubtle,
                                borderColor: colors.primaryBorderSubtle,
                              },
                            ]}
                          >
                            <Ionicons name="time-outline" size={11} color={colors.primaryText} />
                            <Text style={[local.remainPillText, { color: colors.primaryText }]} numberOfLines={1}>
                              {remTime}
                            </Text>
                          </View>
                        ) : null}
                        {remData ? (
                          <View
                            style={[
                              local.remainPill,
                              {
                                backgroundColor: colors.successBgSubtle,
                                borderColor: colors.successBorderSubtle,
                              },
                            ]}
                          >
                            <Ionicons name="cloud-download-outline" size={11} color={colors.successText} />
                            <Text style={[local.remainPillText, { color: colors.successText }]} numberOfLines={1}>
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
        onClose={() => setSelectedClient(null)}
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
                local.drawerPrimaryBtn,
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
          <View style={{ gap: 10 }}>
            {selectedClient.isSignedIn ? (
              <View style={local.remainCardsRow}>
                <View
                  style={[
                    local.remainStatCard,
                    {
                      backgroundColor: colors.primaryBgSubtle,
                      borderColor: colors.primaryBorderSubtle,
                    },
                  ]}
                >
                  <View style={local.remainStatHead}>
                    <Ionicons name="time-outline" size={13} color={colors.primaryText} />
                    <Text style={[local.remainStatLabel, { color: colors.primaryText }]}>Time Left</Text>
                  </View>
                  <Text style={[local.remainStatVal, { color: colors.foreground }]} numberOfLines={1}>
                    {selectedClient.remainingTime || selectedClient.timeLeft || selectedClient.timeLeftText || 'Unlimited'}
                  </Text>
                </View>

                <View
                  style={[
                    local.remainStatCard,
                    {
                      backgroundColor: colors.successBgSubtle,
                      borderColor: colors.successBorderSubtle,
                    },
                  ]}
                >
                  <View style={local.remainStatHead}>
                    <Ionicons name="cloud-download-outline" size={13} color={colors.successText} />
                    <Text style={[local.remainStatLabel, { color: colors.successText }]}>Data Left</Text>
                  </View>
                  <Text style={[local.remainStatVal, { color: colors.foreground }]} numberOfLines={1}>
                    {selectedClient.dataLeft ||
                      (selectedClient.remainingBytes != null ? formatBytes(selectedClient.remainingBytes) : 'Unlimited')}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={[local.detailBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              <DetailLine label="Voucher / User" value={selectedClient.user || '—'} colors={colors} />
              <DetailLine label="Profile" value={selectedClient.profile || '—'} colors={colors} />
              <DetailLine label="IP Address" value={selectedClient.ip || '—'} colors={colors} />
              <DetailLine label="MAC Address" value={(selectedClient.mac || '—').toUpperCase()} colors={colors} />
              <DetailLine
                label="Uptime"
                value={selectedClient.uptime ? formatUptimeAPI(selectedClient.uptime) : '—'}
                colors={colors}
              />
              <DetailLine
                label="Data Used"
                value={selectedClient.bytesOut ? formatBytes(selectedClient.bytesOut) : '—'}
                colors={colors}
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

function DetailLine({ label, value, colors }: { label: string; value: string; colors: any }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>{label}</Text>
      <Text style={{ fontSize: fontSizes.xs, color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
        {value}
      </Text>
    </View>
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
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Regular' , includeFontPadding: false},
  center: { paddingVertical: 40, alignItems: 'center' },
  emptyCard: {
    padding: 28,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  groupCard: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  groupTitle: { fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false},
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  clientIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clientName: { fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  clientSub: { fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginTop: 1 },
  remainBadgesCol: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
  remainPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  remainPillText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  remainCardsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  remainStatCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  remainStatHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  remainStatLabel: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  remainStatVal: {
    fontSize: fontSizes.md,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  drawerPrimaryBtn: {
    minHeight: 44,
  },
  detailBox: { borderRadius: 12, borderWidth: 1, padding: 12 },
});
