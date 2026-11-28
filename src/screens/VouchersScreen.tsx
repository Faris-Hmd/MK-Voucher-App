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
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../ThemeContext';
import { darkColors, lightColors, fontSizes } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import BottomDrawer from '../components/BottomDrawer';
import ConfirmModal from '../components/ConfirmModal';
import CreateBatchDrawer, { CreateBatchPayload } from '../components/CreateBatchDrawer';
import {
  fetchVoucherBatchesAPI,
  fetchProfilesAPI,
  fetchVoucherBatchDetailAPI,
  createVouchersAPI,
  fetchVoucherJobStatusAPI,
  getVoucherCodesAPI,
  deleteVouchersAPI,
  cleanupExpiredBatchVouchersAPI,
  VoucherBatch,
  VoucherBatchDetail,
  ProfileItem,
} from '../api';
import { loadConfig } from '../store';
import { formatRelativeAge, formatBytes, formatCurrency, formatDurationSeconds } from '../lib/helpers';
import { CircularRing } from '../components/Gauges';

export default function VouchersScreen() {
  const { colors, styles } = useTheme();
  const [batches, setBatches] = useState<VoucherBatch[]>([]);
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  // Create Batch Drawer
  const [createOpen, setCreateOpen] = useState(false);

  // Batch Detail Modal
  const [activeBatch, setActiveBatch] = useState<VoucherBatch | null>(null);
  const [batchDetail, setBatchDetail] = useState<VoucherBatchDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'unused' | 'active' | 'expired'>('unused');
  const [detailSearch, setDetailSearch] = useState('');
  const [busyAction, setBusyAction] = useState<'cleanup' | 'delete' | 'download' | 'share' | null>(null);
  const actionBusy = busyAction !== null;
  const [confirmAction, setConfirmAction] = useState<'cleanup' | 'delete' | null>(null);
  const [wifiLabel, setWifiLabel] = useState('WI-FI ACCESS');

  const loadData = useCallback(async (isRef = false) => {
    if (!isRef) setLoading(true);
    try {
      const cfg = await loadConfig();
      if (cfg) {
        setWifiLabel(cfg.cardPrintLabel || cfg.hotspotWifiName || cfg.wifiName || cfg.name || 'WI-FI ACCESS');
      }
      const [b, p] = await Promise.all([
        fetchVoucherBatchesAPI().catch(() => []),
        fetchProfilesAPI().catch(() => []),
      ]);
      setBatches(Array.isArray(b) ? b : []);
      setProfiles(Array.isArray(p) ? p : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredBatches = useMemo(() => {
    if (!search.trim()) return batches;
    const q = search.toLowerCase().trim();
    return batches.filter(
      (b) =>
        (b.profile || '').toLowerCase().includes(q) ||
        (b.cleanComment || b.comment || '').toLowerCase().includes(q) ||
        (b.printLabel || '').toLowerCase().includes(q)
    );
  }, [batches, search]);

  const groupedBatches = useMemo(() => {
    const map = new Map<string, VoucherBatch[]>();
    filteredBatches.forEach((b) => {
      const key = b.profile || 'Default';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(b);
    });
    return Array.from(map.entries()).map(([profile, items]) => ({ profile, items }));
  }, [filteredBatches]);

  const totals = useMemo(() => {
    let total = 0;
    let unused = 0;
    let active = 0;
    batches.forEach((b) => {
      total += b.originalCount || 0;
      unused += b.unusedCount || 0;
      active += b.activeCount || 0;
    });
    return { batches: batches.length, total, unused, active };
  }, [batches]);

  const openBatchDetail = async (batch: VoucherBatch) => {
    setActiveBatch(batch);
    setBatchDetail(null);
    setDetailTab('unused');
    setDetailSearch('');
    setDetailLoading(true);
    try {
      const detail = await fetchVoucherBatchDetailAPI(
        batch.profile,
        batch.comment,
        batch.printLabel,
        batch.batchId
      );
      setBatchDetail(detail);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load batch details');
      setActiveBatch(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateBatch = async (
    payload: CreateBatchPayload,
    onProgress: (pct: number) => void
  ) => {
    const res = await createVouchersAPI(
      payload.profile,
      payload.count,
      payload.userLength,
      payload.comment
    );

    if (res?.jobId) {
      let done = false;
      let attempts = 0;
      while (!done && attempts < 90) {
        await new Promise((r) => setTimeout(r, 450));
        attempts++;
        try {
          const job = await fetchVoucherJobStatusAPI(res.jobId);
          if (typeof job.progress === 'number') onProgress(job.progress);
          if (job.status === 'completed') done = true;
          else if (job.status === 'failed') throw new Error(job.error || 'Generation failed');
        } catch (err: any) {
          if (err?.message && err.message !== 'Generation failed' && attempts <= 5) continue;
          if (err?.message === 'Generation failed') throw err;
          if (attempts > 5) done = true;
        }
      }
    }

    onProgress(100);
    await loadData(true);
  };

  const handleExportBatch = async (mode: 'share' | 'download') => {
    if (!activeBatch) return;
    try {
      setBusyAction(mode);
      let codes: string[] = [];
      try {
        const res = await getVoucherCodesAPI(
          activeBatch.profile,
          activeBatch.comment,
          activeBatch.printLabel,
          'unused',
          activeBatch.batchId
        );
        codes = res?.codes || [];
      } catch {
        codes = (batchDetail?.unusedVouchers || []).map((v) => v.name);
      }

      if (codes.length === 0) {
        Alert.alert('No Unused Vouchers', 'There are no unused vouchers left in this batch to export.');
        return;
      }

      const escapeHtml = (s: string) =>
        String(s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const rawNetworkName = (wifiLabel || activeBatch.printLabel || 'Wi-Fi Hotspot').trim();
      const rawProfileName = (activeBatch.profile || 'Profile').trim();
      const networkName = escapeHtml(rawNetworkName);
      const profileName = escapeHtml(rawProfileName);
      const formattedDate = escapeHtml(
        new Date().toLocaleString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      );

      const wifiSvg = `<svg class="wifi-ico" viewBox="0 0 16 14" xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="11.5" r="1.4" fill="#000"/><path d="M5 8.8 Q8 6.3 11 8.8" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/><path d="M2.2 6 Q8 1.8 13.8 6" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/></svg>`;

      // Exact mikman-app A4 layout: 7 cols x 14 rows = 98 cards per page
      const itemsPerPage = 7 * 14;
      const pagesHtml: string[] = [];
      for (let i = 0; i < codes.length; i += itemsPerPage) {
        const pageCodes = codes.slice(i, i + itemsPerPage);
        const cardsHtml = pageCodes
          .map(
            (code) => `
            <div class="card">
              <div class="wifi-row">${wifiSvg}<span class="wifi-name">${networkName}</span></div>
              <div class="pin">${escapeHtml(code)}</div>
              <div class="profile">${profileName}</div>
            </div>`
          )
          .join('');

        pagesHtml.push(`
          <div class="page">
            <div class="page-header">
              <span>WiFi: ${networkName} | Profile: ${profileName} | Vouchers: ${codes.length}</span>
              <span>Printed: ${formattedDate}</span>
            </div>
            <div class="grid">${cardsHtml}</div>
          </div>
        `);
      }

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
            <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&display=swap" rel="stylesheet" />
            <style>
              @page { size: A4 portrait; margin: 0; }
              * { box-sizing: border-box; margin: 0; padding: 0; }
              html, body {
                width: 210mm;
                background: #ffffff;
                font-family: "Cairo", "Noto Sans Arabic", "Roboto", -apple-system, BlinkMacSystemFont, sans-serif;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                -webkit-font-smoothing: antialiased;
              }
              .page {
                width: 210mm;
                height: 297mm;
                padding: 9mm 8.6mm 7mm 8.6mm;
                page-break-after: always;
                break-after: page;
                overflow: hidden;
              }
              .page:last-child { page-break-after: auto; break-after: auto; }
              .page-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                font-size: 3mm;
                font-weight: 600;
                color: #404040;
                padding-bottom: 1.5mm;
                margin-bottom: 2.2mm;
                border-bottom: 0.3mm solid #cccccc;
              }
              .grid {
                display: grid;
                grid-template-columns: repeat(7, 26.5mm);
                grid-auto-rows: 18.5mm;
                column-gap: 1.2mm;
                row-gap: 0.8mm;
              }
              .card {
                width: 26.5mm;
                height: 18.5mm;
                border: 0.3mm solid #333333;
                border-radius: 1.2mm;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: space-evenly;
                padding: 0.9mm 1mm 1.2mm 1mm;
                overflow: hidden;
              }
              .wifi-row {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 0.9mm;
                max-width: 100%;
              }
              .wifi-ico { width: 2.8mm; height: 2.4mm; flex-shrink: 0; }
              .wifi-name {
                font-size: 2.7mm;
                font-weight: 800;
                color: #000000;
                line-height: 1.3;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .pin {
                font-size: 3.85mm;
                font-weight: 800;
                color: #000000;
                letter-spacing: 0.2mm;
                line-height: 1.05;
              }
              .profile {
                font-size: 2.5mm;
                font-weight: 700;
                color: #333333;
                line-height: 1.35;
                white-space: nowrap;
                max-width: 100%;
              }
            </style>
          </head>
          <body>${pagesHtml.join('')}</body>
        </html>
      `;

      // Omit fixed pixel width/height so Android renders crisp full-DPI vector A4 PDF
      const { uri } = await Print.printToFileAsync({ html });

      // Clean human-readable filename: "<WiFi> - <Profile> (<Count>).pdf"
      const sanitize = (s: string, fallback: string) =>
        s.replace(/[|/\\:*?"<>]+/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
      const safeWifi = sanitize(rawNetworkName, 'WiFi');
      const safeProfile = sanitize(rawProfileName, 'Profile');
      const baseName = `${safeWifi} - ${safeProfile} (${codes.length})`;
      const fileName = `${baseName}.pdf`;

      let finalUri = uri;
      const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (targetDir) {
        const vouchersDir = targetDir + 'vouchers/';
        const dirInfo = await FileSystem.getInfoAsync(vouchersDir);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(vouchersDir, { intermediates: true });
        }
        finalUri = vouchersDir + fileName;
        const existing = await FileSystem.getInfoAsync(finalUri);
        if (existing.exists) {
          await FileSystem.deleteAsync(finalUri, { idempotent: true });
        }
        await FileSystem.copyAsync({ from: uri, to: finalUri });
      }

      if (mode === 'download' && Platform.OS === 'android') {
        const perms = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!perms.granted) return;
        const base64 = await FileSystem.readAsStringAsync(finalUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        // Pass baseName without .pdf because Android SAF appends .pdf for application/pdf
        const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
          perms.directoryUri,
          baseName,
          'application/pdf'
        );
        await FileSystem.writeAsStringAsync(destUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        Alert.alert('Downloaded', `Saved ${fileName}`);
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(finalUri, {
          UTI: '.pdf',
          mimeType: 'application/pdf',
          dialogTitle: fileName,
        });
      } else {
        Alert.alert('Saved', `PDF saved as ${fileName}`);
      }
    } catch (e: any) {
      Alert.alert('Export Error', e?.message || 'Could not generate PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanupExpired = () => {
    if (!activeBatch) return;
    setConfirmAction('cleanup');
  };

  const executeCleanupExpired = async () => {
    if (!activeBatch) return;
    try {
      setBusyAction('cleanup');
      await cleanupExpiredBatchVouchersAPI({
        profile: activeBatch.profile,
        comment: activeBatch.comment,
        printLabel: activeBatch.printLabel,
        batchId: activeBatch.batchId,
      });
      setConfirmAction(null);
      setDetailLoading(true);
      await loadData(true);
      await openBatchDetail(activeBatch);
    } catch (e: any) {
      setConfirmAction(null);
      Alert.alert('Error', e?.message || 'Cleanup failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteBatch = () => {
    if (!activeBatch) return;
    setConfirmAction('delete');
  };

  const executeDeleteBatch = async () => {
    if (!activeBatch) return;
    try {
      setBusyAction('delete');
      let ids: string[] = [];
      try {
        const res = await getVoucherCodesAPI(
          activeBatch.profile,
          activeBatch.comment,
          activeBatch.printLabel,
          'all',
          activeBatch.batchId
        );
        ids = res?.codes || [];
      } catch { }

      if (ids.length === 0 && batchDetail) {
        ids = [
          ...(batchDetail.unusedVouchers || []),
          ...(batchDetail.activeVouchers || []),
          ...(batchDetail.expiredVouchers || []),
        ]
          .map((v) => v['.id'] || v.id || v.name)
          .filter(Boolean) as string[];
      }

      if (ids.length > 0) {
        await deleteVouchersAPI(ids, true);
      }
      setConfirmAction(null);
      setActiveBatch(null);
      await loadData(true);
    } catch (e: any) {
      setConfirmAction(null);
      Alert.alert('Delete Failed', e?.message || 'Failed to delete batch');
    } finally {
      setBusyAction(null);
    }
  };

  const activeBatchStats = useMemo(() => {
    if (!activeBatch) return null;
    const matchedProfile = profiles.find((p) => p.name === activeBatch.profile);
    const total = batchDetail?.originalCount ?? activeBatch.originalCount ?? 0;
    const unused = batchDetail?.unusedCount ?? activeBatch.unusedCount ?? 0;
    const active = batchDetail?.activeCount ?? activeBatch.activeCount ?? 0;
    const expired = batchDetail?.expiredCount ?? activeBatch.expiredCount ?? 0;
    const used = active + expired;
    const safeTotal = Math.max(1, total);
    const usagePct = total > 0 ? Math.round((used / safeTotal) * 100) : 0;
    const unusedPct = total > 0 ? Math.round((unused / safeTotal) * 100) : 0;
    const activePct = total > 0 ? Math.round((active / safeTotal) * 100) : 0;
    const expiredPct = total > 0 ? Math.max(0, 100 - unusedPct - activePct) : 0;

    const rawPrice =
      activeBatch.price ??
      activeBatch.revenue ??
      matchedProfile?.price ??
      matchedProfile?.revenue;
    const unitPrice = rawPrice != null && !isNaN(Number(rawPrice)) ? Number(rawPrice) : 0;
    const revenueText =
      activeBatch.formattedPrice ||
      matchedProfile?.formattedPrice ||
      (unitPrice > 0 ? formatCurrency(unitPrice) : 'Free');

    const rawValidity =
      activeBatch.validityBadge ||
      activeBatch.validity ||
      matchedProfile?.validityBadge ||
      matchedProfile?.validity;
    const timeLimit = !rawValidity || rawValidity === '∞' ? 'Unlimited' : rawValidity;

    const rawDataBadge = activeBatch.dataBadge || matchedProfile?.dataBadge;
    const mb = activeBatch.dataLimitMB ?? activeBatch.limitMB ?? matchedProfile?.limitMB;
    let dataLimit = 'Unlimited';
    if (rawDataBadge && rawDataBadge !== '∞') {
      dataLimit = rawDataBadge;
    } else if (!activeBatch.isUnlimited && !matchedProfile?.isUnlimited && mb && mb > 0) {
      dataLimit = mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB` : `${mb} MB`;
    }

    return {
      total,
      unused,
      active,
      expired,
      used,
      usagePct,
      unusedPct,
      activePct,
      expiredPct,
      revenueText,
      timeLimit,
      dataLimit,
    };
  }, [activeBatch, batchDetail, profiles]);

  const detailItems = useMemo(() => {
    if (!batchDetail) return [];
    const list =
      detailTab === 'unused'
        ? batchDetail.unusedVouchers || []
        : detailTab === 'active'
          ? batchDetail.activeVouchers || []
          : batchDetail.expiredVouchers || [];
    if (!detailSearch.trim()) return list;
    const q = detailSearch.toLowerCase().trim();
    return list.filter(
      (v) =>
        (v.name || '').toLowerCase().includes(q) ||
        (v.deviceName || '').toLowerCase().includes(q)
    );
  }, [batchDetail, detailTab, detailSearch]);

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
        icon="ticket-outline"
        title="Vouchers"
        subtitle="Generate, track & print batches"
        rightElement={
          <TouchableOpacity
            onPress={() => setCreateOpen(true)}
            style={[local.primarySmallBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={local.primarySmallBtnText}>Create</Text>
          </TouchableOpacity>
        }
      />

      {/* Telemetry Summary Grid */}
      <View style={local.statsGrid}>
        <StatCard icon="layers-outline" label="Batches" value={totals.batches} />
        <StatCard icon="ticket-outline" label="Total Cards" value={totals.total} iconColor={colors.primaryText} />
        <StatCard icon="checkmark-circle-outline" label="Unused" value={totals.unused} iconColor={colors.successText} />
        <StatCard icon="pulse-outline" label="Active" value={totals.active} iconColor={colors.warningText} />
      </View>

      {/* Search Bar */}
      <View style={[local.searchBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search batches by profile or comment..."
          placeholderTextColor={colors.textMuted}
          style={[local.searchInput, { color: colors.foreground }]}
        />
      </View>

      {loading ? (
        <View style={local.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : filteredBatches.length === 0 ? (
        <View style={[local.emptyCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="folder-open-outline" size={28} color={colors.textMuted} />
          <Text style={[local.emptyTitle, { color: colors.foreground }]}>No voucher batches found</Text>
          <TouchableOpacity onPress={() => setCreateOpen(true)} style={[styles.button, { marginTop: 6 }]}>
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={styles.buttonText}>Create Batch</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {groupedBatches.map((group) => {
            const first = group.items[0];
            const validityBadge = first?.validityBadge;
            const dataBadge = first?.dataBadge;
            const formattedPrice = first?.formattedPrice;

            return (
              <View
                key={group.profile}
                style={[local.profileGroupCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
              >
                {/* Profile Group Header */}
                <View style={[local.profileGroupHeader, { borderBottomColor: colors.glassBorder }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 }}>
                    <Ionicons name="folder-open-outline" size={16} color={colors.primaryText} />
                    <Text style={[local.batchProfile, { color: colors.foreground }]} numberOfLines={1}>
                      {group.profile}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    {validityBadge && validityBadge !== '∞' ? (
                      <View style={[local.metaPill, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                        <Text style={[local.metaPillText, { color: colors.primaryText }]}>{validityBadge}</Text>
                      </View>
                    ) : null}
                    {dataBadge && dataBadge !== '∞' ? (
                      <View style={[local.metaPill, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                        <Text style={[local.metaPillText, { color: colors.primaryText }]}>{dataBadge}</Text>
                      </View>
                    ) : null}
                    {formattedPrice ? (
                      <View style={[local.metaPill, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                        <Text style={[local.metaPillText, { color: colors.successText }]}>{formattedPrice}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Batches inside this profile */}
                <View>
                  {group.items.map((batch, idx) => {
                    const rawTotal = batch.originalCount || 0;
                    const total = Math.max(1, rawTotal);
                    const unusedPct = Math.round(((batch.unusedCount || 0) / total) * 100);
                    const ringColor =
                      unusedPct > 30 ? colors.success : unusedPct > 10 ? colors.warning : colors.danger;
                    const batchLabel = (batch.cleanComment || batch.comment || '').trim();

                    return (
                      <View key={batch.batchId || `${batch.profile}_${batch.comment}_${idx}`}>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => openBatchDetail(batch)}
                          style={local.batchCard}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <CircularRing
                              size={42}
                              strokeWidth={3.5}
                              percent={unusedPct}
                              color={ringColor}
                              trackColor={colors.secondary}
                              centerText={String(rawTotal)}
                              centerFontSize={fontSizes['3xs']}
                              textColor={colors.foreground}
                            />

                            <View style={{ flex: 1, minWidth: 0, gap: 6, justifyContent: 'center' }}>
                              {/* Comment row (only when batch has a comment) */}
                              {batchLabel ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                  <Text style={[local.batchComment, { color: colors.foreground }]} numberOfLines={1}>
                                    {batchLabel}
                                  </Text>
                                  {batch.createdAt ? (
                                    <Text style={[local.batchAgeText, { color: colors.textMuted }]}>
                                      {formatRelativeAge(batch.createdAt)}
                                    </Text>
                                  ) : null}
                                </View>
                              ) : null}

                              {/* Dot-Coded Stat Counts centered beside the ring */}
                              <View style={[local.batchFooter, local.batchFooterCentered]}>
                                <View style={local.batchStatChip}>
                                  <View style={[local.batchStatDot, { backgroundColor: colors.success }]} />
                                  <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Unused</Text>
                                  <Text style={[local.batchStatVal, { color: colors.successText }]}>{batch.unusedCount}</Text>
                                </View>

                                <View style={local.batchStatChip}>
                                  <View style={[local.batchStatDot, { backgroundColor: colors.primary }]} />
                                  <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Active</Text>
                                  <Text style={[local.batchStatVal, { color: colors.primaryText }]}>{batch.activeCount}</Text>
                                </View>

                                <View style={local.batchStatChip}>
                                  <View style={[local.batchStatDot, { backgroundColor: colors.danger }]} />
                                  <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Exp</Text>
                                  <Text style={[local.batchStatVal, { color: colors.textMuted }]}>{batch.expiredCount}</Text>
                                </View>
                              </View>
                            </View>

                            {!batchLabel && batch.createdAt ? (
                              <Text style={[local.batchAgeText, { color: colors.textMuted }]}>
                                {formatRelativeAge(batch.createdAt)}
                              </Text>
                            ) : null}
                            <Ionicons name="chevron-forward" size={15} color={colors.textDim} />
                          </View>
                        </TouchableOpacity>
                        {idx < group.items.length - 1 ? (
                          <View style={[local.batchDivider, { backgroundColor: colors.glassBorderStrong }]} />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Create Batch Drawer (matches mikman-app) */}
      <CreateBatchDrawer
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        profiles={profiles}
        onCreateBatch={handleCreateBatch}
      />

      {/* Batch Detail Drawer */}
      <BottomDrawer
        visible={Boolean(activeBatch)}
        onClose={() => setActiveBatch(null)}
        dismissDisabled={actionBusy}
        title={activeBatch?.profile || 'Voucher Batch'}
        subtitle={(activeBatch?.cleanComment || activeBatch?.comment || '').trim() || undefined}
        heightRatio={0.74}
        headerRight={
          !detailLoading && batchDetail ? (
            <>
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={actionBusy}
                onPress={handleCleanupExpired}
                style={[
                  local.headerActionBtn,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.glassBorder,
                  },
                  actionBusy && styles.buttonDisabled,
                ]}
              >
                {busyAction === 'cleanup' ? (
                  <ActivityIndicator size="small" color={colors.foreground} />
                ) : (
                  <Ionicons name="sparkles-outline" size={14} color={colors.foreground} />
                )}
                <Text style={[local.headerActionText, { color: colors.foreground }]}>
                  {busyAction === 'cleanup' ? 'Cleaning...' : 'Clean'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={actionBusy}
                onPress={handleDeleteBatch}
                style={[
                  local.headerActionBtn,
                  {
                    backgroundColor: colors.dangerBgSubtle,
                    borderColor: colors.dangerBorderSubtle,
                  },
                  actionBusy && styles.buttonDisabled,
                ]}
              >
                {busyAction === 'delete' ? (
                  <ActivityIndicator size="small" color={colors.dangerText} />
                ) : (
                  <Ionicons name="trash-outline" size={14} color={colors.dangerText} />
                )}
                <Text style={[local.headerActionText, { color: colors.dangerText }]}>
                  {busyAction === 'delete' ? 'Deleting...' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </>
          ) : null
        }
        headerContent={
          activeBatchStats ? (
            <View style={[local.headerTelemetryCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              <CircularRing
                size={48}
                strokeWidth={4}
                percent={activeBatchStats.unusedPct}
                color={
                  activeBatchStats.unusedPct > 30
                    ? colors.success
                    : activeBatchStats.unusedPct > 10
                    ? colors.warning
                    : colors.danger
                }
                trackColor={colors.secondary}
                centerText={String(activeBatchStats.total)}
                subLabel="Total"
                centerFontSize={fontSizes['2xs']}
                subFontSize={7}
                textColor={colors.foreground}
                subTextColor={colors.textMuted}
              />

              <View style={{ flex: 1, minWidth: 0, gap: 7 }}>
                {/* Metrics row: Revenue, Time Limit, Data Limit */}
                <View style={local.headerStatsRow}>
                  <View style={[local.headerMetricChip, { backgroundColor: colors.successBgSubtle, borderColor: colors.successBorderSubtle }]}>
                    <Ionicons name="cash-outline" size={11} color={colors.successText} />
                    <Text style={[local.headerStatVal, { color: colors.successText }]} numberOfLines={1}>
                      {activeBatchStats.revenueText}
                    </Text>
                  </View>

                  <View style={[local.headerMetricChip, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                    <Ionicons name="time-outline" size={11} color={colors.primaryText} />
                    <Text style={[local.headerStatVal, { color: colors.foreground }]} numberOfLines={1}>
                      {activeBatchStats.timeLimit}
                    </Text>
                  </View>

                  <View style={[local.headerMetricChip, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                    <Ionicons name="cloud-download-outline" size={11} color={colors.primaryText} />
                    <Text style={[local.headerStatVal, { color: colors.foreground }]} numberOfLines={1}>
                      {activeBatchStats.dataLimit}
                    </Text>
                  </View>
                </View>

                {/* Pie Breakdown Counts */}
                <View style={local.batchFooter}>
                  <View style={local.batchStatChip}>
                    <View style={[local.batchStatDot, { backgroundColor: colors.success }]} />
                    <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Unused</Text>
                    <Text style={[local.batchStatVal, { color: colors.successText }]}>{activeBatchStats.unused}</Text>
                  </View>
                  <View style={local.batchStatChip}>
                    <View style={[local.batchStatDot, { backgroundColor: colors.primary }]} />
                    <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Active</Text>
                    <Text style={[local.batchStatVal, { color: colors.primaryText }]}>{activeBatchStats.active}</Text>
                  </View>
                  <View style={local.batchStatChip}>
                    <View style={[local.batchStatDot, { backgroundColor: colors.danger }]} />
                    <Text style={[local.batchStatLabel, { color: colors.textMuted }]}>Expired</Text>
                    <Text style={[local.batchStatVal, { color: colors.dangerText }]}>{activeBatchStats.expired}</Text>
                  </View>
                </View>
              </View>
            </View>
          ) : null
        }
        topContent={
          <View style={[local.detailSearchBox, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
            <Ionicons name="search-outline" size={14} color={colors.textMuted} />
            <TextInput
              value={detailSearch}
              onChangeText={setDetailSearch}
              placeholder="Search PIN code..."
              placeholderTextColor={colors.textMuted}
              editable={!detailLoading && Boolean(batchDetail)}
              style={[local.searchInput, { color: colors.foreground }]}
            />
          </View>
        }
        footer={
          <View style={{ gap: 10 }}>
            {/* Modern Segmented Control Status Tabs */}
            <View style={[local.segmentedTrack, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
              {(['unused', 'active', 'expired'] as const).map((tab) => {
                const active = detailTab === tab;
                const tabCount =
                  tab === 'unused'
                    ? batchDetail?.unusedCount ?? activeBatch?.unusedCount ?? 0
                    : tab === 'active'
                      ? batchDetail?.activeCount ?? activeBatch?.activeCount ?? 0
                      : batchDetail?.expiredCount ?? activeBatch?.expiredCount ?? 0;
                return (
                  <TouchableOpacity
                    key={tab}
                    activeOpacity={0.78}
                    disabled={detailLoading || !batchDetail}
                    onPress={() => setDetailTab(tab)}
                    style={[
                      local.tabBtn,
                      active && {
                        backgroundColor: colors.primaryBgSubtle,
                        borderColor: colors.primaryBorderSubtle,
                        borderWidth: 1,
                      },
                      { opacity: detailLoading || !batchDetail ? 0.45 : 1 },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: fontSizes.xs,
                        fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
                        color: active ? colors.primaryText : colors.textMuted,
                        textTransform: 'capitalize',
                      }}
                    >
                      {tab} ({tabCount})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Download & Share PDF Buttons (only appear after batch loads) */}
            {!detailLoading && batchDetail ? (
              <View style={local.drawerFooterRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={actionBusy}
                  onPress={() => handleExportBatch('download')}
                  style={[
                    styles.buttonSlate,
                    local.drawerPrimaryBtn,
                    actionBusy && styles.buttonDisabled,
                  ]}
                >
                  {busyAction === 'download' ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons name="download-outline" size={17} color={colors.white} />
                  )}
                  <Text style={styles.buttonText}>
                    {busyAction === 'download' ? 'Saving...' : 'Download PDF'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={actionBusy}
                  onPress={() => handleExportBatch('share')}
                  style={[
                    styles.button,
                    local.drawerPrimaryBtn,
                    actionBusy && styles.buttonDisabled,
                  ]}
                >
                  {busyAction === 'share' ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons name="share-social-outline" size={17} color={colors.white} />
                  )}
                  <Text style={styles.buttonText}>
                    {busyAction === 'share' ? 'Preparing...' : 'Share PDF'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        }
      >
        {detailLoading ? (
          <View style={local.drawerLoadingWrap}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted, marginTop: 10 }}>
              Loading batch vouchers...
            </Text>
          </View>
        ) : detailItems.length === 0 ? (
          <View style={local.drawerLoadingWrap}>
            <Text style={{ textAlign: 'center', color: colors.textMuted, fontSize: fontSizes.sm }}>
              No {detailTab} vouchers in this batch.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 4, paddingBottom: 8 }}>
            {detailItems.slice(0, 100).map((v, i) => {
              const isMixedCaps =
                activeBatchStats != null &&
                activeBatchStats.timeLimit !== 'Unlimited' &&
                activeBatchStats.dataLimit !== 'Unlimited';

              const remTime =
                v.timeLeftText ||
                v.timeLeft ||
                (v.remainingSeconds != null
                  ? v.remainingSeconds > 0
                    ? formatDurationSeconds(v.remainingSeconds)
                    : '0m'
                  : null);
              const remData =
                v.dataLeft || (v.remainingBytes != null ? formatBytes(v.remainingBytes) : null);

              const timeDepleted =
                v.remainingSeconds === 0 ||
                remTime === '0m' ||
                remTime === '0s' ||
                remTime?.toLowerCase() === 'expired';
              const dataDepleted = v.remainingBytes === 0 || remData === '0 MB';

              return (
                <TouchableOpacity
                  key={v['.id'] || v.id || `${v.name}_${i}`}
                  onPress={async () => {
                    await Clipboard.setStringAsync(v.name);
                    Alert.alert('Copied', `Voucher code ${v.name} copied to clipboard.`);
                  }}
                  style={[local.voucherRow, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[local.pinText, { color: colors.foreground }]}>{v.name}</Text>
                    {detailTab !== 'unused' && v.deviceName ? (
                      <Text style={{ fontSize: fontSizes['3xs'], color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                        {v.deviceName}
                      </Text>
                    ) : null}
                  </View>

                  {detailTab === 'unused' ? null : detailTab === 'expired' ? (
                    <View style={local.voucherBadgesRow}>
                      {isMixedCaps && remTime ? (
                        <View
                          style={[
                            local.voucherRemainPill,
                            {
                              backgroundColor: timeDepleted ? colors.dangerBgSubtle : colors.primaryBgSubtle,
                              borderColor: timeDepleted ? colors.dangerBorderSubtle : colors.primaryBorderSubtle,
                            },
                          ]}
                        >
                          <Ionicons name="time-outline" size={10} color={timeDepleted ? colors.dangerText : colors.primaryText} />
                          <Text
                            style={[
                              local.voucherRemainText,
                              { color: timeDepleted ? colors.dangerText : colors.primaryText },
                            ]}
                            numberOfLines={1}
                          >
                            {remTime}
                          </Text>
                        </View>
                      ) : null}
                      {isMixedCaps && remData ? (
                        <View
                          style={[
                            local.voucherRemainPill,
                            {
                              backgroundColor: dataDepleted ? colors.dangerBgSubtle : colors.successBgSubtle,
                              borderColor: dataDepleted ? colors.dangerBorderSubtle : colors.successBorderSubtle,
                            },
                          ]}
                        >
                          <Ionicons name="cloud-download-outline" size={10} color={dataDepleted ? colors.dangerText : colors.successText} />
                          <Text
                            style={[
                              local.voucherRemainText,
                              { color: dataDepleted ? colors.dangerText : colors.successText },
                            ]}
                            numberOfLines={1}
                          >
                            {remData}
                          </Text>
                        </View>
                      ) : null}
                      {v.loginDate ? (
                        <View
                          style={[
                            local.voucherRemainPill,
                            {
                              backgroundColor: colors.secondary,
                              borderColor: colors.glassBorder,
                            },
                          ]}
                        >
                          <Ionicons name="log-in-outline" size={11} color={colors.textMuted} />
                          <Text style={[local.voucherRemainText, { color: colors.foreground }]} numberOfLines={1}>
                            {v.loginDate}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : remTime || remData ? (
                    <View style={local.voucherBadgesRow}>
                      {remTime ? (
                        <View
                          style={[
                            local.voucherRemainPill,
                            {
                              backgroundColor: timeDepleted ? colors.dangerBgSubtle : colors.primaryBgSubtle,
                              borderColor: timeDepleted ? colors.dangerBorderSubtle : colors.primaryBorderSubtle,
                            },
                          ]}
                        >
                          <Ionicons name="time-outline" size={10} color={timeDepleted ? colors.dangerText : colors.primaryText} />
                          <Text
                            style={[
                              local.voucherRemainText,
                              { color: timeDepleted ? colors.dangerText : colors.primaryText },
                            ]}
                            numberOfLines={1}
                          >
                            {remTime}
                          </Text>
                        </View>
                      ) : null}
                      {remData ? (
                        <View
                          style={[
                            local.voucherRemainPill,
                            {
                              backgroundColor: dataDepleted ? colors.dangerBgSubtle : colors.successBgSubtle,
                              borderColor: dataDepleted ? colors.dangerBorderSubtle : colors.successBorderSubtle,
                            },
                          ]}
                        >
                          <Ionicons name="cloud-download-outline" size={10} color={dataDepleted ? colors.dangerText : colors.successText} />
                          <Text
                            style={[
                              local.voucherRemainText,
                              { color: dataDepleted ? colors.dangerText : colors.successText },
                            ]}
                            numberOfLines={1}
                          >
                            {remData}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <Ionicons name="copy-outline" size={14} color={colors.textMuted} style={{ marginLeft: 6 }} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </BottomDrawer>

      <ConfirmModal
        visible={confirmAction === 'cleanup'}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeCleanupExpired}
        busy={actionBusy}
        variant="warning"
        icon="sparkles-outline"
        title="Clean Up Expired"
        message={`Remove all expired vouchers in "${activeBatch?.profile || ''}" batch from the router?`}
        confirmLabel="Clean Up"
      />

      <ConfirmModal
        visible={confirmAction === 'delete'}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeDeleteBatch}
        busy={actionBusy}
        variant="danger"
        icon="trash-outline"
        title="Delete Batch"
        message={`Delete all vouchers in "${activeBatch?.profile || ''}" batch? This action cannot be undone.`}
        confirmLabel="Delete Batch"
      />
    </ScrollView>
  );
}

const local = StyleSheet.create({
  container: { padding: 12, paddingBottom: 28 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primarySmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 8,
  },
  primarySmallBtnText: {
    color: darkColors.white,
    fontSize: fontSizes.xs,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  statsGrid: {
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
  searchInput: { flex: 1, fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Regular', includeFontPadding: false },
  center: { paddingVertical: 40, alignItems: 'center' },
  emptyCard: {
    padding: 28,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false },
  profileGroupCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  profileGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metaPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  metaPillText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  batchCard: {
    paddingVertical: 10,
    paddingHorizontal: 2,
  },
  batchDivider: {
    height: 1,
    marginHorizontal: 2,
    opacity: 0.7,
  },
  batchComment: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    flex: 1,
  },
  batchTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  batchProfile: { fontSize: fontSizes.md, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false },
  batchSub: { fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginTop: 2 },
  batchCount: { fontSize: fontSizes.lg, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  batchFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  batchFooterCentered: {
    justifyContent: 'space-evenly',
  },
  batchBarTrack: {
    height: 4,
    borderRadius: 99,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  batchAgeText: {
    fontSize: 9.5,
    fontFamily: 'PlusJakartaSans-Regular',
    includeFontPadding: false,
  },
  batchTotalPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  batchTotalText: {
    fontSize: 9.5,
    fontFamily: 'PlusJakartaSans-SemiBold',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  batchStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  batchStatDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  batchStatLabel: {
    fontSize: 9.5,
    fontFamily: 'PlusJakartaSans-Regular',
    includeFontPadding: false,
  },
  batchStatVal: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-SemiBold',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  drawerFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modernActionBtn: {
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  modernActionText: {
    fontSize: fontSizes.sm,
    letterSpacing: 0.15,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  drawerPrimaryBtn: {
    flex: 1,
    minHeight: 46,
  },
  drawerCompactBtn: {
    minHeight: 46,
    paddingHorizontal: 13,
  },
  drawerFullBtn: {
    minHeight: 46,
  },
  headerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  headerActionText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-Bold',
    includeFontPadding: false,
  },
  drawerIconBtn: {
    minHeight: 46,
    width: 50,
  },
  headerTelemetryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  headerStatsRow: {
    flexDirection: 'row',
    gap: 5,
  },
  headerMetricChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  headerStatVal: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  usageBarTrack: {
    height: 6,
    borderRadius: 99,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
  },
  detailSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
  },
  drawerLoadingWrap: {
    paddingVertical: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  profileOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  voucherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  voucherBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 6,
  },
  voucherRemainPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  voucherRemainText: {
    fontSize: fontSizes['3xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  pinText: {
    fontSize: fontSizes.sm,
    lineHeight: 18,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 0.8,
  },
});
