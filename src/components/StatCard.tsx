import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';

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

  const content = (
    <View
      style={[
        local.card,
        {
          backgroundColor: active ? colors.primaryBgSubtle : colors.cardBg,
          borderColor: active ? colors.primaryBorderSubtle : colors.glassBorder,
        },
      ]}
    >
      <View
        style={[
          local.iconBox,
          {
            backgroundColor: colors.secondary,
            borderColor: colors.glassBorder,
          },
        ]}
      >
        <Ionicons name={icon} size={14} color={iconColor || colors.foreground} />
      </View>
      <View style={local.info}>
        <Text style={[local.label, { color: colors.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
        <Text
          style={[local.value, { color: valueColor || colors.foreground }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.75} style={local.touchable}>
        {content}
      </TouchableOpacity>
    );
  }

  return <View style={local.touchable}>{content}</View>;
}

const local = StyleSheet.create({
  touchable: {
    flex: 1,
    minWidth: '45%',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 50,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  value: {
    fontSize: fontSizes.md,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    marginTop: 1,
  },
});
