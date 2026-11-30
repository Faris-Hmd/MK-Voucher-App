import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fonts } from '../theme';

interface UserAvatarProps {
  uri?: string | null;
  size: number;
  initial?: string;
  fallbackIcon?: keyof typeof Ionicons.glyphMap;
  fallbackIconSize?: number;
  fontSize?: number;
  borderColor?: string;
  borderWidth?: number;
}

export default function UserAvatar({
  uri,
  size,
  initial,
  fallbackIcon,
  fallbackIconSize,
  fontSize,
  borderColor,
  borderWidth = 0,
}: UserAvatarProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState(false);

  const cleanUri = typeof uri === 'string' ? uri.trim() : '';

  useEffect(() => {
    setFailed(false);
  }, [cleanUri]);

  const radius = size / 2;
  const innerSize = Math.max(0, size - borderWidth * 2);
  const letter = (initial?.trim() || 'U').charAt(0).toUpperCase();

  return (
    <View
      style={[
        s.container,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderWidth,
          borderColor: borderWidth > 0 ? borderColor || colors.primaryBorderSubtle : 'transparent',
        },
      ]}
    >
      {cleanUri && !failed ? (
        <Image
          source={{ uri: cleanUri }}
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
          }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : fallbackIcon ? (
        <Ionicons
          name={fallbackIcon}
          size={fallbackIconSize ?? Math.round(size * 0.5)}
          color={colors.primary}
        />
      ) : (
        <Text
          style={[
            s.letter,
            { fontSize: fontSize ?? Math.round(size * 0.44) },
          ]}
        >
          {letter}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    container: {
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    letter: {
      color: c.primaryText,
      ...fonts.extrabold,
    },
  });
