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
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={local.container}
    >
      <PageHeaderCard
        icon="person-outline"
        title="Account Details"
        subtitle={userEmail || ''}
        rightElement={
          onBack ? (
            <TouchableOpacity
              onPress={onBack}
              style={[local.backBtn, { backgroundColor: colors.slateBtnBg }]}
            >
              <Ionicons name="arrow-back" size={14} color={colors.white} />
              <Text style={{ color: colors.white, fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Bold' , includeFontPadding: false}}>Back</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Profile Header Card */}
      <View style={[styles.card, { gap: 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[local.avatar, { backgroundColor: colors.primaryBgSubtle }]}>
            <Text style={{ fontSize: fontSizes.xl, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, color: colors.primaryText }}>
              {displayName.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[local.name, { color: colors.foreground }]} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={[local.email, { color: colors.textMuted }]} numberOfLines={1}>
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
      <View style={local.gridRow}>
        <View style={[local.halfCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <View style={local.cardHead}>
            <Ionicons name="card-outline" size={14} color={colors.primaryText} />
            <Text style={[local.cardTitle, { color: colors.textMuted }]}>Current Plan</Text>
          </View>
          <Text style={[local.bigVal, { color: colors.foreground }]}>
            {(userData?.quota || 'Standard').toUpperCase()}
          </Text>
          <Text style={[local.subVal, { color: colors.textMuted }]}>
            Max Routers: {userData?.maxRouters ?? 1}
          </Text>
        </View>

        <View style={[local.halfCard, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          <View style={local.cardHead}>
            <Ionicons name="time-outline" size={14} color={colors.warningText} />
            <Text style={[local.cardTitle, { color: colors.textMuted }]}>Remaining</Text>
          </View>
          <Text style={[local.bigVal, { color: colors.foreground }]}>
            {remainingDays != null ? `${remainingDays} Days` : 'Lifetime'}
          </Text>
          <View style={[local.progressTrack, { backgroundColor: colors.secondary }]}>
            <View
              style={[
                local.progressFill,
                {
                  width: `${remainingDays != null ? Math.min(100, (remainingDays / 30) * 100) : 100}%`,
                  backgroundColor: colors.primary,
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Password Management */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Ionicons name="key-outline" size={16} color={colors.primaryText} />
          <Text style={[local.sectionTitle, { color: colors.foreground }]}>
            {userData?.hasPassword ? 'Change Password' : 'Set Account Password'}
          </Text>
        </View>

        <Text style={styles.label}>New Password</Text>
        <View style={{ position: 'relative' }}>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Minimum 6 characters"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword}
            style={styles.input}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((v) => !v)}
            style={local.eyeBtn}
          >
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Ionicons name="receipt-outline" size={16} color={colors.primaryText} />
          <Text style={[local.sectionTitle, { color: colors.foreground }]}>Subscription History</Text>
        </View>

        {loadingHistory ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
        ) : history.length === 0 ? (
          <Text style={{ fontSize: fontSizes.xs, color: colors.textMuted }}>No subscription records yet.</Text>
        ) : (
          <View style={{ gap: 8 }}>
            {history.map((item, idx) => (
              <View
                key={item.id || idx}
                style={[local.historyRow, { borderColor: colors.glassBorder, backgroundColor: colors.secondary }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: fontSizes.sm, fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false, color: colors.foreground }}>
                    {item.plan || item.quota || item.action || 'Subscription Update'}
                  </Text>
                  <Text style={{ fontSize: fontSizes['2xs'], color: colors.textMuted, marginTop: 2 }}>
                    {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                  </Text>
                </View>
                {item.daysAdded ? (
                  <Text style={{ fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false, color: colors.successText }}>
                    +{item.daysAdded}d
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  container: { padding: 12, paddingBottom: 32 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 8,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: fontSizes.lg, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false},
  email: { fontSize: fontSizes.xs, fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false, marginTop: 2 },
  gridRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  halfCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-SemiBold' , includeFontPadding: false},
  bigVal: { fontSize: fontSizes.xl, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false},
  subVal: { fontSize: fontSizes['2xs'], fontFamily: 'PlusJakartaSans-Medium' , includeFontPadding: false},
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: '100%', borderRadius: 3 },
  sectionTitle: { fontSize: fontSizes.base, fontFamily: 'PlusJakartaSans-ExtraBold' , includeFontPadding: false},
  eyeBtn: { position: 'absolute', right: 12, top: 12 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
});
