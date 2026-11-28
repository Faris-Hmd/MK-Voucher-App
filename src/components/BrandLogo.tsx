import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';

const ZAP_ICON = require('../../assets/zap-icon.png');

interface BrandLogoProps {
  size?: number;
  iconSize?: number;
  showText?: boolean;
  textTitle?: string;
  subtitle?: string;
}

export default function BrandLogo({
  size = 36,
  iconSize = 20,
  showText = false,
  textTitle = 'MIKMAN',
  subtitle,
}: BrandLogoProps) {
  const { colors } = useTheme();
  const radius = size <= 32 ? 9 : size <= 36 ? 10 : 16;

  return (
    <View style={local.row}>
      <View
        style={[
          local.badge,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: colors.primary,
          },
        ]}
      >
        <Image
          source={ZAP_ICON}
          style={{ width: iconSize, height: iconSize }}
          resizeMode="contain"
        />
      </View>
      {showText && (
        <View style={local.textCol}>
          <Text style={[local.title, { color: colors.foreground }]} numberOfLines={1}>
            {textTitle}
          </Text>
          {subtitle ? (
            <Text style={[local.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    justifyContent: 'center',
  },
  title: {
    fontSize: fontSizes.md,
    letterSpacing: -0.3,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    lineHeight: 18,
  },
  subtitle: {
    fontSize: fontSizes['3xs'],
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
    lineHeight: 13,
  },
});
