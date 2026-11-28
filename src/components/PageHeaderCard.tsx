import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';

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

  return (
    <View
      style={[
        local.card,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.glassBorder,
        },
      ]}
    >
      <View style={local.left}>
        <View
          style={[
            local.iconBox,
            {
              backgroundColor: colors.secondary,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <Ionicons name={icon} size={15} color={colors.foreground} />
        </View>
        <View style={local.titles}>
          <Text style={[local.title, { color: colors.foreground }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[local.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {rightElement ? <View style={local.right}>{rightElement}</View> : null}
    </View>
  );
}

const local = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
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
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: fontSizes.md,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    marginTop: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
