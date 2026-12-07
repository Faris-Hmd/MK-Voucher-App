import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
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
  const s = useThemedStyles(makeStyles);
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
  const [confirmTargetBatch, setConfirmTargetBatch] = useState<VoucherBatch | null>(null);
  const [wifiLabel, setWifiLabel] = useState('');
  const detailRequestIdRef = useRef(0);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async (isRef = false): Promise<VoucherBatch[] | null> => {
    if (!isRef) setLoading(true);
    try {
      const cfg = await loadConfig();
      if (cfg) {
        setWifiLabel(cfg.cardPrintLabel?.trim() || cfg.wifiName?.trim() || cfg.name?.trim() || '');
      }
      const [bRes, pRes] = await Promise.allSettled([
        fetchVoucherBatchesAPI(),
        fetchProfilesAPI(),
      ]);
      let nextBatches: VoucherBatch[] | null = null;
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value)) {
        nextBatches = bRes.value;
        setBatches(bRes.value);
      }
      if (pRes.status === 'fulfilled' && Array.isArray(pRes.value)) {
        setProfiles(pRes.value);
      }
      return nextBatches;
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
    const reqId = ++detailRequestIdRef.current;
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
      if (reqId !== detailRequestIdRef.current) return;
      setBatchDetail(detail);
    } catch (e: any) {
      if (reqId !== detailRequestIdRef.current) return;
      Alert.alert('Error', e?.message || 'Failed to load batch details');
      setActiveBatch(null);
    } finally {
      if (reqId === detailRequestIdRef.current) {
        setDetailLoading(false);
      }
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
      let consecutiveErrors = 0;
      while (!done && attempts < 90) {
        await new Promise((r) => setTimeout(r, 450));
        attempts++;
        let job: any;
        try {
          job = await fetchVoucherJobStatusAPI(res.jobId);
          consecutiveErrors = 0;
        } catch (err: any) {
          consecutiveErrors++;
          if (consecutiveErrors > 5) {
            throw new Error(err?.message || 'Lost connection while checking voucher generation progress.');
          }
          continue;
        }
        if (typeof job.progress === 'number') onProgress(job.progress);
        if (job.status === 'completed') {
          done = true;
        } else if (job.status === 'failed') {
          throw new Error(job.error || 'Generation failed');
        }
      }
      if (!done) {
        throw new Error('Voucher generation timed out. Pull to refresh to check if the batch completed.');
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

      const escapeHtml = (str: string) =>
        String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const latestCfg = await loadConfig();
      const latestPrintLabel =
        latestCfg?.cardPrintLabel?.trim() ||
        latestCfg?.wifiName?.trim() ||
        latestCfg?.name?.trim() ||
        wifiLabel;
      const rawNetworkName = (latestPrintLabel || activeBatch.printLabel || 'Wi-Fi Hotspot').trim();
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
            <style>
              @page { size: A4 portrait; margin: 0; }
              * { box-sizing: border-box; margin: 0; padding: 0; }
              html, body {
                width: 210mm;
                background: #ffffff;
                font-family: "Nunito", "Cairo", "Noto Sans Arabic", "Roboto", -apple-system, BlinkMacSystemFont, sans-serif;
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
      const sanitize = (str: string, fallback: string) =>
        String(str || '')
          .replace(/[|/\\:*?"<>#%]+/g, ' ')
          .replace(/[\x00-\x1F\x7F]+/g, '')
          .replace(/^\.+|\.+$/g, '')
          .replace(/\s+/g, ' ')
          .trim() || fallback;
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
        finalUri = vouchersDir + encodeURIComponent(fileName);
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

  const openConfirmAfterDrawerClose = (action: 'cleanup' | 'delete') => {
    if (!activeBatch) return;
    const target = activeBatch;
    setConfirmTargetBatch(target);
    detailRequestIdRef.current += 1;
    setActiveBatch(null);
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = setTimeout(() => {
      setConfirmAction(action);
    }, 240);
  };

  const handleCleanupExpired = () => {
    openConfirmAfterDrawerClose('cleanup');
  };

  const executeCleanupExpired = async () => {
    const target = confirmTargetBatch || activeBatch;
    if (!target) return;
    try {
      setBusyAction('cleanup');
      await cleanupExpiredBatchVouchersAPI({
        profile: target.profile,
        comment: target.comment,
        printLabel: target.printLabel,
        batchId: target.batchId,
      });
      setConfirmAction(null);
      setConfirmTargetBatch(null);
      const updatedBatches = await loadData(true);
      const stillExists = updatedBatches?.find(
        (b) =>
          (target.batchId && b.batchId === target.batchId) ||
          (b.profile === target.profile && b.comment === target.comment)
      );
      if (stillExists) {
        await openBatchDetail(stillExists);
      }
    } catch (e: any) {
      setConfirmAction(null);
      setConfirmTargetBatch(null);
      Alert.alert('Error', e?.message || 'Cleanup failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteBatch = () => {
    openConfirmAfterDrawerClose('delete');
  };

  const executeDeleteBatch = async () => {
    const target = confirmTargetBatch || activeBatch;
    if (!target) return;
    try {
      setBusyAction('delete');
      let ids: string[] = [];
      let codesFetchFailed = false;
      try {
        const res = await getVoucherCodesAPI(
          target.profile,
          target.comment,
          target.printLabel,
          'all',
          target.batchId
        );
        ids = res?.codes || [];
      } catch {
        codesFetchFailed = true;
      }

      if (ids.length === 0 && batchDetail) {
        ids = [
          ...(batchDetail.unusedVouchers || []),
          ...(batchDetail.activeVouchers || []),
          ...(batchDetail.expiredVouchers || []),
        ]
          .map((v) => v['.id'] || v.id || v.name)
          .filter(Boolean) as string[];
      }

      if (ids.length === 0 && codesFetchFailed) {
        throw new Error('Could not load voucher codes to delete this batch. Please try again.');
      }

      if (ids.length > 0) {
        await deleteVouchersAPI(ids, true);
      }
      setConfirmAction(null);
      setConfirmTargetBatch(null);
      setActiveBatch(null);
      await loadData(true);
    } catch (e: any) {
      setConfirmAction(null);
      setConfirmTargetBatch(null);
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
        icon="ticket-outline"
        title="Vouchers"
        subtitle="Generate, track & print batches"
        rightElement={
          <TouchableOpacity onPress={() => setCreateOpen(true)} style={s.primarySmallBtn}>
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={s.primarySmallBtnText}>Create</Text>
          </TouchableOpacity>
        }
      />

      {/* Telemetry Summary Grid */}
      <View style={s.statsGrid}>
        <StatCard icon="layers-outline" label="Batches" value={totals.batches} />
        <StatCard icon="ticket-outline" label="Total Cards" value={totals.total} iconColor={colors.primaryText} />
        <StatCard icon="checkmark-circle-outline" label="Unused" value={totals.unused} iconColor={colors.successText} />
        <StatCard icon="pulse-outline" label="Active" value={totals.active} iconColor={colors.warningText} />
      </View>

      {/* Search Bar */}
      <View style={s.searchBox}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search batches by profile or comment..."
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : filteredBatches.length === 0 ? (
        <View style={s.emptyCard}>
          <Ionicons name="folder-open-outline" size={28} color={colors.textMuted} />
          <Text style={s.emptyTitle}>No voucher batches found</Text>
          <TouchableOpacity onPress={() => setCreateOpen(true)} style={[styles.button, s.emptyCreateBtn]}>
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={styles.buttonText}>Create Batch</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.groupsList}>
          {groupedBatches.map((group) => {
            const first = group.items[0];
            const validityBadge = first?.validityBadge;
            const dataBadge = first?.dataBadge;
            const formattedPrice = first?.formattedPrice;

            return (
              <View key={group.profile} style={s.profileGroupCard}>
                {/* Profile Group Header */}
                <View style={s.profileGroupHeader}>
                  <View style={s.profileGroupTitleRow}>
                    <Ionicons name="folder-open-outline" size={14} color={colors.primaryText} />
                    <Text style={s.batchProfile} numberOfLines={1}>
                      {group.profile}
                    </Text>
                  </View>

                  <View style={s.metaPillsRow}>
                    {validityBadge && validityBadge !== '∞' ? (
                      <View style={[s.metaPill, s.metaPillTime]}>
                        <Ionicons name="time-outline" size={10} color={colors.primary} />
                        <Text style={[s.metaPillText, s.metaPillTimeText]}>{validityBadge}</Text>
                      </View>
                    ) : null}
                    {dataBadge && dataBadge !== '∞' ? (
                      <View style={[s.metaPill, s.metaPillData]}>
                        <Text style={[s.metaPillText, s.metaPillDataText]}>{dataBadge}</Text>
                      </View>
                    ) : null}
                    {formattedPrice ? (
                      <View style={[s.metaPill, s.metaPillPrice]}>
                        <Text style={[s.metaPillText, s.metaPillPriceText]}>{formattedPrice}</Text>
                      </View>
                    ) : null}
                    <View style={[s.metaPill, s.metaPillCount]}>
                      <Text style={[s.metaPillText, s.textMuted]}>
                        {group.items.length} {group.items.length === 1 ? 'batch' : 'batches'}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Batches inside this profile (matches mikman-direct-app 4-badge full-row cards) */}
                <View style={s.batchCardsList}>
                  {group.items.map((batch, idx) => {
                    const batchLabel = (batch.cleanComment || batch.comment || '').trim();
                    const ageStr = batch.createdAt ? formatRelativeAge(batch.createdAt) : '';
                    const totalCount = batch.originalCount || 0;
                    const unusedCount = batch.unusedCount || 0;
                    const activeCount = batch.activeCount || 0;
                    const expiredCount = batch.expiredCount || 0;
                    const unusedPct = Math.round((unusedCount / Math.max(1, totalCount)) * 100);
                    const ringColor =
                      unusedPct > 30 ? colors.success : unusedPct > 10 ? colors.warning : colors.danger;

                    return (
                      <View key={batch.batchId || `${batch.profile}_${batch.comment}_${idx}`}>
                        <TouchableOpacity
                          activeOpacity={0.72}
                          onPress={() => openBatchDetail(batch)}
                          style={s.batchCardItem}
                        >
                          <CircularRing
                            size={38}
                            strokeWidth={3.5}
                            percent={unusedPct}
                            color={ringColor}
                            trackColor={colors.secondary}
                            centerText={`${unusedPct}%`}
                            centerFontSize={9.5}
                            textColor={colors.foreground}
                          />

                          <View style={s.batchCardContent}>
                            {/* Full-row 4 uniform status badges (matches mikman-cardinfo exact palette) */}
                            <View style={s.batchBadgesRow}>
                              <View style={[s.batchBadge, s.batchBadgeNeutral]}>
                                <Text
                                  style={[s.batchBadgeText, s.batchBadgeNeutralText]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.65}
                                >
                                  {totalCount} Total
                                </Text>
                              </View>

                              <View style={[s.batchBadge, s.batchBadgeSuccess]}>
                                <Text
                                  style={[s.batchBadgeText, s.batchBadgeSuccessText]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.65}
                                >
                                  {unusedCount} Unused
                                </Text>
                              </View>

                              <View style={[s.batchBadge, s.batchBadgeDanger]}>
                                <Text
                                  style={[s.batchBadgeText, s.batchBadgeDangerText]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.65}
                                >
                                  {expiredCount} Expired
                                </Text>
                              </View>

                              <View style={[s.batchBadge, s.batchBadgePrimary]}>
                                <Text
                                  style={[s.batchBadgeText, s.batchBadgePrimaryText]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.65}
                                >
                                  {activeCount} Active
                                </Text>
                              </View>
                            </View>

                            <View style={s.batchContentDivider} />

                            {/* Bottom Metadata Row: Relative age + optional comment */}
                            <View style={s.batchCardBottom}>
                              <Text style={s.batchCardAge} numberOfLines={1}>
                                {ageStr || 'No date'}
                              </Text>
                              {batchLabel ? (
                                <>
                                  <Text style={s.batchCardDot}>•</Text>
                                  <Text style={s.batchCardComment} numberOfLines={1}>
                                    {batchLabel}
                                  </Text>
                                </>
                              ) : null}
                            </View>
                          </View>

                          <Ionicons name="chevron-forward" size={15} color={colors.textDim} />
                        </TouchableOpacity>
                        {idx < group.items.length - 1 ? <View style={s.batchDivider} /> : null}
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
        onClose={() => {
          detailRequestIdRef.current += 1;
          setActiveBatch(null);
        }}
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
                style={[s.headerActionBtn, s.headerActionNeutral, actionBusy && styles.buttonDisabled]}
              >
                {busyAction === 'cleanup' ? (
                  <ActivityIndicator size="small" color={colors.foreground} />
                ) : (
                  <Ionicons name="sparkles-outline" size={14} color={colors.foreground} />
                )}
                <Text style={[s.headerActionText, s.textForeground]}>
                  {busyAction === 'cleanup' ? 'Cleaning...' : 'Clean'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={actionBusy}
                onPress={handleDeleteBatch}
                style={[s.headerActionBtn, s.headerActionDanger, actionBusy && styles.buttonDisabled]}
              >
                {busyAction === 'delete' ? (
                  <ActivityIndicator size="small" color={colors.dangerText} />
                ) : (
                  <Ionicons name="trash-outline" size={14} color={colors.dangerText} />
                )}
                <Text style={[s.headerActionText, s.textDanger]}>
                  {busyAction === 'delete' ? 'Deleting...' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </>
          ) : null
        }
        headerContent={
          activeBatchStats ? (
            <View style={s.headerTelemetryCard}>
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

              <View style={s.headerTelemetryBody}>
                {/* Metrics row: Revenue, Time Limit, Data Limit */}
                <View style={s.headerStatsRow}>
                  <View style={[s.headerMetricChip, s.headerMetricSuccess]}>
                    <Ionicons name="cash-outline" size={11} color={colors.successText} />
                    <Text style={[s.headerStatVal, s.textSuccess]} numberOfLines={1}>
                      {activeBatchStats.revenueText}
                    </Text>
                  </View>

                  <View style={[s.headerMetricChip, s.headerMetricNeutral]}>
                    <Ionicons name="time-outline" size={11} color={colors.primaryText} />
                    <Text style={[s.headerStatVal, s.textForeground]} numberOfLines={1}>
                      {activeBatchStats.timeLimit}
                    </Text>
                  </View>

                  <View style={[s.headerMetricChip, s.headerMetricNeutral]}>
                    <Ionicons name="cloud-download-outline" size={11} color={colors.primaryText} />
                    <Text style={[s.headerStatVal, s.textForeground]} numberOfLines={1}>
                      {activeBatchStats.dataLimit}
                    </Text>
                  </View>
                </View>

                {/* Pie Breakdown Counts */}
                <View style={s.batchFooter}>
                  <View style={s.batchStatChip}>
                    <View style={[s.batchStatDot, s.dotSuccess]} />
                    <Text style={s.batchStatLabel}>Unused</Text>
                    <Text style={[s.batchStatVal, s.textSuccess]}>{activeBatchStats.unused}</Text>
                  </View>
                  <View style={s.batchStatChip}>
                    <View style={[s.batchStatDot, s.dotPrimary]} />
                    <Text style={s.batchStatLabel}>Active</Text>
                    <Text style={[s.batchStatVal, s.textPrimary]}>{activeBatchStats.active}</Text>
                  </View>
                  <View style={s.batchStatChip}>
                    <View style={[s.batchStatDot, s.dotDanger]} />
                    <Text style={s.batchStatLabel}>Expired</Text>
                    <Text style={[s.batchStatVal, s.textDanger]}>{activeBatchStats.expired}</Text>
                  </View>
                </View>
              </View>
            </View>
          ) : null
        }
        topContent={
          <View style={s.detailSearchBox}>
            <Ionicons name="search-outline" size={14} color={colors.textMuted} />
            <TextInput
              value={detailSearch}
              onChangeText={setDetailSearch}
              placeholder="Search PIN code..."
              placeholderTextColor={colors.textMuted}
              editable={!detailLoading && Boolean(batchDetail)}
              style={s.searchInput}
            />
          </View>
        }
        footer={
          <View style={s.drawerFooterCol}>
            {/* Modern Segmented Control Status Tabs */}
            <View style={s.segmentedTrack}>
              {(['unused', 'active', 'expired'] as const).map((tab) => {
                const active = detailTab === tab;
                const tabCount =
                  tab === 'unused'
                    ? batchDetail?.unusedCount ?? activeBatch?.unusedCount ?? 0
                    : tab === 'active'
                      ? batchDetail?.activeCount ?? activeBatch?.activeCount ?? 0
                      : batchDetail?.expiredCount ?? activeBatch?.expiredCount ?? 0;
                const tabDisabled = detailLoading || !batchDetail;
                return (
                  <TouchableOpacity
                    key={tab}
                    activeOpacity={0.78}
                    disabled={tabDisabled}
                    onPress={() => setDetailTab(tab)}
                    style={[
                      s.tabBtn,
                      active && s.tabBtnActive,
                      tabDisabled && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={[s.tabBtnText, active && s.tabBtnTextActive]}>
                      {tab} ({tabCount})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Download & Share PDF Buttons (only appear after batch loads) */}
            {!detailLoading && batchDetail ? (
              <View style={s.drawerFooterRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={actionBusy}
                  onPress={() => handleExportBatch('download')}
                  style={[
                    styles.buttonSlate,
                    s.drawerPrimaryBtn,
                    actionBusy && styles.buttonDisabled,
                  ]}
                >
                  {busyAction === 'download' ? (
                    <ActivityIndicator size="small" color={colors.foreground} />
                  ) : (
                    <Ionicons name="download-outline" size={17} color={colors.foreground} />
                  )}
                  <Text style={styles.buttonSlateText}>
                    {busyAction === 'download' ? 'Saving...' : 'Download PDF'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={actionBusy}
                  onPress={() => handleExportBatch('share')}
                  style={[
                    styles.button,
                    s.drawerPrimaryBtn,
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
          <View style={s.drawerLoadingWrap}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={s.drawerLoadingText}>Loading batch vouchers...</Text>
          </View>
        ) : detailItems.length === 0 ? (
          <View style={s.drawerLoadingWrap}>
            <Text style={s.drawerEmptyText}>No {detailTab} vouchers in this batch.</Text>
          </View>
        ) : (
          <View style={s.vouchersList}>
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
                  style={s.voucherRow}
                >
                  <View style={s.voucherCodeCol}>
                    <Text style={s.pinText}>{v.name}</Text>
                    {detailTab !== 'unused' && v.deviceName ? (
                      <Text style={s.voucherDeviceText} numberOfLines={1}>
                        {v.deviceName}
                      </Text>
                    ) : null}
                  </View>

                  {detailTab === 'unused' ? null : detailTab === 'expired' ? (
                    <View style={s.voucherBadgesRow}>
                      {isMixedCaps && remTime ? (
                        <View
                          style={[
                            s.voucherRemainPill,
                            timeDepleted ? s.pillDanger : s.pillPrimary,
                          ]}
                        >
                          <Ionicons
                            name="time-outline"
                            size={10}
                            color={timeDepleted ? colors.dangerText : colors.primaryText}
                          />
                          <Text
                            style={[
                              s.voucherRemainText,
                              timeDepleted ? s.textDanger : s.textPrimary,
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
                            s.voucherRemainPill,
                            dataDepleted ? s.pillDanger : s.pillSuccess,
                          ]}
                        >
                          <Ionicons
                            name="cloud-download-outline"
                            size={10}
                            color={dataDepleted ? colors.dangerText : colors.successText}
                          />
                          <Text
                            style={[
                              s.voucherRemainText,
                              dataDepleted ? s.textDanger : s.textSuccess,
                            ]}
                            numberOfLines={1}
                          >
                            {remData}
                          </Text>
                        </View>
                      ) : null}
                      {v.loginDate ? (
                        <View style={[s.voucherRemainPill, s.pillNeutral]}>
                          <Ionicons name="log-in-outline" size={11} color={colors.textMuted} />
                          <Text style={[s.voucherRemainText, s.textForeground]} numberOfLines={1}>
                            {v.loginDate}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : remTime || remData ? (
                    <View style={s.voucherBadgesRow}>
                      {remTime ? (
                        <View
                          style={[
                            s.voucherRemainPill,
                            timeDepleted ? s.pillDanger : s.pillPrimary,
                          ]}
                        >
                          <Ionicons
                            name="time-outline"
                            size={10}
                            color={timeDepleted ? colors.dangerText : colors.primaryText}
                          />
                          <Text
                            style={[
                              s.voucherRemainText,
                              timeDepleted ? s.textDanger : s.textPrimary,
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
                            s.voucherRemainPill,
                            dataDepleted ? s.pillDanger : s.pillSuccess,
                          ]}
                        >
                          <Ionicons
                            name="cloud-download-outline"
                            size={10}
                            color={dataDepleted ? colors.dangerText : colors.successText}
                          />
                          <Text
                            style={[
                              s.voucherRemainText,
                              dataDepleted ? s.textDanger : s.textSuccess,
                            ]}
                            numberOfLines={1}
                          >
                            {remData}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <Ionicons name="copy-outline" size={14} color={colors.textMuted} style={s.copyIcon} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </BottomDrawer>

      <ConfirmModal
        visible={confirmAction === 'cleanup'}
        onClose={() => {
          setConfirmAction(null);
          setConfirmTargetBatch(null);
        }}
        onConfirm={executeCleanupExpired}
        busy={actionBusy}
        variant="warning"
        icon="sparkles-outline"
        title="Clean Up Expired"
        message={`Remove all expired vouchers in "${(confirmTargetBatch || activeBatch)?.profile || ''}" batch from the router?`}
        confirmLabel="Clean Up"
      />

      <ConfirmModal
        visible={confirmAction === 'delete'}
        onClose={() => {
          setConfirmAction(null);
          setConfirmTargetBatch(null);
        }}
        onConfirm={executeDeleteBatch}
        busy={actionBusy}
        variant="danger"
        icon="trash-outline"
        title="Delete Batch"
        message={`Delete all vouchers in "${(confirmTargetBatch || activeBatch)?.profile || ''}" batch? This action cannot be undone.`}
        confirmLabel="Delete Batch"
      />
    </ScrollView>
  );
}

const makeStyles = (c: ColorPalette) => {
  const isDark = c.background === '#121214';
  return StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: 28 },
    textForeground: { color: c.foreground },
    textMuted: { color: c.textMuted },
    textPrimary: { color: c.primaryText },
    textSuccess: { color: c.successText },
    textDanger: { color: c.dangerText },
    dotSuccess: { backgroundColor: c.success },
    dotPrimary: { backgroundColor: c.primary },
    dotDanger: { backgroundColor: c.danger },
    primarySmallBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: 10,
      height: 32,
      borderRadius: radii.md,
      backgroundColor: c.primary,
    },
    primarySmallBtnText: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    statsGrid: {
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
    emptyCreateBtn: { marginTop: 6 },
    groupsList: { gap: spacing.md },
    profileGroupCard: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.md,
      gap: 10,
    },
    profileGroupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingBottom: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
    },
    profileGroupTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      flex: 1,
      minWidth: 0,
    },
    metaPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 4,
      flexShrink: 0,
      flexWrap: 'wrap',
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
    },
    metaPillTime: {
      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.12)' : c.primaryBgSubtle,
      borderColor: isDark ? 'rgba(59, 130, 246, 0.25)' : c.primaryBorderSubtle,
    },
    metaPillTimeText: {
      color: isDark ? '#3b82f6' : c.primaryText,
    },
    metaPillData: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : c.successBgSubtle,
      borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : c.successBorderSubtle,
    },
    metaPillDataText: {
      color: isDark ? '#22c55e' : c.successText,
    },
    metaPillPrice: {
      backgroundColor: isDark ? 'rgba(34, 197, 94, 0.12)' : c.successBgSubtle,
      borderColor: isDark ? 'rgba(34, 197, 94, 0.25)' : c.successBorderSubtle,
    },
    metaPillPriceText: {
      color: isDark ? '#22c55e' : c.successText,
    },
    metaPillCount: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : c.secondary,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : c.glassBorder,
      paddingHorizontal: 7,
    },
    metaPillText: {
      fontSize: 8.5,
      ...fonts.bold,
    },
    batchCardsList: {},
    batchCardItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 2,
    },
    batchDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.glassBorder,
    },
    batchCardContent: {
      flex: 1,
      minWidth: 0,
      gap: 5,
    },
    batchContentDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : c.glassBorder,
    },
    batchBadgesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      gap: 4,
    },
    batchBadge: {
      minWidth: 0,
      paddingVertical: 3,
      paddingHorizontal: 2,
      borderRadius: 4,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    batchBadgeNeutral: {
      flex: 0.95,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : c.cardBg,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : c.glassBorder,
    },
    batchBadgeNeutralText: {
      color: c.foreground,
    },
    batchBadgeSuccess: {
      flex: 1.15,
      backgroundColor: isDark ? 'rgba(34, 197, 94, 0.12)' : c.successBgSubtle,
      borderColor: isDark ? 'rgba(34, 197, 94, 0.22)' : c.successBorderSubtle,
    },
    batchBadgeSuccessText: {
      color: isDark ? '#22c55e' : c.successText,
    },
    batchBadgeDanger: {
      flex: 1.05,
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.08)' : c.dangerBgSubtle,
      borderColor: isDark ? 'rgba(239, 68, 68, 0.18)' : c.dangerBorderSubtle,
    },
    batchBadgeDangerText: {
      color: isDark ? '#f87171' : c.dangerText,
    },
    batchBadgePrimary: {
      flex: 0.9,
      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.12)' : c.primaryBgSubtle,
      borderColor: isDark ? 'rgba(59, 130, 246, 0.22)' : c.primaryBorderSubtle,
    },
    batchBadgePrimaryText: {
      color: isDark ? '#3b82f6' : c.primaryText,
    },
    batchBadgeText: {
      fontSize: fontSizes.micro,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      ...fonts.bold,
    },
    batchCardBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    batchCardAge: {
      fontSize: 9,
      color: c.textDim,
      ...fonts.regular,
    },
    batchCardDot: {
      fontSize: 9,
      color: c.textDim,
      ...fonts.regular,
    },
    batchCardComment: {
      flex: 1,
      fontSize: 9,
      color: c.textDim,
      ...fonts.medium,
    },
    batchProfile: {
      flexShrink: 1,
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.extrabold,
    },
    batchFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    batchStatChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    batchStatDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
    },
    batchStatLabel: {
      fontSize: 9.5,
      color: c.textMuted,
      ...fonts.regular,
    },
    batchStatVal: {
      fontSize: fontSizes['3xs'],
      fontVariant: ['tabular-nums'],
      ...fonts.semibold,
    },
    drawerFooterCol: { gap: 10 },
    drawerFooterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    drawerPrimaryBtn: {
      flex: 1,
      minHeight: 46,
    },
    headerActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      height: 32,
      paddingHorizontal: 9,
      borderRadius: radii.lg,
      borderWidth: 1,
    },
    headerActionNeutral: {
      backgroundColor: c.secondary,
      borderColor: c.glassBorder,
    },
    headerActionDanger: {
      backgroundColor: c.dangerBgSubtle,
      borderColor: c.dangerBorderSubtle,
    },
    headerActionText: {
      fontSize: fontSizes['3xs'],
      ...fonts.bold,
    },
    headerTelemetryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: 10,
    },
    headerTelemetryBody: {
      flex: 1,
      minWidth: 0,
      gap: 7,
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
      gap: spacing.xs,
      borderRadius: radii.md,
      borderWidth: 1,
      paddingHorizontal: 6,
      paddingVertical: spacing.xs,
    },
    headerMetricSuccess: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    headerMetricNeutral: {
      backgroundColor: c.secondary,
      borderColor: c.glassBorder,
    },
    headerStatVal: {
      fontSize: fontSizes['3xs'],
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    segmentedTrack: {
      flexDirection: 'row',
      padding: 3,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      gap: 3,
    },
    detailSearchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: 10,
      height: 36,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    drawerLoadingWrap: {
      paddingVertical: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drawerLoadingText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      marginTop: 10,
      ...fonts.regular,
    },
    drawerEmptyText: {
      textAlign: 'center',
      color: c.textMuted,
      fontSize: fontSizes.sm,
      ...fonts.regular,
    },
    tabBtn: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
      alignItems: 'center',
    },
    tabBtnActive: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    tabBtnText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      textTransform: 'capitalize',
      ...fonts.bold,
    },
    tabBtnTextActive: {
      color: c.primaryText,
    },
    vouchersList: { gap: spacing.xs, paddingBottom: spacing.sm },
    voucherRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    voucherCodeCol: { flex: 1, minWidth: 0 },
    voucherDeviceText: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      marginTop: 1,
      ...fonts.regular,
    },
    voucherBadgesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginLeft: 6,
    },
    voucherRemainPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: spacing.xxs,
      borderRadius: radii.sm,
      borderWidth: 1,
    },
    pillPrimary: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    pillSuccess: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    pillDanger: {
      backgroundColor: c.dangerBgSubtle,
      borderColor: c.dangerBorderSubtle,
    },
    pillNeutral: {
      backgroundColor: c.secondary,
      borderColor: c.glassBorder,
    },
    voucherRemainText: {
      fontSize: fontSizes['3xs'],
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    pinText: {
      fontSize: fontSizes.sm,
      lineHeight: 18,
      fontWeight: '800',
      color: c.foreground,
      letterSpacing: 0.8,
      ...fonts.mono,
    },
    copyIcon: { marginLeft: 6 },
  });
};
