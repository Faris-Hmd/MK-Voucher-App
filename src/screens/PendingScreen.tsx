import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { supabase } from '../lib/supabase';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

interface PendingScreenProps {
  email: string | null;
  isExpired?: boolean;
}

export default function PendingScreen({ email, isExpired = false }: PendingScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    try {
      setLoading(true);
      await GoogleSignin.signOut().catch(() => {});
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error: any) {
      console.error('Sign Out Error:', error);
      Alert.alert('Error', 'Failed to sign out. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const statusColor = isExpired ? colors.danger : colors.warning;
  const statusIcon = isExpired ? 'alert-circle-outline' : 'time-outline';

  return (
    <View style={[styles.container, s.container]}>
      <View style={[styles.card, s.pendingCard]}>
        <View style={s.headerContainer}>
          <View style={[s.iconWrapper, isExpired ? s.iconWrapperExpired : s.iconWrapperPending]}>
            <Ionicons name={statusIcon} size={32} color={statusColor} />
          </View>
          <Text style={s.title}>Access Restricted</Text>
          <Text style={[s.subtitle, isExpired ? s.subtitleExpired : s.subtitlePending]}>
            {isExpired ? 'Subscription Expired' : 'Pending Approval'}
          </Text>
        </View>

        <View style={s.divider} />

        <Text style={s.infoText}>
          {isExpired
            ? 'Your account access has expired. Please contact the administrator to renew your access to the router management tools.'
            : 'Your Google account is registered but requires admin approval before you can access the router management tools.'}
        </Text>

        <View style={s.emailBadge}>
          <Ionicons name="mail-outline" size={14} color={colors.primary} />
          <Text style={s.emailText} numberOfLines={1}>
            {email || 'No email address'}
          </Text>
        </View>

        <Text style={s.instructionText}>
          {isExpired
            ? 'Once your subscription is renewed by the administrator, the screen will unlock automatically.'
            : 'Please share your email with the administrator to request access. The screen will unlock once approved.'}
        </Text>

        <TouchableOpacity
          style={[styles.button, s.signOutButton, loading && styles.buttonDisabled]}
          onPress={handleSignOut}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color={colors.foreground} />
          ) : (
            <View style={s.buttonContent}>
              <Ionicons name="log-out-outline" size={18} color={colors.foreground} />
              <Text style={s.buttonText}>Sign Out / Use Other Account</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    container: {
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    pendingCard: {
      width: '100%',
      maxWidth: 360,
      padding: spacing['2xl'],
      alignItems: 'center',
      shadowColor: c.black,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.04,
      shadowRadius: 12,
      elevation: 3,
    },
    headerContainer: {
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    iconWrapper: {
      width: 64,
      height: 64,
      borderRadius: 32,
      borderWidth: 1,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    iconWrapperExpired: {
      backgroundColor: c.dangerBgSubtle,
      borderColor: c.dangerBorderSubtle,
    },
    iconWrapperPending: {
      backgroundColor: c.warningBgSubtle,
      borderColor: c.warningBorderSubtle,
    },
    title: {
      fontSize: fontSizes['2xl'],
      color: c.foreground,
      textAlign: 'center',
      ...fonts.semibold,
    },
    subtitle: {
      fontSize: fontSizes.xs,
      marginTop: spacing.xs,
      letterSpacing: 0.5,
      ...fonts.medium,
    },
    subtitleExpired: {
      color: c.danger,
    },
    subtitlePending: {
      color: c.warning,
    },
    divider: {
      height: 1,
      width: '100%',
      backgroundColor: c.glassBorder,
      marginVertical: spacing.md,
    },
    infoText: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 18,
      marginVertical: spacing.md,
      ...fonts.regular,
    },
    emailBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: 6,
      paddingHorizontal: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      marginVertical: spacing.sm,
      maxWidth: '100%',
    },
    emailText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.medium,
    },
    instructionText: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 16,
      marginBottom: spacing.xl,
      ...fonts.regular,
    },
    signOutButton: {
      width: '100%',
      height: 48,
      justifyContent: 'center',
      marginTop: 5,
      backgroundColor: c.inputBg,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    buttonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    buttonText: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.medium,
    },
  });
