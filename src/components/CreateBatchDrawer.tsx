import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { ProfileItem } from '../api';
import BottomDrawer from './BottomDrawer';

export interface CreateBatchPayload {
  profile: string;
  count: number;
  userLength: number;
  comment?: string;
}

interface CreateBatchDrawerProps {
  visible: boolean;
  onClose: () => void;
  profiles: ProfileItem[];
  onCreateBatch: (payload: CreateBatchPayload, onProgress: (pct: number) => void) => Promise<void>;
}

const QUANTITY_PRESETS = [50, 100, 250, 500, 1000, 2000];
const CODE_LENGTHS = [4, 5, 6, 7, 8];

export default function CreateBatchDrawer({
  visible,
  onClose,
  profiles,
  onCreateBatch,
}: CreateBatchDrawerProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);

  const [createProfile, setCreateProfile] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [countInput, setCountInput] = useState('100');
  const [length, setLength] = useState<number>(6);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobProgress, setJobProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setErrorMsg(null);
      setSuccessMsg(null);
      setJobProgress(null);
      setProfileMenuOpen(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    if (profiles.length === 0) {
      setCreateProfile('');
      return;
    }
    const stillValid = profiles.some((p) => (p.name || p.id || '') === createProfile);
    if (!stillValid) {
      setCreateProfile(profiles[0].name || profiles[0].id || '');
    }
  }, [visible, profiles, createProfile]);

  const count = useMemo(() => {
    const parsed = parseInt(countInput, 10);
    if (isNaN(parsed) || parsed < 1) return 1;
    if (parsed > 5000) return 5000;
    return parsed;
  }, [countInput]);

  const handleGenerate = async () => {
    if (!createProfile) {
      setErrorMsg('Please select a profile first.');
      return;
    }
    const rawParsed = parseInt(countInput, 10);
    if (isNaN(rawParsed) || rawParsed < 1 || rawParsed > 5000) {
      setErrorMsg('Enter a quantity between 1 and 5,000.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setJobProgress(10);

    try {
      await onCreateBatch(
        {
          profile: createProfile,
          count,
          userLength: length,
          comment: comment.trim() || undefined,
        },
        (pct) => setJobProgress(pct)
      );

      setJobProgress(100);
      setSuccessMsg(`Generated ${count} vouchers for "${createProfile}".`);
      setComment('');

      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        setIsSubmitting(false);
        setJobProgress(null);
        onClose();
      }, 500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not generate vouchers.');
      setIsSubmitting(false);
      setJobProgress(null);
    }
  };

  return (
    <BottomDrawer
      visible={visible}
      onClose={onClose}
      dismissDisabled={isSubmitting}
      icon="sparkles-outline"
      title="Generate Voucher Batch"
      heightRatio={0.74}
      footer={
        <View style={s.footerCol}>
          {jobProgress !== null ? (
            <View style={s.progressWrap}>
              <View style={s.progressTrack}>
                <View style={[s.progressFill, { width: `${jobProgress}%` }]} />
              </View>
              <Text style={s.progressText}>{jobProgress}% Generating...</Text>
            </View>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={isSubmitting || !createProfile}
            onPress={handleGenerate}
            style={[
              styles.button,
              s.submitBtn,
              (isSubmitting || !createProfile) && styles.buttonDisabled,
            ]}
          >
            {isSubmitting ? (
              <>
                <ActivityIndicator size="small" color={colors.white} />
                <Text style={styles.buttonText}>Generating...</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles-outline" size={16} color={colors.white} />
                <Text style={styles.buttonText}>Generate Vouchers</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      }
    >
      {errorMsg ? (
        <View style={[s.banner, s.bannerDanger]}>
          <Ionicons name="alert-circle-outline" size={15} color={colors.dangerText} />
          <Text style={[s.bannerText, s.bannerTextDanger]}>{errorMsg}</Text>
        </View>
      ) : null}

      {successMsg ? (
        <View style={[s.banner, s.bannerSuccess]}>
          <Ionicons name="checkmark-circle-outline" size={15} color={colors.successText} />
          <Text style={[s.bannerText, s.bannerTextSuccess]}>{successMsg}</Text>
        </View>
      ) : null}

      {/* 1. Profile Selector Dropdown */}
      <View style={s.fieldGroup}>
        <Text style={s.fieldLabel}>Profile</Text>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => setProfileMenuOpen((prev) => !prev)}
          style={[s.selectBtn, profileMenuOpen && s.selectBtnOpen]}
        >
          <View style={s.selectLeft}>
            <Ionicons name="layers-outline" size={15} color={colors.primaryText} />
            <Text style={[s.selectText, !createProfile && s.selectPlaceholder]} numberOfLines={1}>
              {createProfile || 'Select profile...'}
            </Text>
          </View>
          <Ionicons
            name={profileMenuOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {profileMenuOpen ? (
          <View style={s.dropdownList}>
            {profiles.length === 0 ? (
              <Text style={s.dropdownEmpty}>No profiles available. Create one first.</Text>
            ) : (
              profiles.map((p, idx) => {
                const pName = p.name || p.id || '';
                const active = createProfile === pName;
                return (
                  <TouchableOpacity
                    key={p['.id'] || pName}
                    onPress={() => {
                      setCreateProfile(pName);
                      setProfileMenuOpen(false);
                    }}
                    style={[
                      s.dropdownItem,
                      active && s.dropdownItemActive,
                      idx < profiles.length - 1 && s.dropdownItemBorder,
                    ]}
                  >
                    <Text
                      style={[s.dropdownItemText, active && s.dropdownItemTextActive]}
                      numberOfLines={1}
                    >
                      {pName}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={16} color={colors.primaryText} /> : null}
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        ) : null}
      </View>

      {/* 2. Voucher Quantity + Presets */}
      <View style={s.fieldGroup}>
        <View style={s.fieldHeaderRow}>
          <Text style={s.fieldLabel}>Voucher Quantity</Text>
          <View style={s.valueBadge}>
            <Text style={s.valueBadgeText}>{count} vouchers</Text>
          </View>
        </View>

        <View style={s.inputWrap}>
          <Ionicons name="ticket-outline" size={15} color={colors.textMuted} />
          <TextInput
            value={countInput}
            onChangeText={(val) => {
              const normalized = val.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
              if (normalized === '' || /^\d+$/.test(normalized)) {
                setCountInput(normalized);
              }
            }}
            keyboardType="number-pad"
            placeholder="Enter quantity (1 - 5000)"
            placeholderTextColor={colors.textMuted}
            style={s.inputText}
          />
        </View>

        <View style={s.presetGrid3}>
          {QUANTITY_PRESETS.map((q) => {
            const active = countInput === String(q);
            return (
              <TouchableOpacity
                key={q}
                activeOpacity={0.75}
                onPress={() => setCountInput(String(q))}
                style={[s.presetBtn3, active && s.presetBtn3Active]}
              >
                <Text style={[s.presetBtnText, active && s.presetBtnTextActive]}>{q}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 3. Code Length Segmented Bar */}
      <View style={s.fieldGroup}>
        <View style={s.fieldHeaderRow}>
          <Text style={s.fieldLabel}>Code Length</Text>
          <View style={s.valueBadge}>
            <Text style={s.valueBadgeText}>{length} digits</Text>
          </View>
        </View>

        <View style={s.lengthTrack}>
          {CODE_LENGTHS.map((l) => {
            const active = length === l;
            return (
              <TouchableOpacity
                key={l}
                activeOpacity={0.75}
                onPress={() => setLength(l)}
                style={[s.lengthBtn, active && s.lengthBtnActive]}
              >
                <Text style={[s.lengthBtnText, active && s.lengthBtnTextActive]}>{l}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 4. Batch Name / Print Comment */}
      <View style={s.fieldGroup}>
        <Text style={s.fieldLabel}>Batch Name (Optional)</Text>
        <View style={s.inputWrap}>
          <Ionicons name="pricetag-outline" size={15} color={colors.textMuted} />
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="e.g. Shop Counter A"
            placeholderTextColor={colors.textMuted}
            style={s.inputText}
          />
        </View>
      </View>
    </BottomDrawer>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    footerCol: {
      gap: spacing.sm,
    },
    progressWrap: {
      gap: 5,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      marginBottom: spacing.md,
    },
    bannerDanger: {
      backgroundColor: c.dangerBgSubtle,
      borderColor: c.dangerBorderSubtle,
    },
    bannerSuccess: {
      backgroundColor: c.successBgSubtle,
      borderColor: c.successBorderSubtle,
    },
    bannerText: {
      flex: 1,
      fontSize: fontSizes.xs,
      ...fonts.semibold,
    },
    bannerTextDanger: {
      color: c.dangerText,
    },
    bannerTextSuccess: {
      color: c.successText,
    },
    fieldGroup: {
      marginBottom: 14,
      gap: spacing.sm,
    },
    fieldHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    fieldLabel: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.bold,
    },
    valueBadge: {
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
      borderRadius: 7,
      borderWidth: 1,
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    valueBadgeText: {
      fontSize: fontSizes['2xs'],
      color: c.primaryText,
      ...fonts.extrabold,
    },
    selectBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      height: 44,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      gap: spacing.sm,
    },
    selectBtnOpen: {
      borderColor: c.primaryBorderSubtle,
    },
    selectLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
      minWidth: 0,
    },
    selectText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.bold,
    },
    selectPlaceholder: {
      color: c.textMuted,
    },
    dropdownList: {
      borderRadius: 11,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      overflow: 'hidden',
    },
    dropdownEmpty: {
      padding: spacing.md,
      fontSize: fontSizes.xs,
      color: c.textMuted,
      textAlign: 'center',
      ...fonts.regular,
    },
    dropdownItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      gap: spacing.sm,
    },
    dropdownItemActive: {
      backgroundColor: c.primaryBgSubtle,
    },
    dropdownItemBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
    },
    dropdownItemText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      flex: 1,
      ...fonts.semibold,
    },
    dropdownItemTextActive: {
      color: c.primaryText,
      ...fonts.bold,
    },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      height: 44,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
    },
    inputText: {
      flex: 1,
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.medium,
    },
    presetGrid3: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    presetBtn3: {
      width: '31.5%',
      paddingVertical: spacing.sm,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetBtn3Active: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    presetBtnText: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.bold,
    },
    presetBtnTextActive: {
      color: c.primaryText,
    },
    lengthTrack: {
      flexDirection: 'row',
      padding: 3,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      gap: 3,
    },
    lengthBtn: {
      flex: 1,
      height: 36,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    lengthBtnActive: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primaryBorderSubtle,
    },
    lengthBtnText: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    lengthBtnTextActive: {
      color: c.primaryText,
    },
    progressTrack: {
      height: 6,
      borderRadius: radii.pill,
      backgroundColor: c.secondary,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: c.primary,
    },
    progressText: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      textAlign: 'center',
      ...fonts.bold,
    },
    submitBtn: {
      minHeight: 46,
    },
  });
