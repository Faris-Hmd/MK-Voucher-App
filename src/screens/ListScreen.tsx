import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../ThemeContext';
import { deleteVouchersAPI, fetchProfilesAPI, fetchVoucherBatchesAPI, fetchVoucherBatchDetailAPI } from '../api';
import * as Print from 'expo-print';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { loadConfig } from '../store';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';



const formatBatchTime = (comment: string | null | undefined): string => {
  if (!comment) return 'Legacy Vouchers';
  const clean = comment.split(' | ')[0];
  const match = clean.match(/^vc-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})$/);
  if (match) {
    const [_, y, m, d, hr, min] = match;
    return `${y}-${m}-${d} ${hr}:${min}`;
  }
  if (clean === 'Old / Unknown') {
    return 'Legacy Vouchers';
  }
  return clean;
};

const getGBString = (limitBytesStr: any): string => {
  if (!limitBytesStr) return '';
  const bytes = parseInt(limitBytesStr);
  if (isNaN(bytes) || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb < 0.1) {
    return `${parseFloat(gb.toFixed(2))} GB`;
  }
  return `${parseFloat(gb.toFixed(1))} GB`;
};

const formatBytes = (bytes: string | number | null | undefined): string => {
  if (bytes === undefined || bytes === null) return '';
  const b = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
  if (isNaN(b) || b <= 0) return '0 MB';
  if (b >= 1024 * 1024 * 1024) {
    return (b / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
  }
  return Math.floor(b / (1024 * 1024)) + ' MB';
};

const getVoucherName = (u: any): string => {
  if (typeof u === 'string') return u;
  return u?.name || '';
};



const getBatchLimitBytes = (profileName: string, profiles: any[]): number => {
  const profObj = profiles.find((p: any) => p.name === profileName);
  if (profObj && profObj.comment) {
    const parts = profObj.comment.split('|');
    const limitPart = parts.find((pt: string) => pt.startsWith('LIMIT:'));
    if (limitPart) {
      const mb = parseInt(limitPart.split(':')[1]);
      if (!isNaN(mb) && mb > 0) return mb * 1024 * 1024;
    }
  }
  return 0;
};

const getRemainingTimeStr = (remainingSeconds: number | null | undefined) => {
  if (remainingSeconds === undefined || remainingSeconds === null) return '';
  if (remainingSeconds <= 0) return 'Expired';
  
  const totalMinutes = Math.floor(remainingSeconds / 60);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);
  
  const remainingHours = totalHours % 24;
  const remainingMinutes = totalMinutes % 60;
  
  if (totalDays > 0) {
    return `${totalDays}d ${remainingHours}h remain`;
  }
  if (totalHours > 0) {
    return `${totalHours}h ${remainingMinutes}m remain`;
  }
  return `${totalMinutes}m remain`;
};

