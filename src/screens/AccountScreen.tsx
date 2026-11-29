import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { supabase } from '../lib/supabase';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  UserData,
  SubscriptionHistoryEntry,
  fetchUserSubscriptionHistoryAPI,
} from '../api';
import PageHeaderCard from '../components/PageHeaderCard';

interface AccountScreenProps {
  userEmail: string | null;
  userData: UserData | null;
  onBack?: () => void;
}

export default function AccountScreen({ userEmail, userData, onBack }: AccountScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [history, setHistory] = useState<SubscriptionHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    fetchUserSubscriptionHistoryAPI()
      .then(setHistory)
      .catch(() => setHistory([]))
      .finally(() => setLoadingHistory(false));
  }, []);

  const remainingDays = userData?.remainingDays != null
    ? userData.remainingDays
    : userData?.expiresAt
    ? Math.max(0, Math.ceil((new Date(userData.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : null;

  const handleUpdatePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      Alert.alert('Validation', 'Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Validation', 'Passwords do not match.');
      return;
    }
    try {
      setSavingPassword(true);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert('Success', 'Password updated successfully.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await GoogleSignin.signOut().catch(() => {});
            await supabase.auth.signOut();
          } catch {}
        },
      },
    ]);
  };

  const displayName = userData?.name || (userEmail ? userEmail.split('@')[0] : 'Account');
  const remainingPct = remainingDays != null ? Math.min(100, (remainingDays / 30) * 100) : 100;

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.container}>
      <PageHeaderCard
        icon="person-outline"
        title="Account Details"
        subtitle={userEmail || ''}
        rightElement={
          onBack ? (
            <TouchableOpacity onPress={onBack} style={s.backBtn}>
              <Ionicons name="arrow-back" size={14} color={colors.white} />
              <Text style={s.backBtnText}>Back</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Profile Header Card */}
      <View style={[styles.card, s.profileCard]}>
        <View style={s.profileRow}>
          <View style={s.avatar}>
            <Text style={s.avatarLetter}>{displayName.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={s.profileMeta}>
            <Text style={s.name} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={s.email} numberOfLines={1}>
              {userEmail || '—'}
            </Text>
          </View>
        </View>

        <TouchableOpacity onPress={handleSignOut} style={styles.buttonDanger} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={16} color={colors.white} />
          <Text style={styles.buttonText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Plan & Remaining Time */}
      <View style={s.gridRow}>
        <View style={s.halfCard}>
          <View style={s.cardHead}>
            <Ionicons name="card-outline" size={14} color={colors.primaryText} />
            <Text style={s.cardTitle}>Current Plan</Text>
          </View>
          <Text style={s.bigVal}>{(userData?.quota || 'Standard').toUpperCase()}</Text>
          <Text style={s.subVal}>Max Routers: {userData?.maxRouters ?? 1}</Text>
        </View>

        <View style={s.halfCard}>
          <View style={s.cardHead}>
            <Ionicons name="time-outline" size={14} color={colors.warningText} />
            <Text style={s.cardTitle}>Remaining</Text>
          </View>
          <Text style={s.bigVal}>
            {remainingDays != null ? `${remainingDays} Days` : 'Lifetime'}
          </Text>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${remainingPct}%` }]} />
          </View>
        </View>
      </View>

      {/* Password Management */}
      <View style={styles.card}>
        <View style={s.sectionHeadLg}>
          <Ionicons name="key-outline" size={16} color={colors.primaryText} />
          <Text style={s.sectionTitle}>
            {userData?.hasPassword ? 'Change Password' : 'Set Account Password'}
          </Text>
        </View>

        <Text style={styles.label}>New Password</Text>
        <View style={s.passwordWrap}>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Minimum 6 characters"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword}
            style={styles.input}
          />
          <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={s.eyeBtn}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>Confirm Password</Text>
        <TextInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Repeat new password"
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!showPassword}
          style={styles.input}
        />

        <TouchableOpacity
          onPress={handleUpdatePassword}
          disabled={savingPassword}
          style={[styles.button, savingPassword && styles.buttonDisabled]}
        >
          {savingPassword ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={15} color={colors.white} />
              <Text style={styles.buttonText}>Save Password</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Subscription History */}
      <View style={styles.card}>
        <View style={s.sectionHeadSm}>
          <Ionicons name="receipt-outline" size={16} color={colors.primaryText} />
          <Text style={s.sectionTitle}>Subscription History</Text>
        </View>

        {loadingHistory ? (
          <ActivityIndicator color={colors.primary} style={s.historySpinner} />
        ) : history.length === 0 ? (
          <Text style={s.emptyHistoryText}>No subscription records yet.</Text>
        ) : (
          <View style={s.historyList}>
            {history.map((item, idx) => (
              <View key={item.id || idx} style={s.historyRow}>
                <View style={s.flex1}>
                  <Text style={s.historyTitle}>
                    {item.plan || item.quota || item.action || 'Subscription Update'}
                  </Text>
                  <Text style={s.historyDate}>
                    {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                  </Text>
                </View>
                {item.daysAdded ? (
                  <Text style={s.historyDays}>+{item.daysAdded}d</Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    flex1: { flex: 1 },
    scroll: { flex: 1, backgroundColor: c.background },
    container: { padding: spacing.md, paddingBottom: spacing['3xl'] },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      height: 30,
      borderRadius: radii.md,
      backgroundColor: c.slateBtnBg,
    },
    backBtnText: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    profileCard: {
      gap: spacing.md,
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarLetter: {
      fontSize: fontSizes.xl,
      color: c.primaryText,
      ...fonts.extrabold,
    },
    profileMeta: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      fontSize: fontSizes.lg,
      color: c.foreground,
      ...fonts.extrabold,
    },
    email: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.medium,
    },
    gridRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
    halfCard: {
      flex: 1,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.md,
      gap: 6,
    },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    cardTitle: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.semibold,
    },
    bigVal: {
      fontSize: fontSizes.xl,
      color: c.foreground,
      ...fonts.extrabold,
    },
    subVal: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: c.secondary,
      overflow: 'hidden',
      marginTop: spacing.xs,
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: c.primary,
    },
    sectionHeadLg: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    sectionHeadSm: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.extrabold,
    },
    passwordWrap: { position: 'relative' },
    eyeBtn: { position: 'absolute', right: spacing.md, top: spacing.md },
    historySpinner: { marginVertical: spacing.lg },
    emptyHistoryText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.regular,
    },
    historyList: { gap: spacing.sm },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
    },
    historyTitle: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    historyDate: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.regular,
    },
    historyDays: {
      fontSize: fontSizes.xs,
      color: c.successText,
      ...fonts.extrabold,
    },
  });
