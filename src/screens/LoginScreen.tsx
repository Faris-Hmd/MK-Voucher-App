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
import { useTheme } from '../ThemeContext';
import { darkColors, fontSizes } from '../theme';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from '../lib/supabase';
import BrandLogo from '../components/BrandLogo';

GoogleSignin.configure({
  webClientId: '607302972148-9abl48jgvgijte8mpqi0ogbb4623g20a.apps.googleusercontent.com',
});

export default function LoginScreen() {
  const { colors, styles } = useTheme();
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
      style={[styles.container, localStyles.container]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.card, localStyles.loginCard]}>
        <View style={localStyles.headerContainer}>
          <BrandLogo size={54} iconSize={28} />
          <Text style={[localStyles.title, { color: colors.foreground }]}>MIKMAN</Text>
          <Text style={[localStyles.subtitle, { color: colors.textMuted }]}>
            MikroTik Hotspot Management
          </Text>
        </View>

        <View style={[localStyles.divider, { backgroundColor: colors.glassBorder }]} />

        <View style={localStyles.formGroup}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            style={[
              localStyles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.glassBorder,
                color: colors.foreground,
              },
            ]}
          />
          <View style={{ position: 'relative' }}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoComplete="password"
              style={[
                localStyles.input,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.glassBorder,
                  color: colors.foreground,
                  paddingRight: 44,
                },
              ]}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((v) => !v)}
              style={localStyles.eyeBtn}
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
              localStyles.primaryButton,
              (loading || googleLoading) && styles.buttonDisabled,
            ]}
            onPress={handleEmailSignIn}
            disabled={loading || googleLoading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={localStyles.primaryButtonText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={localStyles.orRow}>
          <View style={[localStyles.orLine, { backgroundColor: colors.glassBorder }]} />
          <Text style={[localStyles.orText, { color: colors.textMuted }]}>OR</Text>
          <View style={[localStyles.orLine, { backgroundColor: colors.glassBorder }]} />
        </View>

        <TouchableOpacity
          style={[
            styles.buttonSlate,
            localStyles.googleButton,
            (loading || googleLoading) && styles.buttonDisabled,
          ]}
          onPress={handleGoogleSignIn}
          disabled={loading || googleLoading}
          activeOpacity={0.85}
        >
          {googleLoading ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <View style={localStyles.buttonContent}>
              <Ionicons name="logo-google" size={18} color={colors.white} />
              <Text style={localStyles.buttonText}>Continue with Google</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const localStyles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loginCard: {
    width: '100%',
    maxWidth: 380,
    padding: 24,
    alignItems: 'center',
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  title: {
    fontSize: fontSizes['2xl'],
    letterSpacing: 0.8,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
  },
  subtitle: {
    fontSize: fontSizes.xs,
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 14,
  },
  formGroup: {
    width: '100%',
    gap: 10,
  },
  input: {
    width: '100%',
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: fontSizes.base,
    fontFamily: 'PlusJakartaSans-Regular', includeFontPadding: false,
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    top: 13,
  },
  primaryButton: {
    width: '100%',
    height: 46,
    marginTop: 4,
  },
  primaryButtonText: {
    color: darkColors.white,
    fontSize: fontSizes.md,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginVertical: 16,
    gap: 10,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  orText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    letterSpacing: 0.6,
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
    color: darkColors.white,
    fontSize: fontSizes.base,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
});
