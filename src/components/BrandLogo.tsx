import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts } from '../theme';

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
  const s = useThemedStyles(makeStyles);
  const radius = size <= 32 ? 9 : size <= 36 ? 10 : 16;

  return (
    <View style={s.row}>
      <View style={[s.badge, { width: size, height: size, borderRadius: radius }]}>
        <Image
          source={ZAP_ICON}
          style={{ width: iconSize, height: iconSize }}
          resizeMode="contain"
        />
      </View>
      {showText && (
        <View style={s.textCol}>
          <Text style={s.title} numberOfLines={1}>
            {textTitle}
          </Text>
          {subtitle ? (
            <Text style={s.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    badge: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.primary,
    },
    textCol: {
      justifyContent: 'center',
    },
    title: {
      fontSize: fontSizes.md,
      letterSpacing: -0.3,
      color: c.foreground,
      lineHeight: 18,
      ...fonts.extrabold,
    },
    subtitle: {
      fontSize: fontSizes['3xs'],
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      color: c.textMuted,
      lineHeight: 13,
      ...fonts.semibold,
    },
  });
