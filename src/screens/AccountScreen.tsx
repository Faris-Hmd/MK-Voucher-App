import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { supabase } from '../lib/supabase';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  UserData,
  SubscriptionHistoryEntry,
  NotificationPreferences,
  fetchUserSubscriptionHistoryAPI,
  fetchNotificationPrefsAPI,
  updateNotificationPrefsAPI,
  sendTestNotificationAPI,
} from '../api';
import {
  syncPushTokenWithBackend,
  unregisterPushTokenFromBackend,
} from '../lib/notifications';
import PageHeaderCard from '../components/PageHeaderCard';
import UserAvatar from '../components/UserAvatar';
import ConfirmModal from '../components/ConfirmModal';

interface AccountScreenProps {
  userEmail: string | null;
  userData: UserData | null;
  userPhoto?: string | null;
  userName?: string | null;
  onBack?: () => void;
  onOpenPlans?: () => void;
}

export default function AccountScreen({
  userEmail,
  userData,
  userPhoto,
  userName,
  onBack,
  onOpenPlans,
}: AccountScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [history, setHistory] = useState<SubscriptionHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Push Notification state
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    routerOffline: true,
    routerOnline: true,
    routerReboot: true,
    highTemp: true,
    peakUsers: true,
    lowStock: true,
    dailySales: true,
    dailySalesHour: 21,
    timezone: 'Africa/Khartoum',
  });
  const [loadingNotifs, setLoadingNotifs] = useState(true);
  const [registeredDevices, setRegisteredDevices] = useState(0);
  const [pushWarning, setPushWarning] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  useEffect(() => {
    fetchUserSubscriptionHistoryAPI()
      .then(setHistory)
      .catch(() => setHistory([]))
      .finally(() => setLoadingHistory(false));

    fetchNotificationPrefsAPI()
      .then((res) => {
        if (res?.preferences) setNotifPrefs(res.preferences);
        setRegisteredDevices(res?.registeredDevices || 0);
      })
      .catch(() => {})
      .finally(() => setLoadingNotifs(false));
  }, []);

  const prefSeqRef = useRef(0);

  const handleTogglePref = async (patch: Partial<NotificationPreferences>) => {
    const seq = ++prefSeqRef.current;
    const prevSnapshot: Partial<NotificationPreferences> = {};
    setNotifPrefs((curr) => {
      for (const k of Object.keys(patch) as (keyof NotificationPreferences)[]) {
        (prevSnapshot as any)[k] = curr[k];
      }
      return { ...curr, ...patch };
    });
    try {
      const res = await updateNotificationPrefsAPI(patch);
      if (res?.preferences && seq === prefSeqRef.current) {
        setNotifPrefs(res.preferences);
      }
    } catch (e: any) {
      setNotifPrefs((curr) => ({ ...curr, ...prevSnapshot }));
      Alert.alert('Update Failed', e?.message || 'Could not save notification preference.');
    }
  };

  const handleSendTestPush = async () => {
    try {
      setSendingTest(true);
      setPushWarning(null);
      const reg = await syncPushTokenWithBackend();
      if (!reg.token || reg.status !== 'registered') {
        setPushWarning(reg.message || 'Could not register this device for push notifications.');
        Alert.alert('Push Setup Required', reg.message || 'Could not register this device.');
        return;
      }
      const res = await sendTestNotificationAPI();
      setRegisteredDevices(res.deviceCount || 1);
      if (res.ok) {
        Alert.alert('Test Sent', 'A test push notification has been sent to your device.');
      } else {
        Alert.alert('Not Delivered', 'Push server accepted the request but no active ticket was returned.');
      }
    } catch (e: any) {
      Alert.alert('Test Failed', e?.message || 'Could not send test notification.');
    } finally {
      setSendingTest(false);
    }
  };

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
    setSignOutOpen(true);
  };

  const confirmSignOut = async () => {
    try {
      setSigningOut(true);
      await unregisterPushTokenFromBackend().catch(() => {});
      await GoogleSignin.signOut().catch(() => {});
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (e: any) {
      setSigningOut(false);
      setSignOutOpen(false);
      Alert.alert('Sign Out Failed', e?.message || 'Could not sign out. Please try again.');
    }
  };

  const displayName = userData?.name || userName || (userEmail ? userEmail.split('@')[0] : 'Account');
  const remainingPct = remainingDays != null ? Math.min(100, (remainingDays / 30) * 100) : 100;

  return (
    <>
      <ScrollView style={s.scroll} contentContainerStyle={s.container}>
      <PageHeaderCard
        icon="person-outline"
        title="Account Details"
        subtitle={userEmail || ''}
        rightElement={
          onBack ? (
            <TouchableOpacity onPress={onBack} style={s.backBtn} activeOpacity={0.75}>
              <Ionicons name="arrow-back" size={14} color={colors.foreground} />
              <Text style={s.backBtnText}>Back</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Profile Header Card */}
      <View style={[styles.card, s.profileCard]}>
        <View style={s.profileRow}>
          <UserAvatar
            uri={userPhoto}
            size={44}
            initial={displayName}
            fontSize={fontSizes.xl}
          />
          <View style={s.profileMeta}>
            <Text style={s.name} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={s.email} numberOfLines={1}>
              {userEmail || '—'}
            </Text>
          </View>
          <TouchableOpacity onPress={handleSignOut} style={s.signOutBtn} activeOpacity={0.75}>
            <Ionicons name="log-out-outline" size={14} color={colors.dangerText} />
            <Text style={s.signOutBtnText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Plan & Remaining Time */}
      <View style={s.gridRow}>
        <TouchableOpacity
          activeOpacity={onOpenPlans ? 0.78 : 1}
          disabled={!onOpenPlans}
          onPress={onOpenPlans}
          style={s.halfCard}
        >
          <View style={s.cardHeadRow}>
            <View style={s.cardHead}>
              <Ionicons name="card-outline" size={14} color={colors.primaryText} />
              <Text style={s.cardTitle}>Current Plan</Text>
            </View>
            {onOpenPlans ? (
              <View style={s.plansInlineLink}>
                <Text style={s.plansInlineText}>Plans</Text>
                <Ionicons name="chevron-forward" size={12} color={colors.primaryText} />
              </View>
            ) : null}
          </View>
          <Text style={s.bigVal}>{(userData?.quota || 'Standard').toUpperCase()}</Text>
          <Text style={s.subVal}>Max Routers: {userData?.maxRouters ?? 1}</Text>
        </TouchableOpacity>

        <View style={s.halfCard}>
          <View style={s.cardHead}>
            <Ionicons name="time-outline" size={14} color={colors.warningText} />
            <Text style={s.cardTitle}>Remaining</Text>
          </View>
          <Text style={s.bigVal}>
            {remainingDays != null ? `${remainingDays} Days` : 'Lifetime'}
          </Text>
          <View style={s.progressRow}>
            <View style={s.progressTrack}>
              <View style={[s.progressFill, { width: `${remainingPct}%` }]} />
            </View>
          </View>
        </View>
      </View>

      {/* Push Notifications */}
      <View style={styles.card}>
        <View style={s.notifHeaderRow}>
          <View style={s.sectionHeadInline}>
            <Ionicons name="notifications-outline" size={16} color={colors.primaryText} />
            <Text style={s.sectionTitle}>Push Notifications</Text>
          </View>
          <View
            style={[
              s.statusPill,
              registeredDevices > 0 ? s.statusPillActive : s.statusPillMuted,
            ]}
          >
            <View
              style={[
                s.statusDot,
                { backgroundColor: registeredDevices > 0 ? colors.successText : colors.textMuted },
              ]}
            />
            <Text
              style={[
                s.statusPillText,
                { color: registeredDevices > 0 ? colors.successText : colors.textMuted },
              ]}
            >
              {registeredDevices > 0 ? `Active (${registeredDevices})` : 'Not Linked'}
            </Text>
          </View>
        </View>

        {pushWarning ? (
          <View style={s.warnBox}>
            <Ionicons name="alert-circle-outline" size={15} color={colors.warningText} />
            <Text style={s.warnText}>{pushWarning}</Text>
          </View>
        ) : null}

        {loadingNotifs ? (
          <ActivityIndicator color={colors.primary} style={s.historySpinner} />
        ) : (
          <View style={s.notifList}>
            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>Router Offline Alerts</Text>
                <Text style={s.notifSub}>Alert when a router stops responding</Text>
              </View>
              <Switch
                value={notifPrefs.routerOffline}
                onValueChange={(v) => handleTogglePref({ routerOffline: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>Router Back Online</Text>
                <Text style={s.notifSub}>Notify when an offline router reconnects</Text>
              </View>
              <Switch
                value={notifPrefs.routerOnline}
                onValueChange={(v) => handleTogglePref({ routerOnline: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>Unexpected Reboots</Text>
                <Text style={s.notifSub}>Alert when a router restarts suddenly</Text>
              </View>
              <Switch
                value={notifPrefs.routerReboot}
                onValueChange={(v) => handleTogglePref({ routerReboot: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>High Temperature Warnings</Text>
                <Text style={s.notifSub}>Alert when router temperature stays ≥ 70°C</Text>
              </View>
              <Switch
                value={notifPrefs.highTemp}
                onValueChange={(v) => handleTogglePref({ highTemp: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>High Active Users</Text>
                <Text style={s.notifSub}>Alert when active users reach ≥ 80</Text>
              </View>
              <Switch
                value={notifPrefs.peakUsers}
                onValueChange={(v) => handleTogglePref({ peakUsers: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>Low Voucher Stock</Text>
                <Text style={s.notifSub}>Alert twice daily when ≤ 100 unused vouchers left</Text>
              </View>
              <Switch
                value={notifPrefs.lowStock}
                onValueChange={(v) => handleTogglePref({ lowStock: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            <View style={s.notifRow}>
              <View style={s.flex1}>
                <Text style={s.notifLabel}>Daily Sales Summary</Text>
                <Text style={s.notifSub}>Daily voucher sales & revenue recap</Text>
              </View>
              <Switch
                value={notifPrefs.dailySales}
                onValueChange={(v) => handleTogglePref({ dailySales: v })}
                trackColor={{ false: colors.secondary, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            {notifPrefs.dailySales ? (
              <View style={s.hourPickerWrap}>
                <Text style={s.hourPickerLabel}>Summary Time</Text>
                <View style={s.hourPillsRow}>
                  {[
                    { hour: 20, label: '8 PM' },
                    { hour: 21, label: '9 PM' },
                    { hour: 22, label: '10 PM' },
                    { hour: 23, label: '11 PM' },
                  ].map((opt) => {
                    const active = notifPrefs.dailySalesHour === opt.hour;
                    return (
                      <TouchableOpacity
                        key={opt.hour}
                        onPress={() => handleTogglePref({ dailySalesHour: opt.hour })}
                        activeOpacity={0.75}
                        style={[s.hourPill, active && s.hourPillActive]}
                      >
                        <Text style={[s.hourPillText, active && s.hourPillTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={handleSendTestPush}
              disabled={sendingTest}
              style={[s.testPushBtn, sendingTest && styles.buttonDisabled]}
              activeOpacity={0.78}
            >
              {sendingTest ? (
                <ActivityIndicator size="small" color={colors.primaryText} />
              ) : (
                <>
                  <Ionicons name="paper-plane-outline" size={14} color={colors.primaryText} />
                  <Text style={s.testPushBtnText}>Send Test Notification</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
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

      <ConfirmModal
        visible={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        onConfirm={confirmSignOut}
        title="Sign Out"
        message="Are you sure you want to sign out from MIKMAN?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        variant="danger"
        icon="log-out-outline"
        busy={signingOut}
      />
    </>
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
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    backBtnText: {
      color: c.foreground,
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
    signOutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      height: 32,
      borderRadius: radii.md,
      backgroundColor: c.dangerBgSubtle,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
    },
    signOutBtnText: {
      color: c.dangerText,
      fontSize: fontSizes.xs,
      ...fonts.bold,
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
    gridRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm, marginBottom: spacing.md },
    halfCard: {
      flex: 1,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.md,
      justifyContent: 'space-between',
      gap: 6,
    },
    cardHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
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
    plansInlineLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 1,
    },
    plansInlineText: {
      fontSize: fontSizes['2xs'],
      color: c.primaryText,
      ...fonts.bold,
    },
    progressRow: {
      height: 15,
      justifyContent: 'center',
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: c.secondary,
      overflow: 'hidden',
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
    notifHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
      gap: spacing.sm,
    },
    sectionHeadInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      height: 24,
      borderRadius: radii.pill,
      borderWidth: 1,
    },
    statusPillActive: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    statusPillMuted: {
      backgroundColor: c.secondary,
      borderColor: c.glassBorder,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    statusPillText: {
      fontSize: fontSizes['2xs'],
      ...fonts.bold,
    },
    warnBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      padding: spacing.sm,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
      marginBottom: spacing.sm,
    },
    warnText: {
      flex: 1,
      fontSize: fontSizes['2xs'],
      color: c.warningText,
      ...fonts.medium,
    },
    notifList: {
      gap: spacing.sm,
    },
    notifRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: radii.lg,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    notifLabel: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    notifSub: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: 2,
      ...fonts.regular,
    },
    hourPickerWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: radii.lg,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    hourPickerLabel: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.semibold,
    },
    hourPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    hourPill: {
      paddingHorizontal: 9,
      height: 26,
      borderRadius: radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.cardBg,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    hourPillActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    hourPillText: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.bold,
    },
    hourPillTextActive: {
      color: c.white,
    },
    testPushBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 40,
      marginTop: 4,
      borderRadius: radii.lg,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    testPushBtnText: {
      fontSize: fontSizes.xs,
      color: c.primaryText,
      ...fonts.bold,
    },
  });
