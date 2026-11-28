import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { fontSizes } from '../theme';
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

  const [createProfile, setCreateProfile] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [countInput, setCountInput] = useState('100');
  const [length, setLength] = useState<number>(6);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobProgress, setJobProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setJobProgress(null);
      setProfileMenuOpen(false);
      if (profiles.length > 0 && !createProfile) {
        setCreateProfile(profiles[0].name || profiles[0].id || '');
      }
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

      setTimeout(() => {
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
        <View style={{ gap: 8 }}>
          {jobProgress !== null ? (
            <View style={{ gap: 5 }}>
              <View style={[local.progressTrack, { backgroundColor: colors.secondary }]}>
                <View style={{ width: `${jobProgress}%`, backgroundColor: colors.primary, height: '100%' }} />
              </View>
              <Text style={[local.progressText, { color: colors.textMuted }]}>
                {jobProgress}% Generating...
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={isSubmitting || !createProfile}
            onPress={handleGenerate}
            style={[
              styles.button,
              local.submitBtn,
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
        <View
          style={[
            local.banner,
            { backgroundColor: colors.dangerBgSubtle, borderColor: colors.dangerBorderSubtle },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={15} color={colors.dangerText} />
          <Text style={[local.bannerText, { color: colors.dangerText }]}>{errorMsg}</Text>
        </View>
      ) : null}

      {successMsg ? (
        <View
          style={[
            local.banner,
            { backgroundColor: colors.successBgSubtle, borderColor: colors.successBorderSubtle },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={15} color={colors.successText} />
          <Text style={[local.bannerText, { color: colors.successText }]}>{successMsg}</Text>
        </View>
      ) : null}

      {/* 1. Profile Selector Dropdown */}
      <View style={local.fieldGroup}>
        <Text style={[local.fieldLabel, { color: colors.textMuted }]}>Profile</Text>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => setProfileMenuOpen((prev) => !prev)}
          style={[
            local.selectBtn,
            {
              backgroundColor: colors.inputBg,
              borderColor: profileMenuOpen ? colors.primaryBorderSubtle : colors.glassBorder,
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
            <Ionicons name="layers-outline" size={15} color={colors.primaryText} />
            <Text
              style={[
                local.selectText,
                { color: createProfile ? colors.foreground : colors.textMuted },
              ]}
              numberOfLines={1}
            >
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
          <View style={[local.dropdownList, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
            {profiles.length === 0 ? (
              <Text style={{ padding: 12, fontSize: fontSizes.xs, color: colors.textMuted, textAlign: 'center' }}>
                No profiles available. Create one first.
              </Text>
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
                      local.dropdownItem,
                      active && { backgroundColor: colors.primaryBgSubtle },
                      idx < profiles.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: fontSizes.sm,
                        fontFamily: active ? 'PlusJakartaSans-Bold' : 'PlusJakartaSans-SemiBold', includeFontPadding: false,
                        color: active ? colors.primaryText : colors.foreground,
                        flex: 1,
                      }}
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
      <View style={local.fieldGroup}>
        <View style={local.fieldHeaderRow}>
          <Text style={[local.fieldLabel, { color: colors.textMuted }]}>Voucher Quantity</Text>
          <View style={[local.valueBadge, { backgroundColor: colors.primaryBgSubtle, borderColor: colors.primaryBorderSubtle }]}>
            <Text style={[local.valueBadgeText, { color: colors.primaryText }]}>{count} vouchers</Text>
          </View>
        </View>

        <View style={[local.inputWrap, { backgroundColor: colors.inputBg, borderColor: colors.glassBorder }]}>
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
            style={[local.inputText, { color: colors.foreground }]}
          />
        </View>

        <View style={local.presetGrid3}>
          {QUANTITY_PRESETS.map((q) => {
            const active = countInput === String(q);
            return (
              <TouchableOpacity
                key={q}
                activeOpacity={0.75}
                onPress={() => setCountInput(String(q))}
                style={[
                  local.presetBtn3,
                  {
                    backgroundColor: active ? colors.primaryBgSubtle : colors.cardBg,
                    borderColor: active ? colors.primaryBorderSubtle : colors.glassBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    local.presetBtnText,
                    { color: active ? colors.primaryText : colors.foreground },
                  ]}
                >
                  {q}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 3. Code Length Segmented Bar */}
      <View style={local.fieldGroup}>
        <View style={local.fieldHeaderRow}>
          <Text style={[local.fieldLabel, { color: colors.textMuted }]}>Code Length</Text>
          <View style={[local.valueBadge, { backgroundColor: colors.primaryBgSubtle, borderColor: colors.primaryBorderSubtle }]}>
            <Text style={[local.valueBadgeText, { color: colors.primaryText }]}>{length} digits</Text>
          </View>
        </View>

        <View style={[local.lengthTrack, { backgroundColor: colors.cardBg, borderColor: colors.glassBorder }]}>
          {CODE_LENGTHS.map((l) => {
            const active = length === l;
            return (
              <TouchableOpacity
                key={l}
                activeOpacity={0.75}
                onPress={() => setLength(l)}
                style={[
                  local.lengthBtn,
                  active && {
                    backgroundColor: colors.primaryBgSubtle,
                    borderColor: colors.primaryBorderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    local.lengthBtnText,
                    { color: active ? colors.primaryText : colors.textMuted },
                  ]}
                >
                  {l}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 4. Batch Name / Print Comment */}
      <View style={local.fieldGroup}>
        <Text style={[local.fieldLabel, { color: colors.textMuted }]}>Batch Name (Optional)</Text>
        <View style={[local.inputWrap, { backgroundColor: colors.inputBg, borderColor: colors.glassBorder }]}>
          <Ionicons name="pricetag-outline" size={15} color={colors.textMuted} />
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="e.g. Shop Counter A"
            placeholderTextColor={colors.textMuted}
            style={[local.inputText, { color: colors.foreground }]}
          />
        </View>
      </View>
    </BottomDrawer>
  );
}

const local = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: fontSizes.xs,
    fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
  },
  fieldGroup: {
    marginBottom: 14,
    gap: 8,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldLabel: {
    fontSize: fontSizes.xs,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  valueBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 7,
    borderWidth: 1,
  },
  valueBadgeText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
  },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    gap: 8,
  },
  selectText: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
  },
  dropdownList: {
    borderRadius: 11,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
  },
  inputText: {
    flex: 1,
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
  },
  presetGrid3: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetBtn3: {
    width: '31.5%',
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetBtnText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  lengthTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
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
  lengthBtnText: {
    fontSize: fontSizes.sm,
    fontFamily: 'PlusJakartaSans-ExtraBold', includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressText: {
    fontSize: fontSizes['2xs'],
    fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
    textAlign: 'center',
  },
  submitBtn: {
    minHeight: 46,
  },
});
