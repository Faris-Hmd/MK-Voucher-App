import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';

export type ConfirmVariant = 'danger' | 'warning' | 'primary';

interface ConfirmModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  busy?: boolean;
}

export default function ConfirmModal({
  visible,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  icon,
  busy = false,
}: ConfirmModalProps) {
  const { colors, styles } = useTheme();
  const [rendered, setRendered] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      opacity.stopAnimation();
      scale.stopAnimation();
      opacity.setValue(0);
      scale.setValue(0.94);

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered) {
      opacity.stopAnimation();
      scale.stopAnimation();
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.94,
          duration: 150,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [visible, rendered, opacity, scale]);

  if (!rendered) return null;

  const iconBg =
    variant === 'danger'
      ? colors.dangerBgSubtle
      : variant === 'warning'
      ? colors.warningBgSubtle
      : colors.primaryBgSubtle;
  const iconBorder =
    variant === 'danger'
      ? colors.dangerBorderSubtle
      : variant === 'warning'
      ? colors.warningBorderSubtle
      : colors.primaryBorderSubtle;
  const iconColor =
    variant === 'danger'
      ? colors.dangerText
      : variant === 'warning'
      ? colors.warningText
      : colors.primaryText;

  const resolvedIcon: keyof typeof Ionicons.glyphMap =
    icon ||
    (variant === 'danger'
      ? 'warning-outline'
      : variant === 'warning'
      ? 'sparkles-outline'
      : 'information-circle-outline');

  const confirmBtnStyle =
    variant === 'danger'
      ? styles.buttonDanger
      : variant === 'warning'
      ? [styles.button, { backgroundColor: colors.warning }]
      : styles.button;

  const handleClose = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={local.root}>
        <Pressable style={StyleSheet.absoluteFill} disabled={busy} onPress={handleClose}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: colors.modalOverlay, opacity },
            ]}
          />
        </Pressable>

        <Animated.View
          style={[
            local.card,
            {
              backgroundColor: colors.modalBg,
              borderColor: colors.glassBorder,
              opacity,
              transform: [{ scale }],
            },
          ]}
        >
          <View style={[local.iconBadge, { backgroundColor: iconBg, borderColor: iconBorder }]}>
            <Ionicons name={resolvedIcon} size={22} color={iconColor} />
          </View>

          <Text style={[local.title, { color: colors.foreground }]}>{title}</Text>
          <Text style={[local.message, { color: colors.textMuted }]}>{message}</Text>

          <View style={local.actionsRow}>
            <TouchableOpacity
              activeOpacity={0.78}
              disabled={busy}
              onPress={handleClose}
              style={[
                local.cancelBtn,
                {
                  backgroundColor: colors.secondary,
                  borderColor: colors.glassBorder,
                },
                busy && styles.buttonDisabled,
              ]}
            >
              <Text style={[local.cancelText, { color: colors.foreground }]}>{cancelLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={busy}
              onPress={onConfirm}
              style={[confirmBtnStyle, local.confirmBtn, busy && styles.buttonDisabled]}
            >
              {busy ? (
                <>
                  <ActivityIndicator size="small" color={colors.white} />
                  <Text style={styles.buttonText}>{confirmLabel}...</Text>
                </>
              ) : (
                <Text style={styles.buttonText}>{confirmLabel}</Text>
              )}
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: fontSizes.lg,
    fontFamily: 'PlusJakartaSans-Bold',
    includeFontPadding: false,
    textAlign: 'center',
    marginBottom: 6,
  },
  message: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Regular',
    includeFontPadding: false,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  cancelText: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-SemiBold',
    includeFontPadding: false,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 44,
  },
});
