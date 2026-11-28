import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ScrollView,
  ActivityIndicator,
  Modal,
  Image,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../ThemeContext';
import { darkColors, fontSizes } from '../theme';
import { RouterConfig } from '../store';
import {
  fetchRouterProfilesWithUserAPI,
  fetchAllRoutersStatusAPI,
  generateCloudScriptAPI,
  formatUptimeAPI,
  UserData,
} from '../api';
import { getRouterAsset } from '../lib/helpers';
import { CircularRing } from '../components/Gauges';
import BottomDrawer from '../components/BottomDrawer';

type RouterFilterMode = 'online-first' | 'default' | 'online-only';

interface RouterSelectionScreenProps {
  userEmail?: string;
  userData?: UserData | null;
  savedRouters: RouterConfig[];
  onUpdateSavedRouters: (routers: RouterConfig[]) => Promise<void>;
  onConnectRouter: (router: RouterConfig, useVpn: boolean) => Promise<boolean>;
  onOpenAccount: () => void;
}

const MODELS = [
  { value: 'hap-ax3', label: 'hAP AX³' },
  { value: 'hap-ax2', label: 'hAP AX²' },
  { value: 'hap-ac2', label: 'hAP AC²' },
  { value: 'l009', label: 'L009' },
  { value: 'chr', label: 'CHR' },
  { value: 'other', label: 'Other' },
];

const FILTER_OPTIONS: Array<{ value: RouterFilterMode; label: string }> = [
  { value: 'online-first', label: 'Online First' },
  { value: 'default', label: 'Default Order' },
  { value: 'online-only', label: 'Online Only' },
];

