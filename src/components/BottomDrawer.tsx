import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Animated,
  Easing,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';

interface BottomDrawerProps {
  visible: boolean;
  onClose: () => void;
  dismissDisabled?: boolean;
  title: string;
  subtitle?: string;
  /** Optional Ionicons icon shown in a subtle badge beside the title. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Optional action buttons rendered in the header next to the close button. */
  headerRight?: React.ReactNode;
  /** Optional rich content rendered inside the drawer header below title/subtitle. */
  headerContent?: React.ReactNode;
  /** Fixed fraction of viewport height (default 0.72) so drawer never resizes with content count. */
  heightRatio?: number;
  /** Optional non-scrolling content pinned below the header (e.g. search bar). */
  topContent?: React.ReactNode;
  /** Thumb-reachable footer pinned to the bottom of the drawer. */
  footer?: React.ReactNode;
  /** Wrap children in a flex:1 ScrollView (default true). */
  scrollable?: boolean;
  children: React.ReactNode;
}

export default function BottomDrawer({
  visible,
  onClose,
  dismissDisabled = false,
  title,
  subtitle,
  icon,
  headerRight,
  headerContent,
  heightRatio = 0.72,
  topContent,
  footer,
  scrollable = true,
  children,
}: BottomDrawerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const maxAvailable = Math.max(320, windowHeight - insets.top - 16);
  const sheetHeight = Math.min(Math.round(windowHeight * heightRatio), maxAvailable);

  const [rendered, setRendered] = useState(visible);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(sheetHeight)).current;
  const sheetHeightRef = useRef(sheetHeight);
  sheetHeightRef.current = sheetHeight;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      backdropOpacity.stopAnimation();
      translateY.stopAnimation();
      backdropOpacity.setValue(0);
      translateY.setValue(sheetHeightRef.current);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered) {
      Keyboard.dismiss();
      backdropOpacity.stopAnimation();
      translateY.stopAnimation();

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: sheetHeightRef.current,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setRendered(false);
        }
      });
    }
  }, [visible, rendered, backdropOpacity, translateY]);

  const handleClose = () => {
    if (!dismissDisabled) {
      Keyboard.dismiss();
      onClose();
    }
  };

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={local.root}>
        {/* Full-screen tappable backdrop behind the sheet */}
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={dismissDisabled}
          onPress={handleClose}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colors.modalOverlay,
                opacity: backdropOpacity,
              },
            ]}
          />
        </Pressable>

        {/* Sheet container */}
        <KeyboardAvoidingView
          style={local.sheetContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[
              local.sheet,
              {
                height: sheetHeight,
                backgroundColor: colors.modalBg,
                borderColor: colors.glassBorder,
                transform: [{ translateY }],
              },
            ]}
          >
            {/* Drag handle pill */}
            <View style={local.handleWrap}>
              <View style={[local.handle, { backgroundColor: colors.glassBorder }]} />
            </View>

            {/* Header */}
            <View style={[local.headerWrap, { borderBottomColor: colors.glassBorder }]}>
              <View style={local.header}>
                <View style={local.headerLeft}>
                  {icon ? (
                    <View
                      style={[
                        local.headerIconBox,
                        {
                          backgroundColor: colors.primaryBgSubtle,
                          borderColor: colors.primaryBorderSubtle,
                        },
                      ]}
                    >
                      <Ionicons name={icon} size={16} color={colors.primaryText} />
                    </View>
                  ) : null}
                  <View style={local.headerTitles}>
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
                <View style={local.headerRightRow}>
                  {headerRight}
                  <TouchableOpacity
                    disabled={dismissDisabled}
                    onPress={handleClose}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={[
                      local.closeIconBtn,
                      {
                        backgroundColor: colors.secondary,
                        borderColor: colors.glassBorder,
                        opacity: dismissDisabled ? 0.45 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              </View>
              {headerContent ? <View style={local.headerContent}>{headerContent}</View> : null}
            </View>

            {/* Optional pinned top bar (e.g. search input) */}
            {topContent ? <View style={local.topContent}>{topContent}</View> : null}

            {/* Fixed-flex body */}
            {scrollable ? (
              <ScrollView
                style={local.body}
                contentContainerStyle={local.bodyContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[local.body, local.bodyNonScroll]}>{children}</View>
            )}

            {/* Thumb-reachable bottom footer */}
            {footer ? (
              <View
                style={[
                  local.footer,
                  {
                    borderTopColor: colors.glassBorder,
                    backgroundColor: colors.modalBg,
                    paddingBottom: Math.max(insets.bottom, 16) + 6,
                  },
                ]}
              >
                {footer}
              </View>
            ) : (
              <View style={{ height: Math.max(insets.bottom, 16) }} />
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  root: {
    flex: 1,
  },
  sheetContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  headerWrap: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerContent: {
    marginTop: 10,
  },
  headerTitles: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: fontSizes.lg,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
  },
  subtitle: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
    marginTop: 2,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
  },
  bodyNonScroll: {
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  footer: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
});
