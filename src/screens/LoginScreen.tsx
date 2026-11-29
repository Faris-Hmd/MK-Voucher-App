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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from '../lib/supabase';
import BrandLogo from '../components/BrandLogo';

GoogleSignin.configure({
  webClientId: '607302972148-9abl48jgvgijte8mpqi0ogbb4623g20a.apps.googleusercontent.com',
});

export default function LoginScreen() {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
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

      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });
      if (error) throw error;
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
      <View style={[styles.card, s.loginCard]}>
        <View style={s.headerContainer}>
          <BrandLogo size={54} iconSize={28} />
          <Text style={s.title}>MIKMAN</Text>
          <Text style={s.subtitle}>MikroTik Hotspot Management</Text>
        </View>

        <View style={s.divider} />

        <View style={s.formGroup}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            style={s.input}
          />
          <View style={s.passwordWrap}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoComplete="password"
              style={[s.input, s.passwordInput]}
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
            styles.buttonSlate,
            s.googleButton,
            (loading || googleLoading) && styles.buttonDisabled,
          ]}
          onPress={handleGoogleSignIn}
          disabled={loading || googleLoading}
          activeOpacity={0.85}
        >
          {googleLoading ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <View style={s.buttonContent}>
              <Ionicons name="logo-google" size={18} color={colors.white} />
              <Text style={s.buttonText}>Continue with Google</Text>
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
      padding: spacing.xl,
    },
    loginCard: {
      width: '100%',
      maxWidth: 380,
      padding: spacing['2xl'],
      alignItems: 'center',
    },
    headerContainer: {
      alignItems: 'center',
      marginBottom: 14,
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
    divider: {
      height: 1,
      width: '100%',
      backgroundColor: c.glassBorder,
      marginVertical: 14,
    },
    formGroup: {
      width: '100%',
      gap: 10,
    },
    passwordWrap: {
      position: 'relative',
    },
    input: {
      width: '100%',
      height: 46,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      color: c.foreground,
      paddingHorizontal: 14,
      fontSize: fontSizes.base,
      ...fonts.regular,
    },
    passwordInput: {
      paddingRight: 44,
    },
    eyeBtn: {
      position: 'absolute',
      right: spacing.md,
      top: 13,
    },
    primaryButton: {
      width: '100%',
      height: 46,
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
      marginVertical: spacing.lg,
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
      height: 46,
    },
    buttonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    buttonText: {
      color: c.white,
      fontSize: fontSizes.base,
      ...fonts.bold,
    },
  });
