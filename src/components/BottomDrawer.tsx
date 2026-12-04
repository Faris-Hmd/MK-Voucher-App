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
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';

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
  const s = useThemedStyles(makeStyles);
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
    if (visible && !rendered) {
      setRendered(true);
    }
  }, [visible, rendered]);

  useEffect(() => {
    if (visible && rendered) {
      backdropOpacity.stopAnimation();
      translateY.stopAnimation();
      backdropOpacity.setValue(0);
      translateY.setValue(sheetHeightRef.current);

      const anim = Animated.parallel([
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
      ]);
      anim.start();
      return () => anim.stop();
    } else if (!visible && rendered) {
      Keyboard.dismiss();
      backdropOpacity.stopAnimation();
      translateY.stopAnimation();

      const anim = Animated.parallel([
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
      ]);
      anim.start(({ finished }) => {
        if (finished) {
          setRendered(false);
        }
      });
      return () => anim.stop();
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
      <View style={s.root}>
        {/* Full-screen tappable backdrop behind the sheet */}
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={dismissDisabled}
          onPress={handleClose}
        >
          <Animated.View style={[s.backdrop, { opacity: backdropOpacity }]} />
        </Pressable>

        {/* Sheet container */}
        <KeyboardAvoidingView
          style={s.sheetContainer}
          behavior="padding"
          pointerEvents="box-none"
        >
          <Animated.View
            style={[s.sheet, { height: sheetHeight, transform: [{ translateY }] }]}
          >
            {/* Drag handle pill */}
            <View style={s.handleWrap}>
              <View style={s.handle} />
            </View>

            {/* Header */}
            <View style={s.headerWrap}>
              <View style={s.header}>
                <View style={s.headerLeft}>
                  {icon ? (
                    <View style={s.headerIconBox}>
                      <Ionicons name={icon} size={16} color={colors.primaryText} />
                    </View>
                  ) : null}
                  <View style={s.headerTitles}>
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
                <View style={s.headerRightRow}>
                  {headerRight}
                  <TouchableOpacity
                    disabled={dismissDisabled}
                    onPress={handleClose}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={[s.closeIconBtn, dismissDisabled && s.closeIconBtnDisabled]}
                  >
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              </View>
              {headerContent ? <View style={s.headerContent}>{headerContent}</View> : null}
            </View>

            {/* Optional pinned top bar (e.g. search input) */}
            {topContent ? <View style={s.topContent}>{topContent}</View> : null}

            {/* Fixed-flex body */}
            {scrollable ? (
              <ScrollView
                style={s.body}
                contentContainerStyle={s.bodyContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[s.body, s.bodyNonScroll]}>{children}</View>
            )}

            {/* Thumb-reachable bottom footer */}
            {footer ? (
              <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) + 6 }]}>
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

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    root: {
      flex: 1,
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: c.modalOverlay,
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
      borderColor: c.glassBorder,
      backgroundColor: c.modalBg,
      overflow: 'hidden',
    },
    handleWrap: {
      alignItems: 'center',
      paddingTop: 10,
      paddingBottom: spacing.xs,
    },
    handle: {
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.glassBorder,
    },
    headerWrap: {
      paddingHorizontal: 18,
      paddingTop: 6,
      paddingBottom: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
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
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.primaryBorderSubtle,
      backgroundColor: c.primaryBgSubtle,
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
      color: c.foreground,
      ...fonts.extrabold,
    },
    subtitle: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.medium,
    },
    closeIconBtn: {
      width: 32,
      height: 32,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIconBtnDisabled: {
      opacity: 0.45,
    },
    topContent: {
      paddingHorizontal: 18,
      paddingTop: spacing.md,
    },
    body: {
      flex: 1,
    },
    bodyContent: {
      paddingHorizontal: 18,
      paddingTop: spacing.md,
      paddingBottom: spacing.lg,
    },
    bodyNonScroll: {
      paddingHorizontal: 18,
      paddingTop: spacing.md,
    },
    footer: {
      paddingHorizontal: 18,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.glassBorder,
      backgroundColor: c.modalBg,
      gap: spacing.sm,
    },
  });
