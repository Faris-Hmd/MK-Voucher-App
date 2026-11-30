import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from '../lib/supabase';
import BrandLogo from '../components/BrandLogo';

const GOOGLE_LOGO = require('../../assets/google-logo.png');

GoogleSignin.configure({
  webClientId: '607302972148-9abl48jgvgijte8mpqi0ogbb4623g20a.apps.googleusercontent.com',
});

export default function LoginScreen() {
  const { mode, colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const isDark = mode === 'dark';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleEmailSignIn = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      Alert.alert('Missing Credentials', 'Please enter both email and password.');
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error) throw error;
    } catch (error: any) {
      Alert.alert(
        'Sign In Failed',
        error?.message || 'Invalid email or password. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setGoogleLoading(true);
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

      const signInResult = await GoogleSignin.signIn();
      if (signInResult.type !== 'success') {
        throw new Error('Google Sign-In was cancelled or failed.');
      }

      const idToken = signInResult.data.idToken;
      if (!idToken) {
        throw new Error('Google Sign-In failed: No ID Token retrieved.');
      }

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });
      if (error) throw error;

      const googlePhoto = signInResult.data.user?.photo;
      const googleName = signInResult.data.user?.name;
      const existingMeta = (data.user?.user_metadata || {}) as Record<string, any>;
      const metaPatch: Record<string, string> = {};
      if (googlePhoto && !existingMeta.avatar_url && !existingMeta.picture) {
        metaPatch.avatar_url = googlePhoto;
      }
      if (googleName && !existingMeta.full_name && !existingMeta.name) {
        metaPatch.full_name = googleName;
      }
      if (Object.keys(metaPatch).length > 0) {
        await supabase.auth.updateUser({ data: metaPatch }).catch(() => {});
      }
    } catch (error: any) {
      console.error('Google Sign-In Error:', error);
      Alert.alert(
        'Authentication Error',
        error?.message || 'Something went wrong during Google Sign-In. Please try again.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, s.container]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={s.loginContent}>
        <View style={s.headerContainer}>
          <BrandLogo size={58} iconSize={30} />
          <Text style={s.title}>MIKMAN</Text>
          <Text style={s.subtitle}>MikroTik Hotspot Management</Text>
        </View>

        <View style={s.formGroup}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            style={[s.input, !isDark && s.inputLight]}
          />
          <View style={s.passwordWrap}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoComplete="password"
              style={[s.input, !isDark && s.inputLight, s.passwordInput]}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((v) => !v)}
              style={s.eyeBtn}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[
              styles.button,
              s.primaryButton,
              (loading || googleLoading) && styles.buttonDisabled,
            ]}
            onPress={handleEmailSignIn}
            disabled={loading || googleLoading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={s.primaryButtonText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={s.orRow}>
          <View style={s.orLine} />
          <Text style={s.orText}>OR</Text>
          <View style={s.orLine} />
        </View>

        <TouchableOpacity
          style={[
            s.googleButton,
            isDark ? s.googleButtonDark : s.googleButtonLight,
            (loading || googleLoading) && styles.buttonDisabled,
          ]}
          onPress={handleGoogleSignIn}
          disabled={loading || googleLoading}
          activeOpacity={0.85}
        >
          {googleLoading ? (
            <ActivityIndicator color="#4285F4" />
          ) : (
            <View style={s.buttonContent}>
              <Image source={GOOGLE_LOGO} style={s.googleIcon} resizeMode="contain" />
              <Text style={[s.googleButtonText, isDark ? s.googleButtonTextDark : s.googleButtonTextLight]}>
                Continue with Google
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    container: {
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing['2xl'],
    },
    loginContent: {
      width: '100%',
      maxWidth: 360,
      alignItems: 'center',
    },
    headerContainer: {
      alignItems: 'center',
      marginBottom: spacing['3xl'],
      gap: spacing.sm,
    },
    title: {
      fontSize: fontSizes['2xl'],
      color: c.foreground,
      letterSpacing: 0.8,
      ...fonts.extrabold,
    },
    subtitle: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.medium,
    },
    formGroup: {
      width: '100%',
      gap: 12,
    },
    passwordWrap: {
      position: 'relative',
    },
    input: {
      width: '100%',
      height: 48,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      color: c.foreground,
      paddingHorizontal: 14,
      fontSize: fontSizes.base,
      ...fonts.regular,
    },
    inputLight: {
      backgroundColor: c.white,
      borderColor: '#d8dee6',
    },
    passwordInput: {
      paddingRight: 44,
    },
    eyeBtn: {
      position: 'absolute',
      right: spacing.md,
      top: 14,
    },
    primaryButton: {
      width: '100%',
      height: 48,
      borderRadius: radii.xl,
      marginTop: spacing.xs,
    },
    primaryButtonText: {
      color: c.white,
      fontSize: fontSizes.md,
      ...fonts.bold,
    },
    orRow: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      marginVertical: spacing.xl,
      gap: 10,
    },
    orLine: {
      flex: 1,
      height: 1,
      backgroundColor: c.glassBorder,
    },
    orText: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      letterSpacing: 0.6,
      ...fonts.bold,
    },
    googleButton: {
      width: '100%',
      height: 48,
      borderRadius: radii.xl,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    googleButtonLight: {
      backgroundColor: '#ffffff',
      borderColor: '#dadce0',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 3,
      elevation: 1,
    },
    googleButtonDark: {
      backgroundColor: '#131314',
      borderColor: '#8e918f',
    },
    buttonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    googleIcon: {
      width: 20,
      height: 20,
    },
    googleButtonText: {
      fontSize: fontSizes.base,
      ...fonts.semibold,
    },
    googleButtonTextLight: {
      color: '#1f1f1f',
    },
    googleButtonTextDark: {
      color: '#e3e3e3',
    },
  });
