import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TextInput,
  Linking,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { recognizeTextAsync } from '../../modules/mikrotik-lan';
import {
  parseMikrotikStickerText,
  parseWifiQrCode,
  ParsedStickerData,
} from '../lib/mikrotikRest';

interface StickerScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectPassword: (password: string, meta?: { wifiSsid?: string; mac?: string }) => void;
}

export default function StickerScannerModal({
  visible,
  onClose,
  onSelectPassword,
}: StickerScannerModalProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [torchOn, setTorchOn] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedStickerData | null>(null);
  const [selectedValue, setSelectedValue] = useState('');
  const [qrMatch, setQrMatch] = useState<{ ssid?: string; password?: string } | null>(null);

  const visibleRef = useRef(visible);
  const captureIdRef = useRef(0);
  const requestedPermRef = useRef(false);
  const qrMatchRef = useRef<{ ssid?: string; password?: string } | null>(null);
  visibleRef.current = visible;
  qrMatchRef.current = qrMatch;

  useEffect(() => {
    if (visible) {
      captureIdRef.current += 1;
      requestedPermRef.current = false;
      setOcrError(null);
      setParsed(null);
      setSelectedValue('');
      setQrMatch(null);
      setTorchOn(false);
      setScanning(false);
    } else {
      captureIdRef.current += 1;
    }
  }, [visible]);

  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain && !requestedPermRef.current) {
      requestedPermRef.current = true;
      requestPermission().catch(() => {});
    }
  }, [visible, permission, requestPermission]);

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (parsed || !result?.data) return;
    const wifiQr = parseWifiQrCode(result.data);
    if (
      wifiQr?.password &&
      (wifiQr.password !== qrMatchRef.current?.password || wifiQr.ssid !== qrMatchRef.current?.ssid)
    ) {
      setQrMatch(wifiQr);
    }
  };

  const handleCaptureSticker = async () => {
    if (!cameraRef.current || scanning) return;
    const captureId = ++captureIdRef.current;
    setScanning(true);
    setOcrError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        shutterSound: false,
      });
      if (!visibleRef.current || captureId !== captureIdRef.current) return;
      if (!photo?.uri) {
        throw new Error('Could not capture photo. Please try again.');
      }
      const ocr = await recognizeTextAsync(photo.uri);
      if (!visibleRef.current || captureId !== captureIdRef.current) return;
      const data = parseMikrotikStickerText(ocr.lines || [], ocr.fullText || '');
      const latestQr = qrMatchRef.current;

      // Merge QR password into candidates if QR was seen
      if (latestQr?.password && !data.candidates.includes(latestQr.password)) {
        data.candidates.unshift(latestQr.password);
      }
      if (!data.password && latestQr?.password) {
        data.password = latestQr.password;
      }
      if (!data.wifiSsid && latestQr?.ssid) {
        data.wifiSsid = latestQr.ssid;
      }

      if (data.candidates.length === 0 && !data.password) {
        setOcrError(
          'No password detected on the sticker. Hold the phone closer, turn on the flashlight, and make sure the "Password:" text is clear.'
        );
      } else {
        setParsed(data);
        setSelectedValue(data.password || data.candidates[0] || '');
      }
    } catch (err: any) {
      if (!visibleRef.current || captureId !== captureIdRef.current) return;
      setOcrError(err?.message || 'Failed to scan sticker. Please try again.');
    } finally {
      if (visibleRef.current && captureId === captureIdRef.current) {
        setScanning(false);
      }
    }
  };

  const handleApply = () => {
    const val = selectedValue.trim();
    if (!val) return;
    onSelectPassword(val, {
      wifiSsid: parsed?.wifiSsid || qrMatch?.ssid,
      mac: parsed?.mac,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={s.root}>
        {/* Top Bar */}
        <View style={[s.topBar, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
          <TouchableOpacity onPress={onClose} style={s.iconBtn}>
            <Ionicons name="close" size={22} color={colors.white} />
          </TouchableOpacity>

          <Text style={s.topTitle}>Scan Router Sticker</Text>

          <TouchableOpacity
            onPress={() => setTorchOn((v) => !v)}
            style={[s.iconBtn, torchOn && s.iconBtnActive]}
          >
            <Ionicons
              name={torchOn ? 'flash' : 'flash-outline'}
              size={20}
              color={colors.white}
            />
          </TouchableOpacity>
        </View>

        {!permission ? (
          <View style={s.centered}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : !permission.granted ? (
          <View style={s.centered}>
            <View style={s.permCard}>
              <Ionicons name="camera-outline" size={36} color={colors.primaryText} />
              <Text style={s.permTitle}>Camera Permission Needed</Text>
              <Text style={s.permDesc}>
                Allow camera access to read the default password from the sticker on the back of your MikroTik router.
              </Text>
              <TouchableOpacity
                onPress={() => {
                  if (permission.canAskAgain) {
                    requestPermission().catch(() => {});
                  } else {
                    Linking.openSettings().catch(() => {});
                  }
                }}
                style={s.primaryBtn}
              >
                <Text style={s.primaryBtnText}>
                  {permission.canAskAgain ? 'Grant Camera Access' : 'Open Settings'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : parsed ? (
          /* Review Scanned Result */
          <ScrollView
            style={s.reviewScroll}
            contentContainerStyle={[s.reviewWrap, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
          >
            <View style={s.resultCard}>
              <View style={s.resultHeaderRow}>
                <View style={s.badgeIcon}>
                  <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                </View>
                <View style={s.flex1}>
                  <Text style={s.resultTitle}>Sticker Read</Text>
                  <Text style={s.resultSub}>
                    Verify the password below (edit if any character looks off)
                  </Text>
                </View>
              </View>

              <Text style={s.fieldLabel}>Detected Password</Text>
              <TextInput
                value={selectedValue}
                onChangeText={setSelectedValue}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Enter password"
                placeholderTextColor={colors.textDim}
                style={s.passInput}
              />

              {parsed.candidates.length > 1 ? (
                <View style={s.candidatesWrap}>
                  <Text style={s.fieldLabel}>Other Detected Codes (tap to switch)</Text>
                  <View style={s.chipRow}>
                    {parsed.candidates.map((cand) => {
                      const active = cand === selectedValue;
                      return (
                        <TouchableOpacity
                          key={cand}
                          onPress={() => setSelectedValue(cand)}
                          style={[s.chip, active && s.chipActive]}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>{cand}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {(parsed.wifiSsid || parsed.mac) ? (
                <View style={s.metaBox}>
                  {parsed.wifiSsid ? (
                    <Text style={s.metaLine}>
                      Wi-Fi SSID: <Text style={s.metaVal}>{parsed.wifiSsid}</Text>
                    </Text>
                  ) : null}
                  {parsed.mac ? (
                    <Text style={s.metaLine}>
                      MAC: <Text style={s.metaVal}>{parsed.mac}</Text>
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={s.reviewActions}>
              <TouchableOpacity
                onPress={handleApply}
                disabled={!selectedValue.trim()}
                style={[s.primaryBtn, !selectedValue.trim() && s.btnDisabled]}
              >
                <Ionicons name="checkmark" size={18} color={colors.white} />
                <Text style={s.primaryBtnText}>Use This Password</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setParsed(null);
                  setOcrError(null);
                  setQrMatch(null);
                  setSelectedValue('');
                }}
                style={s.secondaryBtn}
              >
                <Ionicons name="camera-reverse-outline" size={18} color={colors.foreground} />
                <Text style={s.secondaryBtnText}>Scan Again</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : (
          /* Live Camera Preview */
          <View style={s.flex1}>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFillObject}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />

            {/* Framing Guide */}
            <View style={s.overlay} pointerEvents="box-none">
              <View style={s.guideHeader}>
                <Text style={s.guideHint}>
                  Point at the back sticker showing "Password:" or the Wi-Fi QR code
                </Text>
              </View>

              <View style={s.frameBox}>
                <View style={[s.corner, s.cornerTL]} />
                <View style={[s.corner, s.cornerTR]} />
                <View style={[s.corner, s.cornerBL]} />
                <View style={[s.corner, s.cornerBR]} />
              </View>

              <View style={[s.bottomControls, { paddingBottom: Math.max(insets.bottom, 18) + 12 }]}>
                {qrMatch?.password ? (
                  <TouchableOpacity
                    onPress={() => {
                      onSelectPassword(qrMatch.password!, { wifiSsid: qrMatch.ssid });
                      onClose();
                    }}
                    style={s.qrBanner}
                  >
                    <Ionicons name="qr-code-outline" size={18} color={colors.white} />
                    <View style={s.flex1}>
                      <Text style={s.qrBannerTitle}>QR Password Found: {qrMatch.password}</Text>
                      <Text style={s.qrBannerSub}>Tap here to use immediately, or capture text below</Text>
                    </View>
                    <Ionicons name="arrow-forward" size={16} color={colors.white} />
                  </TouchableOpacity>
                ) : null}

                {ocrError ? (
                  <View style={s.errorBanner}>
                    <Ionicons name="alert-circle-outline" size={16} color="#fca5a5" />
                    <Text style={s.errorBannerText}>{ocrError}</Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  onPress={handleCaptureSticker}
                  disabled={scanning}
                  style={s.captureBtn}
                >
                  {scanning ? (
                    <>
                      <ActivityIndicator color={colors.white} size="small" />
                      <Text style={s.captureBtnText}>Reading Sticker...</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="scan-outline" size={20} color={colors.white} />
                      <Text style={s.captureBtnText}>Capture & Read Password</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    flex1: {
      flex: 1,
    },
    root: {
      flex: 1,
      backgroundColor: '#09090b',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingBottom: spacing.md,
      backgroundColor: 'rgba(9, 9, 11, 0.88)',
      zIndex: 10,
    },
    topTitle: {
      color: c.white,
      fontSize: fontSizes.md,
      ...fonts.bold,
    },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: radii.lg,
      backgroundColor: 'rgba(255,255,255,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconBtnActive: {
      backgroundColor: c.primary,
    },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
    },
    permCard: {
      width: '100%',
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.xl,
      alignItems: 'center',
      gap: 10,
    },
    permTitle: {
      fontSize: fontSizes.md,
      color: c.foreground,
      ...fonts.bold,
    },
    permDesc: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 18,
      ...fonts.regular,
    },
    overlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 18,
    },
    guideHeader: {
      alignSelf: 'center',
      backgroundColor: 'rgba(0,0,0,0.65)',
      paddingHorizontal: 14,
      paddingVertical: spacing.sm,
      borderRadius: radii.lg,
    },
    guideHint: {
      color: c.white,
      fontSize: fontSizes.xs,
      textAlign: 'center',
      ...fonts.medium,
    },
    frameBox: {
      width: '90%',
      height: 180,
      alignSelf: 'center',
      position: 'relative',
    },
    corner: {
      position: 'absolute',
      width: 26,
      height: 26,
      borderWidth: 3,
      borderColor: c.primary,
    },
    cornerTL: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: radii.md },
    cornerTR: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: radii.md },
    cornerBL: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: radii.md },
    cornerBR: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: radii.md },
    bottomControls: {
      gap: 10,
    },
    qrBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: radii.xl,
      backgroundColor: c.success,
    },
    qrBannerTitle: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    qrBannerSub: {
      color: 'rgba(255,255,255,0.88)',
      fontSize: fontSizes['2xs'],
      marginTop: spacing.xxs,
      ...fonts.medium,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: 'rgba(127, 29, 29, 0.9)',
      borderRadius: radii.lg,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
    },
    errorBannerText: {
      flex: 1,
      color: '#fecaca',
      fontSize: fontSizes.xs,
      lineHeight: 17,
      ...fonts.medium,
    },
    captureBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      height: 48,
      borderRadius: radii.xl,
      backgroundColor: c.primary,
    },
    captureBtnText: {
      color: c.white,
      fontSize: fontSizes.sm,
      ...fonts.bold,
    },
    reviewScroll: {
      flex: 1,
      backgroundColor: c.background,
    },
    reviewWrap: {
      padding: spacing.lg,
      gap: spacing.lg,
    },
    resultCard: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.lg,
      gap: spacing.md,
    },
    resultHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    badgeIcon: {
      width: 40,
      height: 40,
      borderRadius: radii.xl,
      backgroundColor: c.successBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resultTitle: {
      fontSize: fontSizes.md,
      color: c.foreground,
      ...fonts.bold,
    },
    resultSub: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.regular,
    },
    fieldLabel: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.semibold,
    },
    passInput: {
      borderWidth: 1.5,
      borderRadius: radii.lg,
      borderColor: c.primaryBorderSubtle,
      backgroundColor: c.inputBg,
      color: c.foreground,
      paddingHorizontal: spacing.md,
      height: 46,
      fontSize: fontSizes.md,
      ...fonts.mono,
    },
    candidatesWrap: {
      gap: spacing.sm,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    chip: {
      borderWidth: 1,
      borderRadius: radii.md,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      paddingHorizontal: 10,
      paddingVertical: 7,
    },
    chipActive: {
      backgroundColor: c.primaryBgSubtle,
      borderColor: c.primary,
    },
    chipText: {
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.mono,
    },
    chipTextActive: {
      color: c.primaryText,
    },
    metaBox: {
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      padding: 10,
      gap: spacing.xs,
    },
    metaLine: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    metaVal: {
      color: c.foreground,
    },
    reviewActions: {
      gap: 10,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      height: 46,
      borderRadius: radii.xl,
      backgroundColor: c.primary,
      paddingHorizontal: spacing.lg,
    },
    btnDisabled: {
      opacity: 0.5,
    },
    primaryBtnText: {
      color: c.white,
      fontSize: fontSizes.sm,
      ...fonts.bold,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      height: 46,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    secondaryBtnText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.semibold,
    },
  });
