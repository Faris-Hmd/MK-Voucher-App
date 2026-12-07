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
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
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
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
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
    const cardsCount = Number(p.vouchersCount ?? 0);
    if (cardsCount > 0) {
      Alert.alert(
        'Cannot Delete Profile',
        `Profile "${p.name}" still has ${cardsCount} ${cardsCount === 1 ? 'card' : 'cards'}. Remove its vouchers first before deleting.`
      );
      return;
    }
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
      style={s.scroll}
      contentContainerStyle={s.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadProfiles(true);
          }}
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
          <TouchableOpacity onPress={openCreate} style={s.addBtn}>
            <Ionicons name="add" size={16} color={colors.white} />
            <Text style={s.addBtnText}>Add</Text>
          </TouchableOpacity>
        }
      />

      <View style={s.statsRow}>
        <StatCard icon="layers-outline" label="Total" value={profiles.length} />
        <StatCard icon="flash-outline" label="Unlimited" value={unlimitedCount} iconColor={colors.successText} />
        <StatCard icon="speedometer-outline" label="Data Limited" value={limitedCount} iconColor={colors.warningText} />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : profiles.length === 0 ? (
        <View style={s.emptyCard}>
          <Ionicons name="layers-outline" size={28} color={colors.textMuted} />
          <Text style={s.emptyTitle}>No profiles configured</Text>
        </View>
      ) : (
        <View style={s.list}>
          {profiles.map((p) => {
            const displayPrice = p.formattedPrice || (p.price != null && p.price !== '' ? `$${p.price}` : null);
            const displayValidity = p.validityBadge || (p.validity ? p.validity.toUpperCase() : '∞');
            const displayData = p.dataBadge || (p.isUnlimited || !p.limitMB ? 'Unlimited' : `${p.limitMB} MB`);
            const cardsCount = Number(p.vouchersCount ?? 0);

            return (
              <TouchableOpacity
                key={p['.id'] || p.name}
                activeOpacity={0.75}
                onPress={() => openEdit(p)}
                style={s.profileCard}
              >
                {/* Upper Row: Icon + Profile Name + Plan Badges */}
                <View style={s.profileTopRow}>
                  <View style={s.profileIdentity}>
                    <View style={s.profileIcon}>
                      <Ionicons name="layers-outline" size={14} color={colors.foreground} />
                    </View>
                    <Text style={s.profileName} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </View>

                  <View style={s.metaRow}>
                    {displayPrice ? (
                      <View style={s.badgeChip}>
                        <Text style={[s.metaItem, s.metaItemSuccess]}>{displayPrice}</Text>
                      </View>
                    ) : null}
                    <View style={s.badgeChip}>
                      <Text style={[s.metaItem, s.metaItemPrimary]}>{displayValidity}</Text>
                    </View>
                    <View style={s.badgeChip}>
                      <Text style={[s.metaItem, s.metaItemPrimary]} numberOfLines={1}>
                        {displayData}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={s.profileRowDivider} />

                {/* Bottom Row: Remaining Cards Badge + Edit Button */}
                <View style={s.profileBottomRow}>
                  <View style={[s.badgeChip, s.cardsBadge, cardsCount > 0 && s.cardsBadgeActive]}>
                    <Ionicons
                      name="ticket-outline"
                      size={10}
                      color={cardsCount > 0 ? colors.warningText : colors.textMuted}
                    />
                    <Text
                      style={[
                        s.metaItem,
                        cardsCount > 0 ? s.metaItemWarning : s.metaItemMuted,
                      ]}
                      numberOfLines={1}
                    >
                      {cardsCount} {cardsCount === 1 ? 'card' : 'cards'}
                    </Text>
                  </View>

                  <TouchableOpacity onPress={() => openEdit(p)} style={s.editBtn}>
                    <Ionicons name="pencil" size={12} color={colors.foreground} />
                  </TouchableOpacity>
                </View>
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

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: 28 },
    addBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: 10,
      height: 32,
      borderRadius: radii.md,
      backgroundColor: c.primary,
    },
    addBtnText: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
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
    profileCard: {
      gap: 7,
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    profileTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    profileIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
      minWidth: 0,
    },
    profileRowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.glassBorder,
    },
    profileBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    profileIcon: {
      width: 28,
      height: 28,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    profileName: {
      flex: 1,
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xs,
      flexShrink: 0,
    },
    badgeChip: {
      paddingHorizontal: 6,
      paddingVertical: spacing.xxs,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
    },
    metaItem: {
      fontSize: fontSizes['3xs'],
      ...fonts.bold,
    },
    metaItemSuccess: { color: c.successText },
    metaItemPrimary: { color: c.primaryText },
    metaItemWarning: { color: c.warningText },
    metaItemMuted: { color: c.textMuted },
    cardsBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    cardsBadgeActive: {
      backgroundColor: c.warningBgSubtle,
      borderColor: c.warningBorderSubtle,
    },
    editBtn: {
      width: 28,
      height: 28,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
