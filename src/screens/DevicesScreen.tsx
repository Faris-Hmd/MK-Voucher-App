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
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import BottomDrawer from '../components/BottomDrawer';
import {
  fetchIpBindingsAPI,
  fetchNetworkClientsAPI,
  fetchPortForwardsAPI,
  fetchTetherBypassAPI,
  addIpBindingAPI,
  removeIpBindingAPI,
  addPortForwardAPI,
  removePortForwardAPI,
  addTetherBypassAPI,
  removeTetherBypassAPI,
} from '../api';

interface DeviceItem {
  id?: string;
  bindingId?: string;
  tetherId?: string;
  mac: string;
  ip: string;
  name: string;
  comment?: string;
  isBypassed: boolean;
  isTetherAllowed: boolean;
  isOnline: boolean;
}

export default function DevicesScreen({ onBack }: { onBack?: () => void }) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bindings, setBindings] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [portForwards, setPortForwards] = useState<any[]>([]);
  const [tetherList, setTetherList] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'bypassed'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<DeviceItem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async (isRef = false) => {
    if (!isRef) setLoading(true);
    try {
      const [bRes, cRes, pfRes, tRes] = await Promise.allSettled([
        fetchIpBindingsAPI(),
        fetchNetworkClientsAPI(),
        fetchPortForwardsAPI(),
        fetchTetherBypassAPI(),
      ]);
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value)) {
        setBindings(bRes.value);
      }
      if (cRes.status === 'fulfilled' && Array.isArray(cRes.value)) {
        setClients(cRes.value);
      }
      if (pfRes.status === 'fulfilled') {
        const pf = pfRes.value;
        const pfList = Array.isArray(pf) ? pf : pf?.portForwards || [];
        if (Array.isArray(pfList)) setPortForwards(pfList);
      }
      if (tRes.status === 'fulfilled' && Array.isArray(tRes.value)) {
        setTetherList(tRes.value);
      }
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

  const tetherMap = useMemo(() => {
    const map = new Map<string, any>();
    tetherList.forEach((entry) => {
      const addr = String(entry.address || '').trim();
      if (addr && !entry.disabled) map.set(addr, entry);
    });
    return map;
  }, [tetherList]);

  const devices = useMemo<DeviceItem[]>(() => {
    const macMap = new Map<string, DeviceItem>();

    bindings.forEach((b) => {
      const mac = String(b.macAddress || b['mac-address'] || b.mac || '').toLowerCase();
      if (!mac) return;
      const id = b.id || b['.id'] || b._id;
      const ip = b.address || b.ip || '';
      const tetherEntry = ip ? tetherMap.get(ip) : undefined;
      macMap.set(mac, {
        id,
        bindingId: id,
        tetherId: tetherEntry?.id || tetherEntry?.['.id'],
        mac,
        ip,
        name: b.comment || '',
        comment: b.comment || '',
        isBypassed: b.isBypassed ?? b.type === 'bypassed',
        isTetherAllowed: Boolean(tetherEntry),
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
        if (existing.ip && !existing.isTetherAllowed) {
          const tetherEntry = tetherMap.get(existing.ip);
          if (tetherEntry) {
            existing.isTetherAllowed = true;
            existing.tetherId = tetherEntry.id || tetherEntry['.id'];
          }
        }
      } else {
        const ip = c.ip || c.ipAddress || '';
        const tetherEntry = ip ? tetherMap.get(ip) : undefined;
        macMap.set(mac, {
          id: c.id,
          tetherId: tetherEntry?.id || tetherEntry?.['.id'],
          mac,
          ip,
          name: c.dhcpHostName || c.name || '',
          comment: c.comment || '',
          isBypassed: false,
          isTetherAllowed: Boolean(tetherEntry),
          isOnline: c.isOnline ?? true,
        });
      }
    });

    return Array.from(macMap.values());
  }, [bindings, clients, tetherMap]);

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

  const handleToggleTether = async (device: DeviceItem) => {
    try {
      setBusy(true);
      if (device.isTetherAllowed) {
        await removeTetherBypassAPI(device.tetherId, device.ip || undefined);
      } else {
        await addTetherBypassAPI(device.mac, device.ip || '', device.name || device.ip || 'Tether Allowed');
      }
      await loadAll(true);
      setSelected(null);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update tethering permission');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePortForward = async (device: DeviceItem) => {
    if (!device.ip) return;
    const rule = portForwardMap.get(device.ip);
    try {
      setBusy(true);
      if (rule) {
        const ruleId = rule.id || rule['.id'] || rule._id;
        if (!ruleId) throw new Error('Missing port forward rule ID');
        await removePortForwardAPI(ruleId, device.ip);
      } else {
        const usedPorts = new Set(
          portForwards
            .map((r) => Number(r.dstPort ?? r['dst-port']))
            .filter((p) => Number.isFinite(p))
        );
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
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadAll(true);
          }}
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
            <TouchableOpacity onPress={onBack} style={s.headerBtn} activeOpacity={0.75}>
              <Ionicons name="arrow-back" size={14} color={colors.foreground} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <View style={s.statsRow}>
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

      <View style={s.searchBox}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, IP, or MAC..."
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={s.emptyCard}>
          <Ionicons name="radio-outline" size={28} color={colors.textMuted} />
          <Text style={s.emptyTitle}>No devices found</Text>
        </View>
      ) : (
        <View style={s.list}>
          {filtered.map((device) => {
            const pfRule = device.ip ? portForwardMap.get(device.ip) : null;
            const hasBadges = device.isOnline || device.isBypassed || device.isTetherAllowed || Boolean(pfRule);
            return (
              <TouchableOpacity
                key={device.mac}
                activeOpacity={0.75}
                onPress={() => setSelected(device)}
                style={s.deviceCard}
              >
                <View style={s.deviceTopRow}>
                  <View style={[s.deviceIcon, device.isBypassed && s.deviceIconBypassed]}>
                    <Ionicons
                      name={device.isBypassed ? 'shield-checkmark' : 'hardware-chip-outline'}
                      size={15}
                      color={device.isBypassed ? colors.successText : colors.textMuted}
                    />
                  </View>
                  <View style={s.deviceInfo}>
                    <Text style={s.deviceName} numberOfLines={1}>
                      {device.name || device.ip || device.mac}
                    </Text>
                    <Text style={s.deviceMeta} numberOfLines={1}>
                      {device.ip || 'No IP'} · {device.mac.toUpperCase()}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
                </View>

                {hasBadges ? (
                  <View style={s.deviceBadgeRow}>
                    {device.isOnline ? (
                      <View style={[s.statusPill, s.statusPillOnline]}>
                        <Text style={[s.statusPillText, s.statusPillTextOnline]}>Online</Text>
                      </View>
                    ) : null}
                    {device.isBypassed ? (
                      <View style={[s.statusPill, s.statusPillBypassed]}>
                        <Text style={[s.statusPillText, s.statusPillTextBypassed]}>Bypassed</Text>
                      </View>
                    ) : null}
                    {device.isTetherAllowed ? (
                      <View style={[s.statusPill, s.statusPillTether]}>
                        <Ionicons name="share-social-outline" size={10} color="#a78bfa" />
                        <Text style={[s.statusPillText, s.statusPillTextTether]}>Tether Allowed</Text>
                      </View>
                    ) : null}
                    {pfRule ? (
                      <View style={[s.statusPill, s.statusPillPort]}>
                        <Ionicons name="globe-outline" size={10} color={colors.primaryText} />
                        <Text style={[s.statusPillText, s.statusPillTextOnline]}>:{pfRule.dstPort}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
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
        heightRatio={0.72}
        footer={
          selected ? (
            <View style={s.drawerFooter}>
              {selected.ip ? (
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => handleTogglePortForward(selected)}
                  style={[
                    portForwardMap.has(selected.ip) ? styles.buttonSlate : styles.button,
                    s.drawerPrimaryBtn,
                    busy && styles.buttonDisabled,
                  ]}
                >
                  <Ionicons
                    name="globe-outline"
                    size={16}
                    color={portForwardMap.has(selected.ip) ? colors.foreground : colors.white}
                  />
                  <Text
                    style={
                      portForwardMap.has(selected.ip) ? styles.buttonSlateText : styles.buttonText
                    }
                  >
                    {portForwardMap.has(selected.ip) ? 'Remove Web Port Forward' : 'Enable Web Port Forward'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                disabled={busy}
                onPress={() => handleToggleTether(selected)}
                style={[
                  selected.isTetherAllowed ? styles.buttonDanger : styles.button,
                  s.drawerPrimaryBtn,
                  busy && styles.buttonDisabled,
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <>
                    <Ionicons
                      name={selected.isTetherAllowed ? 'ban-outline' : 'share-social-outline'}
                      size={16}
                      color={colors.white}
                    />
                    <Text style={styles.buttonText}>
                      {selected.isTetherAllowed ? 'Block Tethering' : 'Allow Tethering (TTL Bypass)'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                disabled={busy}
                onPress={() => handleToggleBypass(selected)}
                style={[
                  selected.isBypassed ? styles.buttonDanger : styles.buttonSuccess,
                  s.drawerPrimaryBtn,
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
          <View style={s.detailBox}>
            <DetailRow label="IP Address" value={selected.ip || '—'} />
            <DetailRow label="MAC Address" value={selected.mac.toUpperCase()} />
            <DetailRow label="Status" value={selected.isOnline ? 'Online' : 'Offline'} />
            <DetailRow label="Hotspot Bypass" value={selected.isBypassed ? 'Bypassed' : 'Standard'} />
            <DetailRow label="Tethering" value={selected.isTetherAllowed ? 'Allowed' : 'Blocked'} />
          </View>
        ) : null}
      </BottomDrawer>
    </ScrollView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.detailRow}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue}>{value}</Text>
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: 28 },
    headerBtn: {
      width: 32,
      height: 32,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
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
    list: { gap: spacing.sm },
    deviceCard: {
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    deviceTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    deviceIcon: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    deviceIconBypassed: {
      backgroundColor: c.successBgSubtle,
    },
    deviceInfo: { flex: 1, minWidth: 0 },
    deviceName: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    deviceMeta: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.medium,
    },
    deviceBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 5,
      paddingTop: 7,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: 5,
      borderWidth: 1,
    },
    statusPillOnline: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    statusPillBypassed: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    statusPillTether: {
      backgroundColor: 'rgba(139, 92, 246, 0.14)',
      borderColor: 'rgba(139, 92, 246, 0.3)',
    },
    statusPillPort: {
      backgroundColor: c.secondary,
      borderColor: c.glassBorder,
    },
    statusPillText: {
      fontSize: 10,
      ...fonts.bold,
    },
    statusPillTextOnline: { color: c.primaryText },
    statusPillTextBypassed: { color: c.successText },
    statusPillTextTether: { color: '#a78bfa' },
    drawerFooter: { gap: spacing.sm },
    drawerPrimaryBtn: { minHeight: 44 },
    detailBox: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.md,
    },
    detailRow: {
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
