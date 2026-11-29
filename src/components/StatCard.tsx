import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';

interface StatCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  iconColor?: string;
  valueColor?: string;
  active?: boolean;
  onPress?: () => void;
}

export default function StatCard({
  icon,
  label,
  value,
  iconColor,
  valueColor,
  active,
  onPress,
}: StatCardProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);

  const content = (
    <View style={[s.card, active && s.cardActive]}>
      <View style={s.iconBox}>
        <Ionicons name={icon} size={14} color={iconColor || colors.foreground} />
      </View>
      <View style={s.info}>
        <Text style={s.label} numberOfLines={1}>
          {label}
        </Text>
        <Text
          style={valueColor ? [s.value, { color: valueColor }] : s.value}
          numberOfLines={1}
        >
          {value}
        </Text>
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.75} style={s.touchable}>
        {content}
      </TouchableOpacity>
    );
  }

  return <View style={s.touchable}>{content}</View>;
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    touchable: {
      flex: 1,
      minWidth: '45%',
    },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      minHeight: 50,
    },
    cardActive: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    iconBox: {
      width: 28,
      height: 28,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    info: {
      flex: 1,
      minWidth: 0,
    },
    label: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    value: {
      fontSize: fontSizes.md,
      color: c.foreground,
      marginTop: 1,
      ...fonts.bold,
    },
  });