export default function ListScreen() {
  const { colors, styles } = useTheme();
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [printingGroup, setPrintingGroup] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedBatch, setSelectedBatch] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cloudBatches, setCloudBatches] = useState<any[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | 'online' | 'offline' | 'expired'>('all');
  const [loadingBatchDetails, setLoadingBatchDetails] = useState(false);


  const getRemainingTime = (session: any) => {
    if (session && session['session-time-left'] && session['session-time-left'] !== 'Unlimited') {
      return session['session-time-left'];
    }
    return 'Unlimited';
  };

  const loadVouchers = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const config = await loadConfig();
      if (!config) throw new Error("Router not configured.");

      const [batchesRaw, profilesRaw] = await Promise.all([
        fetchVoucherBatchesAPI().catch(() => []),
        fetchProfilesAPI().catch(() => [])
      ]);
      setCloudBatches(batchesRaw || []);
      setProfiles(profilesRaw || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to connect to server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadVouchers();
    const interval = setInterval(() => loadVouchers(), 30000);
    return () => clearInterval(interval);
  }, []);

  const handleDeleteGroup = async (prof: string, users?: any[], profileName?: string, comment?: string) => {
    setIsDeleting(true);
    try {
      let targetUsers = users;
      if (!targetUsers && profileName && comment) {
        const detail = await fetchVoucherBatchDetailAPI(profileName, comment);
        targetUsers = [
          ...detail.unusedVouchers,
          ...detail.activeVouchers,
          ...(detail.expiredVouchers ?? [])
        ];
      }

      if (!targetUsers || targetUsers.length === 0) {
        Alert.alert("Notice", "No vouchers found in this batch to delete.");
        setIsDeleting(false);
        return;
      }
      setIsDeleting(false);

      Alert.alert(
        "Confirm Delete",
        `Are you sure you want to delete all ${targetUsers.length} vouchers in profile ${prof}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              setIsDeleting(true);
              try {
                const ids = targetUsers.map((u: any) => getVoucherName(u));
                await deleteVouchersAPI(ids);
                Alert.alert("Success", "Group Deleted!");
                loadVouchers();
              } catch (e) {
                Alert.alert("Error", "Failed to delete group");
              } finally {
                setIsDeleting(false);
              }
            }
          }
        ]
      );
    } catch (err: any) {
      setIsDeleting(false);
      Alert.alert("Error", "Failed to load batch vouchers for deletion: " + err.message);
    }
  };

  const handlePrintGroup = async (profName: string, batchTime: string, users?: any[]) => {
    const groupKey = `${profName}-${batchTime}`;
    setPrintingGroup(groupKey);
    try {
      let availableToPrint: any[] = users || [];
      if (!users) {
        const detail = await fetchVoucherBatchDetailAPI(profName, batchTime);
        availableToPrint = detail.unusedVouchers || [];
      }

      if (availableToPrint.length === 0) {
        Alert.alert("Notice", "There are no unused vouchers left in this batch to print.");
        setPrintingGroup(null);
        return;
      }
      const config = await loadConfig();
      const printWifiName = config?.wifiName || 'WI-FI ACCESS';

      const profObj = profiles.find(p => p.name === profName);
      let displayName = profName;
      if (profObj && profObj.comment) {
        const parts = profObj.comment.split('|');
        const labelPart = parts.find((pt: string) => pt.startsWith('PRINT_LABEL:'));
        if (labelPart) {
          displayName = labelPart.split(':')[1];
        }
      }

      // Chunk availableToPrint by 60
      const chunks = [];
      for (let i = 0; i < availableToPrint.length; i += 60) {
        chunks.push(availableToPrint.slice(i, i + 60));
      }

      const pagesHtml = chunks.map((chunk, pageIndex) => {
        const pageNum = pageIndex + 1;
        const startNum = pageIndex * 60 + 1;
        const endNum = Math.min((pageIndex + 1) * 60, availableToPrint.length);
        return `
  <div class="page">
    <div class="page-header" dir="auto">
      <h1 dir="auto">${printWifiName}</h1>
      <p dir="auto">${displayName} &mdash; Page ${pageNum} of ${chunks.length} &mdash; Vouchers ${startNum}-${endNum}</p>
    </div>
    <div class="grid">
      ${chunk.map(u => {
          const uName = getVoucherName(u);
          return `
      <div class="voucher">
        <div class="wifi-name" dir="auto">${printWifiName}</div>
        <div class="profile-name" dir="auto">${displayName}</div>
        <hr class="divider"/>
        <div class="code">${uName || ''}</div>
      </div>`;
        }).join('')}
    </div>
  </div>`;
      }).join('\n');

      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=Space+Grotesk:wght@700&display=swap');
    
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #ffffff; color: #000000; font-family: 'Cairo', 'Plus Jakarta Sans', -apple-system, sans-serif; }
    @page { margin: 8mm; size: A4; }

    .page {
      page-break-after: always;
      max-height: 281mm;
      overflow: hidden;
    }
    .page:last-child {
      page-break-after: avoid;
    }

    .page-header {
      text-align: center;
      padding-bottom: 6px;
      margin-bottom: 10px;
      border-bottom: 1.5px solid #000000;
    }
    .page-header h1 {
      font-size: 13pt;
      font-weight: 800;
      color: #000000;
      letter-spacing: 0.5px;
    }
    .page-header p {
      font-size: 8pt;
      color: #000000;
      margin-top: 2px;
      font-weight: 600;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 5px;
    }

    .voucher {
      background: #ffffff;
      border: 1.2px solid #000000;
      border-radius: 5px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      text-align: center;
      page-break-inside: avoid;
      padding: 6px 4px;
      height: 24.5mm;
    }
    
    .wifi-name {
      font-size: 6.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 1px;
      color: #000000;
    }
    
    .profile-name {
      font-size: 7pt;
      font-weight: 700;
      color: #000000;
      text-transform: uppercase;
      margin-bottom: 2px;
      letter-spacing: 0.2px;
    }
    
    .divider {
      border: none;
      border-top: 1px solid #000000;
      margin: 3px 0 4px 0;
      width: 100%;
    }
    
    .code {
      font-family: 'Space Grotesk', monospace;
      font-size: 11pt;
      font-weight: 800;
      color: #000000;
      letter-spacing: 2px;
      padding: 1px 0;
    }
  </style>
</head>
<body dir="auto">
  ${pagesHtml}
</body>
</html>`;

      // 2. Generate PDF
      const { uri } = await Print.printToFileAsync({
        html,
        width: 595,
        height: 842
      });

      // 3. Move to a persistent "vouchers" folder on device
      if (!FileSystem.documentDirectory) {
        throw new Error("File system not available on this device. Cannot save PDF.");
      }
      const vouchersDir = FileSystem.documentDirectory + 'vouchers/';
      const dirInfo = await FileSystem.getInfoAsync(vouchersDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(vouchersDir, { intermediates: true });
      }

      const safeWifi = printWifiName.replace(/[\/\\?%*:|"<>\s]/g, '_');
      const safeProf = profName.replace(/[\/\\?%*:|"<>\s]/g, '_');
      const count = availableToPrint.length;
      const fileName = `${safeWifi}-${safeProf}-${count}.pdf`;
      const newUri = vouchersDir + fileName;

      await FileSystem.moveAsync({
        from: uri,
        to: newUri
      });

      // 4. Share/Open file
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(newUri, { UTI: '.pdf', mimeType: 'application/pdf' });
      } else {
        Alert.alert("Saved", `PDF saved to ${newUri}`);
      }
    } catch (err: any) {
      Alert.alert('Print Error', err.message);
    } finally {
      setPrintingGroup(null);
    }
  };

  const stats = React.useMemo(() => {
    let totalGenerated = 0;
    let totalAvailable = 0;
    let totalActive = 0;
    let totalExpired = 0;
    cloudBatches.forEach((batch: any) => {
      totalGenerated += batch.originalCount;
      totalAvailable += batch.unusedCount;
      totalActive += batch.activeCount;
      totalExpired += (batch.expiredCount ?? 0);
    });
    return { totalGenerated, totalAvailable, totalActive, totalExpired };
  }, [cloudBatches]);

  if (isLoading && cloudBatches.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.textMuted, marginTop: 12, fontSize: 14 }}>Loading voucher batches...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {selectedBatch ? (() => {
        const freshUsers = selectedBatch.users;
        const originalCount = selectedBatch.originalCount;

        const availableVouchers = selectedBatch.unusedVouchers ?? [];
        const inUseVouchers = selectedBatch.activeVouchers ?? [];
        const expiredVouchers = selectedBatch.expiredVouchers ?? [];

        const remainingCount = availableVouchers.length;

        const searchedUnused = availableVouchers.filter((u: any) =>
          getVoucherName(u).toLowerCase().includes(searchQuery.toLowerCase())
        );
        const searchedInUse = inUseVouchers.filter((u: any) =>
          getVoucherName(u).toLowerCase().includes(searchQuery.toLowerCase())
        );
        const searchedExpired = expiredVouchers.filter((u: any) =>
          getVoucherName(u).toLowerCase().includes(searchQuery.toLowerCase())
        );

        const displayedInUse = searchedInUse.filter((u: any) => {
          if (filterStatus === 'online') return !!u.isOnline;
          if (filterStatus === 'offline') return !u.isOnline;
          if (filterStatus === 'expired') return false;
          return true;
        });

        const displayedUnused = searchedUnused.filter((u: any) => {
          if (filterStatus === 'all' || filterStatus === 'offline') return true;
          return false;
        });

        const displayedExpired = searchedExpired.filter((u: any) => {
          if (filterStatus === 'all' || filterStatus === 'expired') return true;
          return false;
        });

        return (
          <View style={{ flex: 1, padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 10 }}>
              <TouchableOpacity
                onPress={() => {
                  setSelectedBatch(null);
                  setSearchQuery('');
                  setFilterStatus('all');
                }}
                style={{ padding: 6 }}
              >
                <Ionicons name="arrow-back" size={20} color={colors.primary} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontSize: 16, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>Batch Details</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>{selectedBatch.profile}</Text>
              </View>
              <TouchableOpacity onPress={loadVouchers} disabled={isLoading} style={{ padding: 6 }}>
                {isLoading ? <ActivityIndicator color={colors.primary} size="small" /> : <Ionicons name="refresh" size={18} color={colors.primary} />}
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
            >
              {/* Card Info */}
              <View style={[styles.card, { padding: 12, marginBottom: 16 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginBottom: 4 }}>
                      Batch Generated Time
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, marginBottom: 12 }}>
                      {(() => {
                        const fmt = formatBatchTime(selectedBatch.comment);
                        if (fmt.includes(' ')) {
                          const [datePart, timePart] = fmt.split(' ');
                          return (
                            <>
                              <View style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: colors.primary + '10',
                                paddingHorizontal: 8,
                                paddingVertical: 4,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: colors.primary + '25',
                                gap: 4,
                              }}>
                                <Ionicons name="calendar-outline" size={11} color={colors.primary} />
                                <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                                  {datePart}
                                </Text>
                              </View>
                              <View style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: colors.primary + '10',
                                paddingHorizontal: 8,
                                paddingVertical: 4,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: colors.primary + '25',
                                gap: 4,
                              }}>
                                <Ionicons name="time-outline" size={11} color={colors.primary} />
                                <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                                  {timePart}
                                </Text>
                              </View>
                            </>
                          );
                        }
                        return (
                          <View style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: colors.secondary,
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: colors.glassBorder,
                            gap: 4,
                          }}>
                            <Ionicons name="pricetag-outline" size={11} color={colors.foreground} />
                            <Text style={{ color: colors.foreground, fontSize: 11, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                              {fmt}
                            </Text>
                          </View>
                        );
                      })()}
                    </View>
                  </View>
                  {(() => {
                    const limitBytes = getBatchLimitBytes(selectedBatch.profile, profiles);
                    if (limitBytes <= 0) return null;
                    return (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginBottom: 4 }}>
                          Limit
                        </Text>
                        <Text style={{ color: colors.foreground, fontSize: 15, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, marginBottom: 12 }}>
                          {getGBString(limitBytes)}
                        </Text>
                      </View>
                    );
                  })()}
                </View>

                {/* Quick Actions inside Card */}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      backgroundColor: colors.primary,
                      height: 38,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      opacity: printingGroup === `${selectedBatch.profile}-${selectedBatch.comment}` ? 0.6 : 1
                    }}
                    onPress={() => {
                      handlePrintGroup(selectedBatch.profile, selectedBatch.comment, availableVouchers);
                    }}
                    disabled={printingGroup === `${selectedBatch.profile}-${selectedBatch.comment}`}
                  >
                    {printingGroup === `${selectedBatch.profile}-${selectedBatch.comment}`
                      ? <ActivityIndicator color="#fff" size="small" />
                      : (
                        <>
                          <Ionicons name="print" size={15} color="#fff" />
                          <Text style={{ color: '#fff', fontSize: 13, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>
                            Print Unused ({availableVouchers.length})
                          </Text>
                        </>
                      )
                    }
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={{
                      backgroundColor: 'rgba(220,38,38,0.06)',
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onPress={() => {
                      handleDeleteGroup(`${selectedBatch.profile} (${selectedBatch.comment})`, freshUsers);
                    }}
                    disabled={isDeleting}
                  >
                    <Ionicons name="trash-outline" size={16} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Stats Badges */}
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
                <View style={{ flex: 1, backgroundColor: colors.secondary, padding: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.glassBorder }}>
                  <Text style={{ color: colors.textMuted, fontSize: 9, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, letterSpacing: 0.4 }}>TOTAL</Text>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, marginTop: 2 }}>{originalCount}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: 'rgba(34,197,94,0.04)', padding: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(34,197,94,0.12)' }}>
                  <Text style={{ color: '#22c55e', fontSize: 9, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, letterSpacing: 0.4 }}>UNUSED</Text>
                  <Text style={{ color: '#22c55e', fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, marginTop: 2 }}>{remainingCount}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: 'rgba(245,158,11,0.04)', padding: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(245,158,11,0.12)' }}>
                  <Text style={{ color: '#f59e0b', fontSize: 9, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, letterSpacing: 0.4 }}>ACTIVE</Text>
                  <Text style={{ color: '#f59e0b', fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, marginTop: 2 }}>{inUseVouchers.length}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: 'rgba(239,68,68,0.04)', padding: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(239,68,68,0.12)' }}>
                  <Text style={{ color: '#ef4444', fontSize: 9, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, letterSpacing: 0.4 }}>EXPIRED</Text>
                  <Text style={{ color: '#ef4444', fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, marginTop: 2 }}>{selectedBatch.expiredCount ?? 0}</Text>
                </View>
              </View>

              {/* Search bar inside batch detail */}
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.secondary,
                borderRadius: 12,
                paddingHorizontal: 12,
                height: 40,
                borderWidth: 1.5,
                borderColor: colors.glassBorder,
                marginBottom: 12
              }}>
                <Ionicons name="search" size={15} color={colors.textMuted} style={{ marginRight: 8 }} />
                <TextInput
                  style={{ flex: 1, color: colors.foreground, fontSize: 13, height: '100%', padding: 0 }}
                  placeholder="Search voucher code..."
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {searchQuery ? (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Filter status pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 4, marginBottom: 16 }}
              >
                {[
                  { id: 'all', label: 'All' },
                  { id: 'online', label: 'Online' },
                  { id: 'offline', label: 'Offline' },
                  { id: 'expired', label: 'Expired' }
                ].map(tab => {
                  const isActive = filterStatus === tab.id;
                  return (
                    <TouchableOpacity
                      key={tab.id}
                      onPress={() => setFilterStatus(tab.id as any)}
                      activeOpacity={0.7}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 6,
                        borderRadius: 20,
                        borderWidth: 1,
                        borderColor: isActive ? colors.primary : colors.glassBorder,
                        backgroundColor: isActive ? colors.primary + '1a' : colors.secondary,
                      }}
                    >
                      <Text style={{
                        fontSize: 11,
                        fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
                        color: isActive ? colors.primary : colors.textMuted,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5
                      }}>
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Unused Vouchers List */}
              {displayedUnused.length > 0 && (
                <View style={{ marginBottom: 16 }}>
                  <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
                    Unused Vouchers ({displayedUnused.length})
                  </Text>
                  {(() => {
                    const visible = displayedUnused.slice(0, 5);
                    const remaining = displayedUnused.length - visible.length;
                    return (
                      <>
                        {visible.map((u: any) => {
                          const uName = getVoucherName(u);
                          return (
                            <TouchableOpacity
                              key={uName}
                              activeOpacity={0.7}
                              onPress={async () => {
                                await Clipboard.setStringAsync(uName);
                                Alert.alert('Copied', `Voucher code "${uName}" copied to clipboard.`);
                              }}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                backgroundColor: colors.cardBg,
                                borderWidth: 1.5,
                                borderColor: colors.glassBorder,
                                paddingVertical: 10,
                                paddingHorizontal: 12,
                                borderRadius: 12,
                                marginBottom: 6
                              }}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Ionicons name="ticket-outline" size={14} color={colors.primary} />
                                <Text style={{ color: colors.foreground, fontFamily: 'monospace', fontSize: 13, fontWeight: '700' }}>{uName}</Text>
                              </View>
                              <Ionicons name="copy-outline" size={13} color={colors.textMuted} />
                            </TouchableOpacity>
                          );
                        })}
                        {remaining > 0 && (
                          <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 2 }}>
                            +{remaining} more unused vouchers
                          </Text>
                        )}
                      </>
                    );
                  })()}
                </View>
              )}

              {/* Active / In-Use List */}
              {displayedInUse.length > 0 && (
                <View style={{ marginBottom: 20 }}>
                  <Text style={{ color: '#f59e0b', fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
                    Active / In-Use Vouchers ({displayedInUse.length})
                  </Text>

                  {displayedInUse.map((u: any) => {
                    const uName = getVoucherName(u);
                    const isOnline = !!u.isOnline;

                    return (
                      <View key={uName} style={{
                        flexDirection: 'column',
                        backgroundColor: colors.cardBg,
                        borderWidth: 1.5,
                        borderColor: isOnline ? 'rgba(59,130,246,0.25)' : colors.glassBorder,
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        marginBottom: 6
                      }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isOnline ? '#22c55e' : '#f59e0b' }} />
                            <Text style={{ color: colors.foreground, fontFamily: 'monospace', fontSize: 13, fontWeight: '700' }}>{uName}</Text>
                            {isOnline ? (
                              <View style={{ backgroundColor: 'rgba(34,197,94,0.10)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                                <Text style={{ color: '#22c55e', fontSize: 8, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>ONLINE</Text>
                              </View>
                            ) : (
                              <View style={{ backgroundColor: 'rgba(245,158,11,0.10)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                                <Text style={{ color: '#f59e0b', fontSize: 8, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>OFFLINE</Text>
                              </View>
                            )}
                          </View>
                          
                          <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            {isOnline && u.uptime ? (
                              <Text style={{ color: colors.primary, fontSize: 11, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>{u.uptime}</Text>
                            ) : null}
                            {u.bytesOut ? (
                              <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                                Usage: {Math.floor(parseInt(u.bytesOut) / (1024 * 1024))} MB
                              </Text>
                            ) : null}
                          </View>
                        </View>

                        {isOnline && u.ipAddress && (
                          <Text style={{ color: colors.textMuted, fontSize: 10, fontFamily: 'monospace', marginLeft: 12, marginTop: 2 }}>
                            IP: {u.ipAddress}
                          </Text>
                        )}

                        {/* Date details and remaining data/time */}
                        {(u.loginDate || u.expDate || (u.remainingBytes !== undefined && u.remainingBytes !== null)) ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 12, marginTop: 6, borderTopWidth: 1, borderTopColor: colors.glassBorder + '10', paddingTop: 6 }}>
                            {u.loginDate && (
                              <Text style={{ fontSize: 9, color: colors.textMuted }}>
                                Login: <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{u.loginDate}</Text>
                              </Text>
                            )}
                            {u.expDate && (
                              <Text style={{ fontSize: 9, color: colors.textMuted }}>
                                Expires: <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{u.expDate}</Text>
                              </Text>
                            )}
                            {u.remainingSeconds !== undefined && u.remainingSeconds !== null && u.expDate && (
                              <Text style={{ fontSize: 9, color: colors.primary, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                                ({getRemainingTimeStr(u.remainingSeconds)})
                              </Text>
                            )}
                            {u.remainingBytes !== undefined && u.remainingBytes !== null && (
                              <Text style={{ fontSize: 9, color: colors.primary, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>
                                ({formatBytes(u.remainingBytes)} left)
                              </Text>
                            )}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Expired Vouchers List */}
              {displayedExpired.length > 0 && (
                <View style={{ marginBottom: 20 }}>
                  <Text style={{ color: '#ef4444', fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
                    Expired Vouchers ({displayedExpired.length})
                  </Text>
                  {displayedExpired.map((u: any) => {
                    const uName = getVoucherName(u);
                    return (
                      <View key={uName} style={{
                        flexDirection: 'column',
                        backgroundColor: colors.cardBg,
                        borderWidth: 1.5,
                        borderColor: 'rgba(239, 68, 68, 0.15)',
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        marginBottom: 6
                      }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Ionicons name="ticket-outline" size={14} color="#ef4444" style={{ opacity: 0.7 }} />
                            <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 13, fontWeight: '700', textDecorationLine: 'line-through' }}>{uName}</Text>
                          </View>
                          <Text style={{ color: '#ef4444', fontSize: 10, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>EXPIRED</Text>
                        </View>
                        {(u.loginDate || u.expDate || (u.remainingBytes !== undefined && u.remainingBytes !== null)) ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 20, marginTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(239,68,68,0.1)', paddingTop: 6 }}>
                            {u.loginDate && (
                              <Text style={{ fontSize: 9, color: colors.textMuted }}>
                                Login: <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{u.loginDate}</Text>
                              </Text>
                            )}
                            {u.expDate && (
                              <Text style={{ fontSize: 9, color: colors.textMuted }}>
                                Expired: <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{u.expDate}</Text>
                              </Text>
                            )}
                            {u.remainingBytes !== undefined && u.remainingBytes !== null && (
                              <Text style={{ fontSize: 9, color: colors.textMuted }}>
                                Data Left: <Text style={{ color: colors.foreground, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{formatBytes(u.remainingBytes)}</Text>
                              </Text>
                            )}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

              {displayedUnused.length === 0 && displayedInUse.length === 0 && displayedExpired.length === 0 && (
                <View style={{ padding: 24, backgroundColor: colors.secondary + '66', borderRadius: 12, alignItems: 'center', marginTop: 10 }}>
                  <Ionicons name="filter-outline" size={24} color={colors.textMuted} style={{ marginBottom: 6 }} />
                  <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
                    No vouchers match the selected filter.
                  </Text>
                </View>
              )}
              <View style={{ height: 50 }} />
            </ScrollView>
          </View>
        );
      })() : (
        <ScrollView
          style={{ flex: 1, padding: 20 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
            <Text style={{ color: colors.foreground, fontSize: 16, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>Batch Overview</Text>
            <TouchableOpacity onPress={loadVouchers} disabled={isLoading} style={{ padding: 6 }}>
              {isLoading ? <ActivityIndicator color={colors.primary} size="small" /> : <Ionicons name="refresh" size={18} color={colors.primary} />}
            </TouchableOpacity>
          </View>

          {cloudBatches.length > 0 && (
            // Batch Overview — v0 style: 3-col large numbers in a rounded bordered card
            <View style={{
              flexDirection: 'row',
              backgroundColor: colors.cardBg,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: colors.glassBorder,
              marginBottom: 20,
              paddingVertical: 12,
            }}>
              {[
                { label: 'Total', value: stats.totalGenerated, color: colors.foreground },
                { label: 'Unused', value: stats.totalAvailable, color: '#22c55e' },
                { label: 'Active', value: stats.totalActive, color: '#f59e0b' },
                { label: 'Expired', value: stats.totalExpired, color: '#ef4444' },
              ].map((stat, i, arr) => (
                <View
                  key={stat.label}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    borderRightWidth: i < arr.length - 1 ? 1 : 0,
                    borderRightColor: colors.glassBorder,
                    gap: 2,
                  }}
                >
                  <Text style={{ fontSize: 18, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: stat.color, letterSpacing: -0.5 }}>
                    {stat.value}
                  </Text>
                  <Text style={{ fontSize: 10, fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false, color: colors.textMuted }}>
                    {stat.label}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {errorMsg ? (
            <View style={{
              backgroundColor: 'rgba(220,38,38,0.06)',
              padding: 20,
              borderRadius: 12,
              marginBottom: 20,
              alignItems: 'center'
            }}>
              <Ionicons name="alert-circle-outline" size={32} color="#ef4444" style={{ marginBottom: 10 }} />
              <Text style={{ color: '#ef4444', textAlign: 'center', marginBottom: 15, fontSize: 13, lineHeight: 18 }}>{errorMsg}</Text>
              <TouchableOpacity
                onPress={loadVouchers}
                disabled={isLoading}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: colors.primary,
                  paddingVertical: 10,
                  paddingHorizontal: 20,
                  borderRadius: 10,
                  gap: 8
                }}
              >
                {isLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="refresh" size={15} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 13, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>Retry Connection</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          {cloudBatches.length === 0 && !isLoading && !errorMsg ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,0.02)', padding: 20, borderRadius: 12, marginBottom: 20, alignItems: 'center' }}>
              <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 15, fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false}}>No vouchers found.</Text>
              <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 12, marginTop: 4 }}>Generate some from the Generate tab.</Text>
            </View>
          ) : null}

          {cloudBatches
            .filter((b: any) => b.profile !== 'default')
            .sort((a: any, b: any) => a.profile.localeCompare(b.profile))
            .map((batch: any) => {
              const groupKey = `${batch.profile}-${batch.comment}`;
              const formattedTime = formatBatchTime(batch.comment);
              const limitBytes = getBatchLimitBytes(batch.profile, profiles);

              return (
                <TouchableOpacity
                  key={groupKey}
                  onPress={async () => {
                    setLoadingBatchDetails(true);
                    try {
                      const detail = await fetchVoucherBatchDetailAPI(batch.profile, batch.comment);
                      const users = [
                        ...detail.unusedVouchers,
                        ...detail.activeVouchers,
                        ...(detail.expiredVouchers ?? [])
                      ];
                      setSelectedBatch({
                        ...detail,
                        users
                      });
                    } catch (e: any) {
                      Alert.alert("Error", "Failed to load batch details: " + e.message);
                    } finally {
                      setLoadingBatchDetails(false);
                    }
                  }}
                  activeOpacity={0.7}
                  style={{
                    flexDirection: 'column',
                    backgroundColor: colors.cardBg,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    borderWidth: 1.5,
                    borderColor: colors.glassBorder,
                    marginBottom: 4,
                  }}
                >
                  {/* Top row: profile name (left) + date (right) */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Text style={{ fontSize: 9, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {batch.profile}{limitBytes > 0 ? `  ·  ${getGBString(limitBytes)}` : ''}
                    </Text>
                    <Text style={{ fontSize: 9, color: colors.textMuted }}>
                      {formattedTime}
                    </Text>
                  </View>

                  {/* Main content row */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    {/* Left: voucher count */}
                    <View style={{ width: 64, alignItems: 'center', flexShrink: 0 }}>
                      <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.foreground, lineHeight: 17 }}>
                        {batch.originalCount}
                      </Text>
                      <Text style={{ fontSize: 9, color: colors.textMuted, marginTop: 2, lineHeight: 10 }}>vouchers</Text>
                    </View>

                    {/* Center: stats */}
                    <View style={{
                      flex: 1,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.glassBorder,
                      paddingLeft: 12,
                      minWidth: 0,
                    }}>
                      <Text style={{ fontSize: 10 }}>
                        <Text style={{ color: '#22c55e', fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{batch.unusedCount}</Text>
                        <Text style={{ color: colors.textMuted }}> unused  </Text>
                        <Text style={{ color: '#f59e0b', fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{batch.activeCount}</Text>
                        <Text style={{ color: colors.textMuted }}> active  </Text>
                        <Text style={{ color: '#ef4444', fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>{batch.expiredCount ?? 0}</Text>
                        <Text style={{ color: colors.textMuted }}> exp</Text>
                      </Text>
                    </View>

                    {/* Right: actions */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <TouchableOpacity
                        onPress={() => handlePrintGroup(batch.profile, batch.comment)}
                        disabled={printingGroup === groupKey}
                        activeOpacity={0.75}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: colors.primary,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                        }}
                      >
                        {printingGroup === groupKey ? (
                          <ActivityIndicator size="small" color="#fff" style={{ transform: [{ scale: 0.75 }] }} />
                        ) : (
                          <>
                            <Ionicons name="print-outline" size={12} color="#fff" />
                            <Text style={{ color: '#fff', fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>Print</Text>
                          </>
                        )}
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteGroup(`${batch.profile} (${formattedTime})`, undefined, batch.profile, batch.comment)}
                        disabled={isDeleting || printingGroup === groupKey}
                        activeOpacity={0.7}
                        style={{
                          width: 28,
                          height: 28,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 8,
                        }}
                      >
                        <Ionicons name="trash-outline" size={14} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          }

          <View style={{ height: 50 }} />
        </ScrollView>
      )}

      {loadingBatchDetails && (
        <View style={{
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.6)',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 9999
        }}>
          <View style={{
            backgroundColor: colors.cardBg,
            padding: 24,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: colors.glassBorder,
            alignItems: 'center',
            gap: 12
          }}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>Loading batch details...</Text>
          </View>
        </View>
      )}

      {isDeleting && (
        <View style={{
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.6)',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 9999
        }}>
          <View style={{
            backgroundColor: colors.cardBg,
            padding: 24,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: colors.glassBorder,
            alignItems: 'center',
            gap: 12
          }}>
            <ActivityIndicator size="large" color="#ef4444" />
            <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false}}>Deleting vouchers...</Text>
          </View>
        </View>
      )}
    </View>
  );
}
