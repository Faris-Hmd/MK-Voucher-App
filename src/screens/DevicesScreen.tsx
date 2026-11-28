import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import BottomDrawer from '../components/BottomDrawer';
import {
  fetchIpBindingsAPI,
  fetchNetworkClientsAPI,
  fetchPortForwardsAPI,
  addIpBindingAPI,
  removeIpBindingAPI,
  addPortForwardAPI,
  removePortForwardAPI,
} from '../api';

interface DeviceItem {
  id?: string;
  bindingId?: string;
  mac: string;
  ip: string;
  name: string;
  comment?: string;
  isBypassed: boolean;
  isOnline: boolean;
}

export default function DevicesScreen({ onBack }: { onBack?: () => void }) {
  const { colors, styles } = useTheme();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bindings, setBindings] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [portForwards, setPortForwards] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'bypassed'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<DeviceItem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async (isRef = false) => {
    if (!isRef) setLoading(true);
    try {
      const [b, c, pf] = await Promise.all([
        fetchIpBindingsAPI().catch(() => []),
        fetchNetworkClientsAPI().catch(() => []),
        fetchPortForwardsAPI().catch(() => ({ portForwards: [] })),
      ]);
      setBindings(Array.isArray(b) ? b : []);
      setClients(Array.isArray(c) ? c : []);
      const pfList = Array.isArray(pf) ? pf : pf?.portForwards || [];
      setPortForwards(Array.isArray(pfList) ? pfList : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const portForwardMap = useMemo(() => {
    const map = new Map<string, any>();
    portForwards.forEach((pf) => {
      const targetIp = pf.toAddress || pf.toAddresses || pf['to-addresses'];
      if (targetIp) map.set(targetIp, pf);
    });
    return map;
  }, [portForwards]);

  const devices = useMemo<DeviceItem[]>(() => {
    const macMap = new Map<string, DeviceItem>();

    bindings.forEach((b) => {
      const mac = String(b.macAddress || b['mac-address'] || b.mac || '').toLowerCase();
      if (!mac) return;
      const id = b.id || b['.id'] || b._id;
      macMap.set(mac, {
        id,
        bindingId: id,
        mac,
        ip: b.address || b.ip || '',
        name: b.comment || '',
        comment: b.comment || '',
        isBypassed: b.isBypassed ?? b.type === 'bypassed',
        isOnline: false,
      });
    });

    clients.forEach((c) => {
      const mac = String(c.mac || c.macAddress || '').toLowerCase();
      if (!mac) return;
      const existing = macMap.get(mac);
      if (existing) {
        existing.isOnline = c.isOnline ?? true;
        if (!existing.ip && (c.ip || c.ipAddress)) existing.ip = c.ip || c.ipAddress;
        if (!existing.name && (c.dhcpHostName || c.name)) existing.name = c.dhcpHostName || c.name;
      } else {
        macMap.set(mac, {
          id: c.id,
          mac,
          ip: c.ip || c.ipAddress || '',
          name: c.dhcpHostName || c.name || '',
          comment: c.comment || '',
          isBypassed: false,
          isOnline: c.isOnline ?? true,
        });
      }
    });

    return Array.from(macMap.values());
  }, [bindings, clients]);

  const filtered = useMemo(() => {
    let list = filter === 'bypassed' ? devices.filter((d) => d.isBypassed) : devices;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(
        (d) =>
          (d.name || '').toLowerCase().includes(q) ||
          (d.ip || '').toLowerCase().includes(q) ||
          d.mac.toLowerCase().includes(q)
      );
    }
    return list;
  }, [devices, filter, search]);

  const bypassedCount = devices.filter((d) => d.isBypassed).length;
  const onlineCount = devices.filter((d) => d.isOnline).length;

  const handleToggleBypass = async (device: DeviceItem) => {
    try {
      setBusy(true);
      if (device.isBypassed) {
        const id = device.bindingId || device.id;
        if (!id) throw new Error('Missing IP binding ID');
        await removeIpBindingAPI(id);
      } else {
        await addIpBindingAPI(device.mac, device.ip || '', device.name || 'AP Bypassed', 'bypassed');
      }
      await loadAll(true);
      setSelected(null);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update IP binding');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePortForward = async (device: DeviceItem) => {
    if (!device.ip) return;
    const rule = portForwardMap.get(device.ip);
    try {
      setBusy(true);
      if (rule && (rule.id || rule['.id'])) {
        await removePortForwardAPI(rule.id || rule['.id']);
      } else {
        const usedPorts = new Set(Array.from(portForwardMap.values()).map((r) => Number(r.dstPort)));
        let dstPort = 8080;
        while (usedPorts.has(dstPort)) dstPort++;
        await addPortForwardAPI({
          toAddress: device.ip,
          toPort: 80,
          dstPort,
          comment: `Web Access: ${device.name || device.ip}`,
        });
      }
      await loadAll(true);
      setSelected(null);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update port forward');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); loadAll(true); }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      <PageHeaderCard
        icon="radio-outline"
        title="Devices & APs"
        subtitle="IP Bindings & Access Points"
        rightElement={
          onBack ? (
            <TouchableOpacity
              onPress={onBack}
              style={[local.headerBtn, { backgroundColor: colors.slateBtnBg }]}
            >
              <Ionicons name="arrow-back" size={14} color={colors.white} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <View style={local.statsRow}>
        <StatCard
          icon="hardware-chip-outline"
          label="Total"
          value={devices.length}
          active={filter === 'all'}
          onPress={() => setFilter('all')}
        />
        <StatCard
          icon="shield-checkmark-outline"
          label="Bypassed"
          value={bypassedCount}
          iconColor={colors.successText}
          active={filter === 'bypassed'}
          onPress={() => setFilter('bypassed')}
        />
        <StatCard icon="wifi-outline" label="Online" value={onlineCount} iconColor={colors.primaryText} />
      </View>

      <View style={[local.searchBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, IP, or MAC..."
          placeholderTextColor={colors.textMuted}
          style={[local.searchInput, { color: colors.foreground }]}
        />
      </View>

      {loading ? (
        <View style={local.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={[local.emptyCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="radio-outline" size={28} color={colors.textMuted} />
          <Text style={[local.emptyTitle, { color: colors.foreground }]}>No devices found</Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {filtered.map((device) => {
            const pfRule = device.ip ? portForwardMap.get(device.ip) : null;
            return (
              <TouchableOpacity
                key={device.mac}
                activeOpacity={0.75}
                onPress={() => setSelected(device)}
                style={[local.deviceCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
              >
                <View style={[local.deviceIcon, { backgroundColor: device.isBypassed ? colors.successBgSubtle : colors.secondary }]}>
                  <Ionicons
                    name={device.isBypassed ? 'shield-checkmark' : 'hardware-chip-outline'}
                    size={16}
                    color={device.isBypassed ? colors.successText : colors.textMuted}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: device.isOnline ? colors.success : colors.textDim,
                      }}
                    />
                    <Text style={[local.deviceName, { color: colors.foreground }]} numberOfLines={1}>
                      {device.name || device.ip || device.mac}
                    </Text>
                  </View>
                  <Text style={[local.deviceMeta, { color: colors.textMuted }]} numberOfLines={1}>
                    {device.ip || 'No IP'} · {device.mac.toUpperCase()}
                  </Text>
                </View>
                {pfRule ? (
                  <Text style={{ fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.primaryText }}>
                    :{pfRule.dstPort}
                  </Text>
                ) : null}
                <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Device Detail Drawer */}
      <BottomDrawer
        visible={Boolean(selected)}
        onClose={() => setSelected(null)}
        dismissDisabled={busy}
        title={selected?.name || selected?.ip || 'Device Details'}
        heightRatio={0.62}
        footer={
          selected ? (
            <View style={{ gap: 8 }}>
              {selected.ip ? (
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => handleTogglePortForward(selected)}
                  style={[
                    styles.button,
                    {
                      backgroundColor: portForwardMap.has(selected.ip)
                        ? colors.slateBtnBg
                        : colors.primary,
                      minHeight: 44,
                    },
                    busy && styles.buttonDisabled,
                  ]}
                >
                  <Ionicons name="globe-outline" size={16} color={colors.white} />
                  <Text style={styles.buttonText}>
                    {portForwardMap.has(selected.ip) ? 'Remove Web Port Forward' : 'Enable Web Port Forward'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                disabled={busy}
                onPress={() => handleToggleBypass(selected)}
                style={[
                  styles.button,
                  local.drawerPrimaryBtn,
                  { backgroundColor: selected.isBypassed ? colors.danger : colors.success },
                  busy && styles.buttonDisabled,
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <>
                    <Ionicons
                      name={selected.isBypassed ? 'close-circle-outline' : 'shield-checkmark-outline'}
                      size={16}
                      color={colors.white}
                    />
                    <Text style={styles.buttonText}>
                      {selected.isBypassed ? 'Remove Bypass' : 'Bypass Hotspot (IP Binding)'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null
        }
      >
        {selected ? (
          <View style={[local.detailBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
            <DetailRow label="IP Address" value={selected.ip || '—'} colors={colors} />
            <DetailRow label="MAC Address" value={selected.mac.toUpperCase()} colors={colors} />
            <DetailRow label="Status" value={selected.isOnline ? 'Online' : 'Offline'} colors={colors} />
            <DetailRow label="Hotspot Bypass" value={selected.isBypassed ? 'Bypassed' : 'Standard'} colors={colors} />
          </View>
        ) : null}
      </BottomDrawer>
    </ScrollView>
  );
}

function DetailRow({ label, value, colors }: { label: string; value: string; colors: any }) {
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
  headerBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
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
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  deviceIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceName: { fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, flex: 1 },
  deviceMeta: { fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginTop: 2 },
  drawerPrimaryBtn: {
    minHeight: 44,
  },
  detailBox: { borderRadius: 12, borderWidth: 1, padding: 12 },
});
