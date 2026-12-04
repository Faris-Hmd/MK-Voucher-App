import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import BottomDrawer from '../components/BottomDrawer';
import { loadConfig, saveConfig, RouterConfig } from '../store';
import {
  fetchRouterStatusAPI,
  updateRouterProfileAPI,
  provisionWifiSSIDAPI,
  provisionHotspotServerAPI,
  provisionHotspotFilesAPI,
  fetchHotspotUploadJobStatusAPI,
  generateCloudScriptAPI,
  deleteRouterProfileAPI,
  formatUptimeAPI,
  RouterStatusResponse,
} from '../api';

const HARDWARE_MODELS = [
  { value: 'hap-ax3', label: 'hAP AX³' },
  { value: 'hap-ax2', label: 'hAP AX²' },
  { value: 'hap-ac3', label: 'hAP AC³' },
  { value: 'hap-ac2', label: 'hAP AC²' },
  { value: 'l009', label: 'L009' },
  { value: 'chr', label: 'CHR' },
  { value: 'other', label: 'Other' },
];

export default function RouterSettingsScreen({
  onRouterDeleted,
}: {
  onRouterDeleted?: () => void;
}) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [router, setRouter] = useState<RouterConfig | null>(null);
  const [status, setStatus] = useState<RouterStatusResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [model, setModel] = useState('hap-ax3');
  const [timezone, setTimezone] = useState('Africa/Khartoum');
  const [wifiSsid, setWifiSsid] = useState('');
  const [hotspotName, setHotspotName] = useState('');
  const [cardLabel, setCardLabel] = useState('');

  // Loading flags
  const [savingInfo, setSavingInfo] = useState(false);
  const [savingWifi, setSavingWifi] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);
  const [provServer, setProvServer] = useState(false);
  const [provFiles, setProvFiles] = useState(false);
  const [genScript, setGenScript] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [scriptText, setScriptText] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const cfg = await loadConfig();
      if (cfg) {
        setRouter(cfg);
        setName(cfg.name || '');
        setModel(cfg.model || 'hap-ax3');
        setTimezone(cfg.timezone || 'Africa/Khartoum');
        setWifiSsid(cfg.wifiName || '');
        setHotspotName(cfg.hotspotWifiName || '');
        setCardLabel(cfg.cardPrintLabel || '');
      }
      const st = await fetchRouterStatusAPI().catch(() => null);
      if (st) {
        setStatus(st);
        if (st.timezone && !cfg?.timezone) setTimezone(st.timezone);
        if (st.wifiName && !cfg?.wifiName) setWifiSsid(st.wifiName);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveInfo = async () => {
    if (!router?.id) return;
    try {
      setSavingInfo(true);
      const updates = {
        name: name.trim(),
        model,
        timezone: timezone.trim(),
      };
      await updateRouterProfileAPI(router.id, updates);
      const updatedRouter = { ...router, ...updates };
      await saveConfig(updatedRouter);
      if (mountedRef.current) setRouter(updatedRouter);
      Alert.alert('Saved', 'Router information updated successfully.');
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Could not update router info.');
    } finally {
      if (mountedRef.current) setSavingInfo(false);
    }
  };

  const handleSaveWifi = async () => {
    if (!router?.id || !wifiSsid.trim()) {
      Alert.alert('Validation', 'Enter a Wi-Fi SSID.');
      return;
    }
    try {
      setSavingWifi(true);
      const trimmedSsid = wifiSsid.trim();
      await provisionWifiSSIDAPI(router.id, trimmedSsid);
      await updateRouterProfileAPI(router.id, { wifiName: trimmedSsid });
      const updatedRouter = { ...router, wifiName: trimmedSsid };
      await saveConfig(updatedRouter);
      if (mountedRef.current) setRouter(updatedRouter);
      Alert.alert('Updated', 'Wi-Fi SSID provisioned on router.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update Wi-Fi SSID.');
    } finally {
      if (mountedRef.current) setSavingWifi(false);
    }
  };

  const handleSaveBranding = async () => {
    if (!router?.id) return;
    try {
      setSavingBrand(true);
      const updates = {
        useCustomHotspotName: Boolean(hotspotName.trim()),
        hotspotWifiName: hotspotName.trim(),
        useCustomPrintLabel: Boolean(cardLabel.trim()),
        cardPrintLabel: cardLabel.trim(),
      };
      await updateRouterProfileAPI(router.id, updates);
      const updatedRouter = { ...router, ...updates };
      await saveConfig(updatedRouter);
      if (mountedRef.current) setRouter(updatedRouter);
      Alert.alert('Saved', 'Branding settings updated.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to save branding.');
    } finally {
      if (mountedRef.current) setSavingBrand(false);
    }
  };

  const handleProvisionServer = () => {
    if (!router?.id) return;
    Alert.alert('Provision Hotspot Server', 'Configure the Hotspot Server on this MikroTik router?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Provision',
        onPress: async () => {
          try {
            setProvServer(true);
            const res = await provisionHotspotServerAPI(router.id!);
            Alert.alert('Success', res?.message || 'Hotspot Server provisioned.');
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Failed to provision Hotspot Server.');
          } finally {
            setProvServer(false);
          }
        },
      },
    ]);
  };

  const handleProvisionFiles = async () => {
    if (!router?.id) return;
    const brand = hotspotName.trim() || wifiSsid.trim() || status?.wifiName || 'MikroTik Wi-Fi';
    try {
      setProvFiles(true);
      const res = await provisionHotspotFilesAPI(router.id, { wifiName: brand });
      if (res?.jobId) {
        let done = false;
        let attempts = 0;
        while (!done && attempts < 45) {
          if (!mountedRef.current) return;
          await new Promise((r) => setTimeout(r, 2000));
          if (!mountedRef.current) return;
          attempts++;
          const job = await fetchHotspotUploadJobStatusAPI(router.id, res.jobId);
          if (job.status === 'completed') done = true;
          else if (job.status === 'failed') throw new Error(job.error || 'Upload failed');
        }
        if (!done) {
          throw new Error('Hotspot file upload timed out before completing.');
        }
      }
      if (mountedRef.current) {
        Alert.alert('Success', 'Hotspot portal files uploaded to router.');
      }
    } catch (e: any) {
      if (mountedRef.current) {
        Alert.alert('Error', e?.message || 'Failed to upload hotspot files.');
      }
    } finally {
      if (mountedRef.current) setProvFiles(false);
    }
  };

  const handleGenerateScript = async () => {
    if (!router?.id) return;
    try {
      setGenScript(true);
      const res = await generateCloudScriptAPI({
        id: router.id,
        name: name.trim() || router.name || 'MikroTik',
        model,
        wifiName: wifiSsid.trim() || 'MIKMAN-WIFI',
        user: router.user || 'admin',
        timezone,
      });
      setScriptText(res?.script || '');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to generate terminal script.');
    } finally {
      setGenScript(false);
    }
  };

  const handleDeleteRouter = () => {
    if (!router?.id) return;
    Alert.alert('Delete Router', `Remove "${router.name || router.id}" from your account?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeleting(true);
            await deleteRouterProfileAPI(router.id!);
            if (onRouterDeleted) onRouterDeleted();
          } catch (e: any) {
            Alert.alert('Delete Failed', e?.message || 'Could not delete router.');
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  const memTotal = status?.totalMemory ? Math.round(status.totalMemory / (1024 * 1024)) : null;
  const memUsed =
    status?.totalMemory && status?.freeMemory != null
      ? Math.round((status.totalMemory - status.freeMemory) / (1024 * 1024))
      : null;

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadData();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      <PageHeaderCard
        icon="settings-outline"
        title="Router Settings"
        subtitle="Hardware, Wi-Fi, branding & provisioning"
      />

      {/* Hardware Summary */}
      {status?.online ? (
        <View style={styles.card}>
          <Text style={s.sectionTitle}>Router Hardware</Text>
          <View style={s.hwGrid}>
            <HwStat label="Board" value={status.resources?.['board-name'] || 'MikroTik'} />
            <HwStat label="RouterOS" value={status.resources?.version || '7.x'} />
            <HwStat label="CPU" value={status.cpuLoad != null ? `${status.cpuLoad}%` : '—'} />
            <HwStat label="RAM" value={memUsed != null && memTotal ? `${memUsed}/${memTotal}MB` : '—'} />
            <HwStat label="Uptime" value={formatUptimeAPI(status.uptime)} />
            <HwStat label="Temp" value={status.temperature != null ? `${status.temperature}°C` : '—'} />
          </View>
        </View>
      ) : null}

      {/* Router Info */}
      <View style={styles.card}>
        <Text style={s.sectionTitle}>Router Information</Text>

        <Text style={styles.label}>Router Name</Text>
        <TextInput value={name} onChangeText={setName} style={styles.input} placeholderTextColor={colors.textMuted} />

        <Text style={styles.label}>Hardware Model</Text>
        <View style={s.modelGrid}>
          {HARDWARE_MODELS.map((m) => {
            const active = model === m.value;
            return (
              <TouchableOpacity
                key={m.value}
                onPress={() => setModel(m.value)}
                style={[s.modelChip, active && s.modelChipActive]}
              >
                <Text style={[s.modelChipText, active && s.modelChipTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Timezone</Text>
        <TextInput value={timezone} onChangeText={setTimezone} style={styles.input} placeholderTextColor={colors.textMuted} />

        <TouchableOpacity
          disabled={savingInfo}
          onPress={handleSaveInfo}
          style={[styles.button, savingInfo && styles.buttonDisabled]}
        >
          {savingInfo ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonText}>Save Router Info</Text>}
        </TouchableOpacity>
      </View>

      {/* Wi-Fi SSID */}
      <View style={styles.card}>
        <Text style={s.sectionTitle}>Wi-Fi SSID</Text>
        <Text style={styles.label}>Broadcast Network Name</Text>
        <TextInput value={wifiSsid} onChangeText={setWifiSsid} style={styles.input} placeholder="e.g. Cafe-WiFi" placeholderTextColor={colors.textMuted} />
        <TouchableOpacity
          disabled={savingWifi}
          onPress={handleSaveWifi}
          style={[styles.button, savingWifi && styles.buttonDisabled]}
        >
          {savingWifi ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonText}>Update Wi-Fi SSID</Text>}
        </TouchableOpacity>
      </View>

      {/* Branding */}
      <View style={styles.card}>
        <Text style={s.sectionTitle}>Portal & Card Branding</Text>
        <Text style={styles.label}>Hotspot Login Portal Title</Text>
        <TextInput value={hotspotName} onChangeText={setHotspotName} style={styles.input} placeholder="Optional custom title" placeholderTextColor={colors.textMuted} />
        <Text style={styles.label}>Printed Voucher Card Label</Text>
        <TextInput value={cardLabel} onChangeText={setCardLabel} style={styles.input} placeholder="Optional print header" placeholderTextColor={colors.textMuted} />
        <TouchableOpacity
          disabled={savingBrand}
          onPress={handleSaveBranding}
          style={[styles.button, savingBrand && styles.buttonDisabled]}
        >
          {savingBrand ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonText}>Save Branding</Text>}
        </TouchableOpacity>
      </View>

      {/* Provisioning Tools */}
      <View style={[styles.card, s.toolsCard]}>
        <Text style={[s.sectionTitle, s.sectionTitleNoMargin]}>Provisioning Tools</Text>
        <TouchableOpacity
          disabled={provServer}
          onPress={handleProvisionServer}
          style={[styles.buttonSlate, provServer && styles.buttonDisabled]}
        >
          {provServer ? (
            <ActivityIndicator color={colors.foreground} />
          ) : (
            <>
              <Ionicons name="server-outline" size={16} color={colors.foreground} />
              <Text style={styles.buttonSlateText}>Provision Hotspot Server</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          disabled={provFiles}
          onPress={handleProvisionFiles}
          style={[styles.buttonSlate, provFiles && styles.buttonDisabled]}
        >
          {provFiles ? (
            <ActivityIndicator color={colors.foreground} />
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={16} color={colors.foreground} />
              <Text style={styles.buttonSlateText}>Upload Hotspot Portal Files</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          disabled={genScript}
          onPress={handleGenerateScript}
          style={[styles.button, genScript && styles.buttonDisabled]}
        >
          {genScript ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <Ionicons name="terminal-outline" size={16} color={colors.white} />
              <Text style={styles.buttonText}>View RouterOS Setup Script</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Danger Zone */}
      <View style={[styles.card, s.dangerCard]}>
        <Text style={[s.sectionTitle, s.dangerTitle]}>Danger Zone</Text>
        <TouchableOpacity
          disabled={deleting}
          onPress={handleDeleteRouter}
          style={[styles.buttonDanger, deleting && styles.buttonDisabled]}
        >
          {deleting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <Ionicons name="trash-outline" size={16} color={colors.white} />
              <Text style={styles.buttonText}>Delete Router</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Script Drawer */}
      <BottomDrawer
        visible={Boolean(scriptText)}
        onClose={() => setScriptText(null)}
        title="RouterOS Terminal Script"
        heightRatio={0.72}
        footer={
          <TouchableOpacity
            onPress={async () => {
              if (scriptText) {
                await Clipboard.setStringAsync(scriptText);
                Alert.alert('Copied', 'Script copied to clipboard.');
              }
            }}
            style={[styles.button, s.drawerPrimaryBtn]}
          >
            <Ionicons name="copy-outline" size={16} color={colors.white} />
            <Text style={styles.buttonText}>Copy Script</Text>
          </TouchableOpacity>
        }
      >
        <View style={s.scriptBox}>
          <Text style={s.scriptText}>{scriptText}</Text>
        </View>
      </BottomDrawer>
    </ScrollView>
  );
}

function HwStat({ label, value }: { label: string; value: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.hwStatItem}>
      <Text style={s.hwStatLabel}>{label}</Text>
      <Text style={s.hwStatVal} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: spacing['3xl'] },
    sectionTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      marginBottom: spacing.md,
      ...fonts.extrabold,
    },
    sectionTitleNoMargin: { marginBottom: 0 },
    toolsCard: { gap: 10 },
    dangerCard: { borderColor: c.dangerBorderSubtle },
    dangerTitle: { color: c.dangerText },
    hwGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    hwStatItem: { width: '48%', paddingVertical: spacing.xs },
    hwStatLabel: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    hwStatVal: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.extrabold,
    },
    modelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.md },
    modelChip: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    modelChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    modelChipText: {
      color: c.foreground,
      fontSize: fontSizes['2xs'],
      ...fonts.bold,
    },
    modelChipTextActive: {
      color: c.white,
    },
    drawerPrimaryBtn: { minHeight: 44 },
    scriptBox: {
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      padding: spacing.md,
    },
    scriptText: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      ...fonts.mono,
    },
  });
