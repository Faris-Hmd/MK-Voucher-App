import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { darkColors, fontSizes } from '../theme';
import PageHeaderCard from '../components/PageHeaderCard';
import StatCard from '../components/StatCard';
import ConfirmModal from '../components/ConfirmModal';
import ProfileDrawer, { ProfileSavePayload } from '../components/ProfileDrawer';
import {
  fetchProfilesAPI,
  createProfileAPI,
  deleteProfileAPI,
  renameProfileAPI,
  ProfileItem,
} from '../api';

export default function VoucherProfilesScreen() {
  const { colors, styles } = useTheme();
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ProfileItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProfileItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadProfiles = useCallback(async (isRef = false) => {
    if (!isRef) setLoading(true);
    try {
      const list = await fetchProfilesAPI();
      setProfiles(Array.isArray(list) ? list : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load profiles');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const openCreate = () => {
    setEditing(null);
    setDrawerOpen(true);
  };

  const openEdit = (p: ProfileItem) => {
    setEditing(p);
    setDrawerOpen(true);
  };

  const handleSaveProfile = async (payload: ProfileSavePayload) => {
    if (payload.isEdit && payload.profileId) {
      await renameProfileAPI(
        payload.profileId,
        payload.name,
        undefined,
        payload.price,
        payload.validity,
        payload.limitMB,
        payload.isUnlimited
      );
    } else {
      await createProfileAPI(
        payload.name,
        payload.validity,
        payload.limitMB,
        payload.isUnlimited,
        undefined,
        payload.price
      );
    }
    await loadProfiles(true);
  };

  const handleDelete = (p: ProfileItem) => {
    setPendingDelete(p);
  };

  const executeDelete = async () => {
    if (!pendingDelete) return;
    try {
      setDeleting(true);
      await deleteProfileAPI(pendingDelete['.id']);
      setPendingDelete(null);
      setDrawerOpen(false);
      await loadProfiles(true);
    } catch (e: any) {
      setPendingDelete(null);
      Alert.alert('Delete Failed', e?.message || 'Profile may be in use by active vouchers.');
    } finally {
      setDeleting(false);
    }
  };

  const unlimitedCount = profiles.filter((p) => p.isUnlimited || !p.limitMB).length;
  const limitedCount = profiles.length - unlimitedCount;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); loadProfiles(true); }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.cardBg}
        />
      }
    >
      <PageHeaderCard
        icon="layers-outline"
        title="Profiles"
        subtitle="Hotspot plans & data limits"
        rightElement={
          <TouchableOpacity
            onPress={openCreate}
            style={[local.addBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={local.addBtnText}>Add</Text>
          </TouchableOpacity>
        }
      />

      <View style={local.statsRow}>
        <StatCard icon="layers-outline" label="Total" value={profiles.length} />
        <StatCard icon="flash-outline" label="Unlimited" value={unlimitedCount} iconColor={colors.successText} />
        <StatCard icon="speedometer-outline" label="Data Limited" value={limitedCount} iconColor={colors.warningText} />
      </View>

      {loading ? (
        <View style={local.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : profiles.length === 0 ? (
        <View style={[local.emptyCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="layers-outline" size={28} color={colors.textMuted} />
          <Text style={[local.emptyTitle, { color: colors.foreground }]}>No profiles configured</Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {profiles.map((p) => {
            const displayPrice = p.formattedPrice || (p.price != null && p.price !== '' ? `$${p.price}` : null);
            const displayValidity = p.validityBadge || (p.validity ? p.validity.toUpperCase() : '∞');
            const displayData = p.dataBadge || (p.isUnlimited || !p.limitMB ? 'Unlimited' : `${p.limitMB} MB`);

            return (
              <TouchableOpacity
                key={p['.id'] || p.name}
                activeOpacity={0.75}
                onPress={() => openEdit(p)}
                style={[local.profileCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}
              >
                <View style={[local.profileIcon, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                  <Ionicons name="layers-outline" size={14} color={colors.foreground} />
                </View>

                <Text style={[local.profileName, { color: colors.foreground }]} numberOfLines={1}>
                  {p.name}
                </Text>

                <View style={local.metaRow}>
                  {displayPrice ? (
                    <View style={[local.badgeChip, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                      <Text style={[local.metaItem, { color: colors.successText }]}>{displayPrice}</Text>
                    </View>
                  ) : null}
                  <View style={[local.badgeChip, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                    <Text style={[local.metaItem, { color: colors.primaryText }]}>{displayValidity}</Text>
                  </View>
                  <View style={[local.badgeChip, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
                    <Text style={[local.metaItem, { color: colors.primaryText }]} numberOfLines={1}>
                      {displayData}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => openEdit(p)}
                  style={[local.editBtn, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}
                >
                  <Ionicons name="pencil" size={12} color={colors.foreground} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Create / Edit Profile Drawer (matches mikman-app) */}
      <ProfileDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        editingProfile={editing}
        onSaveProfile={handleSaveProfile}
        onDeleteRequest={handleDelete}
      />

      <ConfirmModal
        visible={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={executeDelete}
        busy={deleting}
        variant="danger"
        icon="trash-outline"
        title="Delete Profile"
        message={`Delete profile "${pendingDelete?.name || ''}"? Existing active vouchers using it may be affected.`}
        confirmLabel="Delete"
      />
    </ScrollView>
  );
}

const local = StyleSheet.create({
  container: { padding: 12, paddingBottom: 28 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 8,
  },
  addBtnText: { color: darkColors.white, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  center: { paddingVertical: 40, alignItems: 'center' },
  emptyCard: {
    padding: 28,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  profileIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    width: 82,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, flexWrap: 'wrap' },
  badgeChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  metaItem: { fontSize: fontSizes['3xs'], fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false},
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerPrimaryBtn: {
    flex: 1,
    minHeight: 44,
  },
  drawerCompactBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
  },
  drawerIconBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
  },
  presetsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  presetChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
});
