import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';

interface PageHeaderCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
}

export default function PageHeaderCard({
  icon,
  title,
  subtitle,
  rightElement,
}: PageHeaderCardProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);

  return (
    <View style={s.card}>
      <View style={s.left}>
        <View style={s.iconBox}>
          <Ionicons name={icon} size={15} color={colors.foreground} />
        </View>
        <View style={s.titles}>
          <Text style={s.title} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={s.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {rightElement ? <View style={s.right}>{rightElement}</View> : null}
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      marginBottom: spacing.md,
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      minWidth: 0,
    },
    iconBox: {
      width: 30,
      height: 30,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titles: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: fontSizes.md,
      color: c.foreground,
      letterSpacing: -0.2,
      ...fonts.extrabold,
    },
    subtitle: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: 1,
      ...fonts.medium,
    },
    right: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
  });