export default function RouterSelectionScreen({
  userEmail,
  userData,
  savedRouters,
  onUpdateSavedRouters,
  onConnectRouter,
  onOpenAccount,
}: RouterSelectionScreenProps) {
  const { colors, styles } = useTheme();
  const [statuses, setStatuses] = useState<Record<string, any>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState<RouterFilterMode>('online-first');
  const [filterOpen, setFilterOpen] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  // Add Router Modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWifi, setNewWifi] = useState('');
  const [newModel, setNewModel] = useState('hap-ax3');
  const [creatingRouter, setCreatingRouter] = useState(false);
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);

  const fetchStatuses = useCallback(async () => {
    try {
      const list = await fetchAllRoutersStatusAPI();
      const map: Record<string, any> = {};
      list.forEach((item: any) => {
        if (item.id) map[item.id] = item;
      });
      setStatuses(map);
    } catch {}
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [{ profiles }] = await Promise.all([
        fetchRouterProfilesWithUserAPI(),
        fetchStatuses(),
      ]);
      if (profiles && profiles.length > 0) {
        const mapped = profiles.map((p) => ({ ...p, isCloudManaged: true }));
        await onUpdateSavedRouters(mapped);
      }
    } finally {
      setRefreshing(false);
    }
  }, [fetchStatuses, onUpdateSavedRouters]);

  useEffect(() => {
    fetchStatuses();
    const interval = setInterval(fetchStatuses, 30000);
    return () => clearInterval(interval);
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

  const handleCreateRouter = async () => {
    if (!newName.trim()) {
      Alert.alert('Required', 'Enter a router name.');
      return;
    }
    try {
      setCreatingRouter(true);
      const res = await generateCloudScriptAPI({
        name: newName.trim(),
        model: newModel,
        wifiName: newWifi.trim() || newName.trim(),
      });
      setGeneratedScript(res?.script || '');
      await handleRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to register router.');
    } finally {
      setCreatingRouter(false);
    }
  };

  const userName = userData?.name || (userEmail ? userEmail.split('@')[0] : 'Admin');
  const maxRouters = userData?.maxRouters || 1;
  const remainingDays =
    userData?.remainingDays != null
      ? userData.remainingDays
      : userData?.expiresAt
      ? Math.max(0, Math.ceil((new Date(userData.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : null;

  const activeFilterLabel = FILTER_OPTIONS.find((o) => o.value === filterMode)?.label || 'Online First';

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
    >
      {/* Header Row (matches Landing.css .landing-header) */}
      <View style={local.topRow}>
        <Text style={[local.pageTitle, { color: colors.foreground }]}>Dashboard</Text>
        <TouchableOpacity
          onPress={() => {
            setNewName('');
            setNewWifi('');
            setGeneratedScript(null);
            setAddOpen(true);
          }}
          style={[local.addBtn, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="add" size={16} color={colors.white} />
          <Text style={local.addBtnText}>Add Router</Text>
        </TouchableOpacity>
      </View>

      {/* Account Status Bar (matches mikman-app .account-status-bar mobile 2-row layout) */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onOpenAccount}
        style={[local.accountBar, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
      >
        <View style={local.accountRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
            <View
              style={[
                local.avatar,
                { backgroundColor: colors.primaryBgSubtle, borderColor: colors.primaryBorderSubtle },
              ]}
            >
              <Ionicons name="person-outline" size={13} color={colors.primary} />
            </View>
            <Text style={[local.accountName, { color: colors.foreground }]} numberOfLines={1}>
              {userName}
            </Text>
          </View>

          <View style={[local.settingsIconBtn, { backgroundColor: colors.secondary }]}>
            <Ionicons name="settings-outline" size={13} color={colors.textMuted} />
          </View>
        </View>

        <View style={local.accountRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: fontSizes.xs, color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
              {(userData?.quota || 'Standard').toUpperCase()}
            </Text>
            {remainingDays != null ? (
              <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>
                • {remainingDays > 0 ? `${remainingDays} d` : 'Expired'}
              </Text>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="server-outline" size={13} color={colors.primary} />
            <Text style={{ fontSize: fontSizes.xs, color: colors.foreground, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
              {savedRouters.length}/{maxRouters}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* Routers Bar + Filter Dropdown (matches .landing-routers-bar) */}
      <View style={local.filterBar}>
        <Text style={[local.sectionTitle, { color: colors.foreground }]}>Registered Routers</Text>
        <TouchableOpacity
          onPress={() => setFilterOpen(true)}
          style={[local.filterBtn, { backgroundColor: colors.primaryBgSubtle }]}
        >
          <Ionicons name="swap-vertical-outline" size={13} color={colors.primaryText} />
          <Text style={{ fontSize: fontSizes['2xs'], color: colors.primaryText, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
            {activeFilterLabel}
          </Text>
          <Ionicons name="chevron-down" size={13} color={colors.primaryText} />
        </TouchableOpacity>
      </View>

      {/* Router Cards (matches mikman-app .landing-router-card pixel-for-pixel) */}
      {sortedRouters.length === 0 ? (
        <View style={[local.emptyCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="server-outline" size={30} color={colors.primaryText} />
          <Text style={[local.emptyTitle, { color: colors.foreground }]}>
            {savedRouters.length === 0 ? 'No Routers Registered' : 'No Online Routers'}
          </Text>
          <TouchableOpacity
            onPress={() => (savedRouters.length === 0 ? setAddOpen(true) : setFilterMode('online-first'))}
            style={[styles.button, { marginTop: 6 }]}
          >
            <Text style={styles.buttonText}>
              {savedRouters.length === 0 ? 'Add Router' : 'Show All Routers'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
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
                style={[
                  local.routerCard,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.glassBorder,
                  },
                ]}
              >
                {/* Edge Column: Router Picture + Top-Right Status Dot + Router Name */}
                <View style={local.routerLeft}>
                  <View style={local.routerImgWrap}>
                    {img ? (
                      <Image
                        source={img}
                        style={[local.routerImg, !isOnline && { opacity: 0.65 }]}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={[local.routerFallbackIcon, { backgroundColor: colors.primaryBgSubtle }]}>
                        <Ionicons name="hardware-chip-outline" size={24} color={colors.primary} />
                      </View>
                    )}
                    <View
                      style={[
                        local.statusDot,
                        {
                          backgroundColor: isOnline ? colors.success : colors.textDim,
                          borderColor: colors.cardBg,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[local.routerName, { color: colors.foreground }]} numberOfLines={1}>
                    {router.name || 'MikroTik Router'}
                  </Text>
                </View>

                {/* Stats Area: Single Row (Stacked Horizontal Stat Rows + Side-by-Side Rings) */}
                {isConnecting ? (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator color={colors.primary} />
                  </View>
                ) : (
                  <View style={local.statsPanel}>
                    <View style={local.statCol}>
                      <View style={local.statItem}>
                        <View style={local.statLabelRow}>
                          <Ionicons name="people-outline" size={11} color={colors.textMuted} />
                          <Text style={[local.statLabel, { color: colors.textMuted }]} numberOfLines={1}>
                            Users
                          </Text>
                        </View>
                        <Text style={[local.statVal, { color: colors.foreground }]} numberOfLines={1}>
                          {usersVal}
                        </Text>
                      </View>

                      <View
                        style={[
                          local.statItem,
                          local.statItemDivider,
                          { borderTopColor: colors.glassBorder },
                        ]}
                      >
                        <View style={local.statLabelRow}>
                          <Ionicons name="time-outline" size={11} color={colors.textMuted} />
                          <Text style={[local.statLabel, { color: colors.textMuted }]} numberOfLines={1}>
                            Uptime
                          </Text>
                        </View>
                        <Text style={[local.statVal, { color: colors.foreground }]} numberOfLines={1}>
                          {uptimeVal}
                        </Text>
                      </View>
                    </View>

                    <View style={local.ringsCol}>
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
          style={[local.dropdownOverlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setFilterOpen(false)}
        >
          <View style={[local.dropdownMenu, { backgroundColor: colors.modalBg, borderColor: colors.glassBorder }]}>
            {FILTER_OPTIONS.map((opt) => {
              const active = opt.value === filterMode;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => {
                    setFilterMode(opt.value);
                    setFilterOpen(false);
                  }}
                  style={[
                    local.dropdownItem,
                    active && { backgroundColor: colors.primaryBgSubtle },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: fontSizes.sm,
                      fontFamily: active ? 'PlusJakartaSans-Bold' : 'PlusJakartaSans-SemiBold', includeFontPadding: false,
                      color: active ? colors.primaryText : colors.foreground,
                    }}
                  >
                    {opt.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={16} color={colors.primaryText} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Add Router Drawer */}
      <BottomDrawer
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        dismissDisabled={creatingRouter}
        title={generatedScript ? 'RouterOS Setup Script' : 'Register New Router'}
        heightRatio={0.72}
        footer={
          generatedScript ? (
            <TouchableOpacity
              onPress={async () => {
                await Clipboard.setStringAsync(generatedScript);
                Alert.alert('Copied', 'Setup script copied to clipboard.');
              }}
              style={[styles.button, local.drawerPrimaryBtn]}
            >
              <Ionicons name="copy-outline" size={16} color={colors.white} />
              <Text style={styles.buttonText}>Copy Script</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              disabled={creatingRouter}
              onPress={handleCreateRouter}
              style={[styles.button, local.drawerPrimaryBtn, creatingRouter && styles.buttonDisabled]}
            >
              {creatingRouter ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <>
                  <Ionicons name="terminal-outline" size={16} color={colors.white} />
                  <Text style={styles.buttonText}>Generate Setup Script</Text>
                </>
              )}
            </TouchableOpacity>
          )
        }
      >
        {generatedScript ? (
          <View style={{ gap: 12 }}>
            <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted }}>
              Paste this script into your MikroTik Terminal (WinBox / WebFig) to link your router:
            </Text>
            <View style={[local.scriptBox, { backgroundColor: colors.inputBg, borderColor: colors.glassBorder }]}>
              <Text style={{ fontFamily: 'monospace', fontSize: fontSizes['2xs'], color: colors.foreground }}>
                {generatedScript}
              </Text>
            </View>
          </View>
        ) : (
          <View>
            <Text style={styles.label}>Router Name</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="e.g. Main Cafe Router"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>Wi-Fi SSID</Text>
            <TextInput
              value={newWifi}
              onChangeText={setNewWifi}
              placeholder="e.g. Cafe-Hotspot"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>Hardware Model</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              {MODELS.map((m) => (
                <TouchableOpacity
                  key={m.value}
                  onPress={() => setNewModel(m.value)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: newModel === m.value ? colors.primary : colors.slateBtnBg,
                  }}
                >
                  <Text style={{ color: colors.white, fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>{m.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </BottomDrawer>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  container: { paddingVertical: 12, paddingHorizontal: 10, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  pageTitle: { fontSize: fontSizes.lg, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 8,
  },
  addBtnText: { color: darkColors.white, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  accountBar: {
    flexDirection: 'column',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
    gap: 8,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
  },
  avatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountName: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, flexShrink: 1 },
  settingsIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  emptyCard: {
    padding: 28,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  routerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 6,
    paddingRight: 8,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  routerLeft: {
    width: 66,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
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
  routerFallbackIcon: {
    width: 48,
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2,
    position: 'absolute',
    top: 0,
    right: 0,
  },
  routerName: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    textAlign: 'center',
    width: '100%',
  },
  statsPanel: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  statLabel: {
    fontSize: 9.5,
    fontFamily: 'PlusJakartaSans-Regular', includeFontPadding: false,
  },
  statVal: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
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
  },
  dropdownMenu: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 6,
    gap: 2,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
  },
  drawerPrimaryBtn: {
    minHeight: 44,
  },
  scriptBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
});
