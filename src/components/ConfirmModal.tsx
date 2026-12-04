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
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';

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
  const s = useThemedStyles(makeStyles);
  const [rendered, setRendered] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (visible && !rendered) {
      setRendered(true);
    }
  }, [visible, rendered]);

  useEffect(() => {
    if (visible && rendered) {
      opacity.stopAnimation();
      scale.stopAnimation();
      opacity.setValue(0);
      scale.setValue(0.94);

      const anim = Animated.parallel([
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
      ]);
      anim.start();
      return () => anim.stop();
    } else if (!visible && rendered) {
      opacity.stopAnimation();
      scale.stopAnimation();
      const anim = Animated.parallel([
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
      ]);
      anim.start(({ finished }) => {
        if (finished) setRendered(false);
      });
      return () => anim.stop();
    }
  }, [visible, rendered, opacity, scale]);

  if (!rendered) return null;

  const iconBadgeVariant =
    variant === 'danger'
      ? s.iconBadgeDanger
      : variant === 'warning'
      ? s.iconBadgeWarning
      : s.iconBadgePrimary;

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
      ? [styles.button, s.buttonWarning]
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
      <View style={s.root}>
        <Pressable style={StyleSheet.absoluteFill} disabled={busy} onPress={handleClose}>
          <Animated.View style={[s.backdrop, { opacity }]} />
        </Pressable>

        <Animated.View style={[s.card, { opacity, transform: [{ scale }] }]}>
          <View style={[s.iconBadge, iconBadgeVariant]}>
            <Ionicons name={resolvedIcon} size={22} color={iconColor} />
          </View>

          <Text style={s.title}>{title}</Text>
          <Text style={s.message}>{message}</Text>

          <View style={s.actionsRow}>
            <TouchableOpacity
              activeOpacity={0.78}
              disabled={busy}
              onPress={handleClose}
              style={[s.cancelBtn, busy && styles.buttonDisabled]}
            >
              <Text style={s.cancelText}>{cancelLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={busy}
              onPress={onConfirm}
              style={[confirmBtnStyle, s.confirmBtn, busy && styles.buttonDisabled]}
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

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing['2xl'],
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: c.modalOverlay,
    },
    card: {
      width: '100%',
      maxWidth: 340,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.modalBg,
      padding: spacing.xl,
      alignItems: 'center',
    },
    iconBadge: {
      width: 48,
      height: 48,
      borderRadius: radii['2xl'],
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    iconBadgeDanger: {
      backgroundColor: c.dangerBgSubtle,
      borderColor: c.dangerBorderSubtle,
    },
    iconBadgeWarning: {
      backgroundColor: c.warningBgSubtle,
      borderColor: c.warningBorderSubtle,
    },
    iconBadgePrimary: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    title: {
      fontSize: fontSizes.lg,
      color: c.foreground,
      textAlign: 'center',
      marginBottom: 6,
      ...fonts.bold,
    },
    message: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      marginBottom: spacing.xl,
      ...fonts.regular,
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
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
    },
    cancelText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.semibold,
    },
    confirmBtn: {
      flex: 1,
      minHeight: 44,
    },
    buttonWarning: {
      backgroundColor: c.warning,
    },
  });
