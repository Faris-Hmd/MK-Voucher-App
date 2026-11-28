import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { darkColors, fontSizes } from '../theme';
import { supabase } from '../lib/supabase';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

interface PendingScreenProps {
  email: string | null;
  isExpired?: boolean;
}

export default function PendingScreen({ email, isExpired = false }: PendingScreenProps) {
  const { colors, styles } = useTheme();
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    try {
      setLoading(true);
      await GoogleSignin.signOut().catch(() => {});
      await supabase.auth.signOut();
    } catch (error: any) {
      console.error('Sign Out Error:', error);
      Alert.alert('Error', 'Failed to sign out. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const statusColor = isExpired ? colors.danger : colors.warning;
  const statusIcon = isExpired ? 'alert-circle-outline' : 'time-outline';
  const statusBg = isExpired ? colors.dangerBgSubtle : colors.warningBgSubtle;
  const statusBorder = isExpired ? colors.dangerBorderSubtle : colors.warningBorderSubtle;

  return (
    <View style={[styles.container, localStyles.container]}>
      <View style={[styles.card, localStyles.pendingCard]}>
        <View style={localStyles.headerContainer}>
          <View style={[localStyles.iconWrapper, { backgroundColor: statusBg, borderColor: statusBorder }]}>
            <Ionicons name={statusIcon} size={32} color={statusColor} />
          </View>
          <Text style={[localStyles.title, { color: colors.foreground }]}>Access Restricted</Text>
          <Text style={[localStyles.subtitle, { color: statusColor }]}>
            {isExpired ? 'Subscription Expired' : 'Pending Approval'}
          </Text>
        </View>

        <View style={[localStyles.divider, { backgroundColor: colors.glassBorder }]} />

        <Text style={[localStyles.infoText, { color: colors.textMuted }]}>
          {isExpired
            ? 'Your account access has expired. Please contact the administrator to renew your access to the router management tools.'
            : 'Your Google account is registered but requires admin approval before you can access the router management tools.'}
        </Text>

        <View style={[localStyles.emailBadge, { backgroundColor: colors.secondary, borderColor: colors.glassBorder }]}>
          <Ionicons name="mail-outline" size={14} color={colors.primary} />
          <Text style={[localStyles.emailText, { color: colors.foreground }]} numberOfLines={1}>
            {email || 'No email address'}
          </Text>
        </View>

        <Text style={[localStyles.instructionText, { color: colors.textMuted }]}>
          {isExpired
            ? 'Once your subscription is renewed by the administrator, the screen will unlock automatically.'
            : 'Please share your email with the administrator to request access. The screen will unlock once approved.'}
        </Text>

        <TouchableOpacity
          style={[
            styles.button,
            localStyles.signOutButton,
            { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.glassBorder },
            loading && styles.buttonDisabled
          ]}
          onPress={handleSignOut}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color={colors.foreground} />
          ) : (
            <View style={localStyles.buttonContent}>
              <Ionicons name="log-out-outline" size={18} color={colors.foreground} />
              <Text style={[localStyles.buttonText, { color: colors.foreground }]}>
                Sign Out / Use Other Account
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const localStyles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pendingCard: {
    width: '100%',
    maxWidth: 360,
    padding: 24,
    alignItems: 'center',
    shadowColor: darkColors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 3,
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: fontSizes['2xl'],
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontSizes.xs,
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    marginTop: 4,
    letterSpacing: 0.5,
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 12,
  },
  infoText: {
    fontSize: fontSizes.sm,
    textAlign: 'center',
    lineHeight: 18,
    marginVertical: 12,
  },
  emailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginVertical: 8,
    maxWidth: '100%',
  },
  emailText: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  instructionText: {
    fontSize: fontSizes['2xs'],
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 20,
  },
  signOutButton: {
    width: '100%',
    height: 48,
    justifyContent: 'center',
    marginTop: 5,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    fontSize: fontSizes.base,
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
});
