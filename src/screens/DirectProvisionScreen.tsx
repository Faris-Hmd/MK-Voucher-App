import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
  Animated,
  Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { RouterConfig } from '../store';
import {
  generateCloudScriptAPI,
  fetchRouterStatusAPI,
} from '../api';
import {
  discoverRoutersAsync,
  getLanInfoAsync,
  bindToLanNetworkAsync,
  unbindNetworkAsync,
  DiscoveredRouter,
} from '../../modules/mikrotik-lan';
import {
  probeRouterOsRest,
  testMikrotikConnection,
  checkRouterHasInternet,
  uploadAndRunProvisionScript,
  parseMajorRosVersion,
  MikrotikDeviceInfo,
  MikrotikRestError,
} from '../lib/mikrotikRest';
import StickerScannerModal from '../components/StickerScannerModal';

const ROUTER_ILLUSTRATION = require('../../assets/routers/hap_ax2.png');

type WizardStep =
  | 'choice'
  | 'manual'
  | 'manual_script'
  | 'prepare'
  | 'scan'
  | 'login'
  | 'new_password'
  | 'provisioning'
  | 'success'
  | 'failed';

type ProgressStageState = 'pending' | 'active' | 'done' | 'error';

interface DirectProvisionScreenProps {
  visible: boolean;
  userEmail?: string;
  onClose: () => void;
  onProvisioned: (router?: RouterConfig) => Promise<void> | void;
  onOpenRouter?: (router: RouterConfig) => void;
}

const MODELS = [
  { value: 'hap-ax3', label: 'hAP AX³' },
  { value: 'hap-ax2', label: 'hAP AX²' },
  { value: 'hap-ac2', label: 'hAP AC²' },
  { value: 'l009', label: 'L009' },
  { value: 'chr', label: 'CHR' },
  { value: 'other', label: 'Other' },
];

export default function DirectProvisionScreen({
  visible,
  userEmail,
  onClose,
  onProvisioned,
  onOpenRouter,
}: DirectProvisionScreenProps) {
  const { colors, styles } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const cancelledRef = useRef(false);

  const [step, setStep] = useState<WizardStep>('choice');
  const [setupMode, setSetupMode] = useState<'auto' | 'manual'>('auto');

  // Manual setup state
  const [manualName, setManualName] = useState('');
  const [manualWifi, setManualWifi] = useState('');
  const [manualModel, setManualModel] = useState('hap-ax3');
  const [creatingManual, setCreatingManual] = useState(false);

  // Auto Step 2: Scan
  const [scanningLan, setScanningLan] = useState(false);
  const [hasScannedOnce, setHasScannedOnce] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredRouter[]>([]);
  const [showManualIp, setShowManualIp] = useState(false);
  const [manualIp, setManualIp] = useState('192.168.88.1');

  // Auto Step 3: Login
  const [targetIp, setTargetIp] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<DiscoveredRouter | null>(null);
  const [currentUser, setCurrentUser] = useState('admin');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [verifyingLogin, setVerifyingLogin] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Auto Step 4: New Password
  const [deviceInfo, setDeviceInfo] = useState<MikrotikDeviceInfo | null>(null);
  const [routerHasInternet, setRouterHasInternet] = useState<boolean | null>(null);
  const [routerName, setRouterName] = useState('');
  const [model, setModel] = useState('hap-ax3');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Provisioning progress & result
  const [stageServer, setStageServer] = useState<ProgressStageState>('pending');
  const [stagePush, setStagePush] = useState<ProgressStageState>('pending');
  const [stageOnline, setStageOnline] = useState<ProgressStageState>('pending');
  const [statusNote, setStatusNote] = useState('');
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);
  const [createdRouter, setCreatedRouter] = useState<RouterConfig | null>(null);
  const [failureTitle, setFailureTitle] = useState('');
  const [failureReason, setFailureReason] = useState('');
  const [scriptAlreadyApplied, setScriptAlreadyApplied] = useState(false);

  const scanIdRef = useRef(0);
  const internetCheckIdRef = useRef(0);
  const provisioningInFlightRef = useRef(false);
  const lastRegisteredKeyRef = useRef<string | null>(null);

  const resetAll = useCallback(() => {
    cancelledRef.current = false;
    scanIdRef.current += 1;
    internetCheckIdRef.current += 1;
    provisioningInFlightRef.current = false;
    lastRegisteredKeyRef.current = null;
    setStep('choice');
    setSetupMode('auto');
    setManualName('');
    setManualWifi('');
    setManualModel('hap-ax3');
    setCreatingManual(false);
    setScanningLan(false);
    setHasScannedOnce(false);
    setDiscovered([]);
    setShowManualIp(false);
    setManualIp('192.168.88.1');
    setTargetIp('');
    setSelectedCandidate(null);
    setCurrentUser('admin');
    setCurrentPassword('');
    setShowCurrentPass(false);
    setScannerOpen(false);
    setVerifyingLogin(false);
    setLoginError(null);
    setDeviceInfo(null);
    setRouterHasInternet(null);
    setRouterName('');
    setModel('hap-ax3');
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPass(false);
    setConfigError(null);
    setStageServer('pending');
    setStagePush('pending');
    setStageOnline('pending');
    setStatusNote('');
    setGeneratedScript(null);
    setCreatedRouter(null);
    setFailureTitle('');
    setFailureReason('');
    setScriptAlreadyApplied(false);
  }, []);

  useEffect(() => {
    if (visible) {
      resetAll();
    } else {
      cancelledRef.current = true;
      unbindNetworkAsync().catch(() => {});
    }
    return () => {
      cancelledRef.current = true;
      unbindNetworkAsync().catch(() => {});
    };
  }, [visible, resetAll]);

  const runDiscovery = useCallback(async () => {
    const scanId = ++scanIdRef.current;
    setScanningLan(true);
    try {
      const info = await getLanInfoAsync();
      if (cancelledRef.current || scanId !== scanIdRef.current) return;
      if (info.gatewayIp) {
        setManualIp(info.gatewayIp);
      }

      const probeIps = Array.from(
        new Set([info.gatewayIp, '192.168.88.1'].filter((ip): ip is string => Boolean(ip && ip.trim())))
      );

      const [mndpResults, probeResults] = await Promise.all([
        discoverRoutersAsync(3500).catch(() => [] as DiscoveredRouter[]),
        Promise.all(
          probeIps.map(async (ip) => ({
            ip,
            reachable: await probeRouterOsRest(ip, 2400),
          }))
        ),
      ]);

      if (cancelledRef.current || scanId !== scanIdRef.current) return;

      const merged = new Map<string, DiscoveredRouter>();
      for (const dev of mndpResults) {
        const key = dev.ip || dev.mac;
        if (key) merged.set(key, dev);
      }

      for (const probe of probeResults) {
        if (probe.reachable && !merged.has(probe.ip)) {
          merged.set(probe.ip, {
            ip: probe.ip,
            mac: '',
            identity: 'MikroTik Router',
            version: 'RouterOS v7',
            platform: 'MikroTik',
            board: 'Gateway REST API',
            softwareId: '',
            interfaceName: '',
            uptime: null,
            source: 'gateway',
          });
        }
      }

      setDiscovered(Array.from(merged.values()));
    } catch {
      if (!cancelledRef.current && scanId === scanIdRef.current) {
        setDiscovered([]);
      }
    } finally {
      if (!cancelledRef.current && scanId === scanIdRef.current) {
        setScanningLan(false);
        setHasScannedOnce(true);
      }
    }
  }, []);

  // ─── Manual Script Generation ───
  const handleGenerateManualScript = async () => {
    if (!manualName.trim()) {
      Alert.alert('Required', 'Please enter a router name.');
      return;
    }
    try {
      setCreatingManual(true);
      await unbindNetworkAsync().catch(() => {});
      const res = await generateCloudScriptAPI({
        id: `new-${Date.now()}`,
        name: manualName.trim(),
        model: manualModel,
        wifiName: manualWifi.trim() || manualName.trim(),
        owners: userEmail ? [userEmail] : undefined,
      });
      if (cancelledRef.current) return;
      setGeneratedScript(res?.script || '');
      try {
        await onProvisioned();
      } catch {}
      if (cancelledRef.current) return;
      setStep('manual_script');
    } catch (e: any) {
      if (!cancelledRef.current) {
        Alert.alert('Error', e?.message || 'Failed to generate setup script.');
      }
    } finally {
      if (!cancelledRef.current) {
        setCreatingManual(false);
      }
    }
  };

  // ─── Auto Step Handlers ───
  const handleStartScan = () => {
    setStep('scan');
    setDiscovered([]);
    setHasScannedOnce(false);
    runDiscovery();
  };

  const resetSelectedRouterContext = () => {
    internetCheckIdRef.current += 1;
    lastRegisteredKeyRef.current = null;
    setRouterName('');
    setRouterHasInternet(null);
    setDeviceInfo(null);
    setGeneratedScript(null);
    setCreatedRouter(null);
    setScriptAlreadyApplied(false);
  };

  const handleSelectRouter = (router: DiscoveredRouter) => {
    const major = parseMajorRosVersion(router.version);
    if (major > 0 && major < 7) {
      Alert.alert(
        'RouterOS v7 Required',
        `This router is running RouterOS ${router.version}. Automatic setup requires RouterOS v7 or newer.`
      );
      return;
    }
    if (!router.ip) {
      Alert.alert('No IP Address', 'Enter the router IP manually to continue.');
      setShowManualIp(true);
      return;
    }
    resetSelectedRouterContext();
    setSelectedCandidate(router);
    setTargetIp(router.ip);
    setLoginError(null);
    setStep('login');
  };

  const handleManualIpContinue = () => {
    const trimmed = manualIp.trim();
    if (!trimmed) {
      Alert.alert('IP Required', 'Enter the MikroTik IP address (usually 192.168.88.1).');
      return;
    }
    resetSelectedRouterContext();
    setSelectedCandidate({
      ip: trimmed,
      mac: '',
      identity: 'MikroTik Router',
      version: '',
      platform: 'MikroTik',
      board: '',
      softwareId: '',
      interfaceName: '',
      uptime: null,
      source: 'manual',
    });
    setTargetIp(trimmed);
    setLoginError(null);
    setStep('login');
  };

  const handleVerifyLogin = async () => {
    const ip = targetIp.trim();
    const user = currentUser.trim() || 'admin';
    if (!ip) {
      setLoginError('Router IP address is missing.');
      return;
    }

    setVerifyingLogin(true);
    setLoginError(null);
    let keepBoundForInternetCheck = false;
    try {
      await bindToLanNetworkAsync().catch(() => false);
      const info = await testMikrotikConnection(ip, user, currentPassword);
      if (cancelledRef.current) return;

      setDeviceInfo(info);
      setModel(info.mappedModel);
      if (!routerName) {
        const suggested =
          info.identity && info.identity.toLowerCase() !== 'mikrotik'
            ? info.identity
            : info.boardName || 'MikroTik Router';
        setRouterName(suggested);
      }

      const checkId = ++internetCheckIdRef.current;
      keepBoundForInternetCheck = true;
      checkRouterHasInternet(ip, user, currentPassword)
        .then((hasNet) => {
          if (!cancelledRef.current && checkId === internetCheckIdRef.current) {
            setRouterHasInternet(hasNet);
          }
        })
        .catch(() => {
          if (!cancelledRef.current && checkId === internetCheckIdRef.current) {
            setRouterHasInternet(null);
          }
        })
        .finally(() => {
          if (checkId === internetCheckIdRef.current) {
            unbindNetworkAsync().catch(() => {});
          }
        });

      setConfigError(null);
      setStep('new_password');
    } catch (err: any) {
      if (!cancelledRef.current) {
        if (err instanceof MikrotikRestError) {
          setLoginError(err.message);
        } else {
          setLoginError(err?.message || 'Could not sign in to the router.');
        }
      }
    } finally {
      if (!keepBoundForInternetCheck) {
        unbindNetworkAsync().catch(() => {});
      }
      if (!cancelledRef.current) {
        setVerifyingLogin(false);
      }
    }
  };

  const pollUntilOnline = async (routerId: string): Promise<boolean> => {
    const maxAttempts = 15;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (cancelledRef.current) return false;
      setStatusNote(`Waiting for router to come online (${attempt}/${maxAttempts})...`);
      await new Promise((r) => setTimeout(r, 3000));
      if (cancelledRef.current) return false;
      try {
        const st = await fetchRouterStatusAPI(routerId);
        if (st?.online || st?.status === 'online') {
          return true;
        }
      } catch {}
    }
    return false;
  };

  const handleStartProvisioning = async () => {
    if (provisioningInFlightRef.current) return;
    setConfigError(null);
    const trimmedName = routerName.trim() || deviceInfo?.boardName || 'MikroTik Router';
    const trimmedPass = newPassword.trim();
    const trimmedUser = currentUser.trim() || 'admin';

    if (trimmedPass.length < 4) {
      setConfigError('New password must be at least 4 characters.');
      return;
    }
    if (trimmedPass !== confirmPassword.trim()) {
      setConfigError('Passwords do not match.');
      return;
    }

    provisioningInFlightRef.current = true;
    try {
      setStep('provisioning');
      setStageServer('active');
      setStagePush('pending');
      setStageOnline('pending');
      setScriptAlreadyApplied(false);
      setStatusNote('Registering router...');

      const registrationKey = `${trimmedName}|${model}|${trimmedUser}|${trimmedPass}`;
      let script = '';
      let routerObj: RouterConfig | null = null;
      let routerId = `new-${Date.now()}`;

      // 1. Register on server (reuse existing registration if retrying Stage 2 with same settings)
      if (
        generatedScript &&
        createdRouter &&
        lastRegisteredKeyRef.current === registrationKey
      ) {
        script = generatedScript;
        routerObj = createdRouter;
        routerId = createdRouter.id || routerId;
        setStageServer('done');
      } else {
        try {
          await unbindNetworkAsync().catch(() => {});
          const timezone =
            (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) ||
            undefined;

          const res = await generateCloudScriptAPI({
            id: routerId,
            name: trimmedName,
            model,
            wifiName: trimmedName,
            user: trimmedUser,
            password: trimmedPass,
            owners: userEmail ? [userEmail] : undefined,
            timezone,
          });

          if (cancelledRef.current) return;
          if (!res?.script) {
            throw new Error('Server did not return a setup script.');
          }

          script = String(res.script);
          setGeneratedScript(script);

          const serverRouter = res.router || {};
          const resolvedId = String(serverRouter.id || routerId);
          routerObj = {
            id: resolvedId,
            name: serverRouter.name || trimmedName,
            ip: serverRouter.host || serverRouter.vpnIp || targetIp,
            user: serverRouter.user || trimmedUser,
            pass: trimmedPass,
            model: serverRouter.model || model,
            wifiName: serverRouter.wifiName || trimmedName,
            vpnIp: serverRouter.vpnIp,
            isCloudManaged: true,
          };
          setCreatedRouter(routerObj);
          lastRegisteredKeyRef.current = registrationKey;
          setStageServer('done');
        } catch (err: any) {
          if (cancelledRef.current) return;
          setStageServer('error');
          setFailureTitle('Registration Failed');
          setFailureReason(
            err?.message || 'Could not reach MikMan server. Make sure the router has internet access.'
          );
          setStep('failed');
          return;
        }
      }

      if (cancelledRef.current) return;

      // 2. Push script & new password to MikroTik
      setStagePush('active');
      setStatusNote('Applying settings to router...');
      try {
        await bindToLanNetworkAsync().catch(() => false);
        await uploadAndRunProvisionScript({
          ip: targetIp,
          currentUser: trimmedUser,
          currentPassword,
          newUser: trimmedUser,
          newPassword: trimmedPass,
          script,
        });
        await unbindNetworkAsync().catch(() => {});
        if (cancelledRef.current) return;
        setStagePush('done');
        setScriptAlreadyApplied(true);
      } catch (err: any) {
        await unbindNetworkAsync().catch(() => {});
        if (cancelledRef.current) return;
        setStagePush('error');
        setFailureTitle('Could Not Apply Setup');
        setFailureReason(
          err?.message || 'Lost connection to the router. Stay connected to the router Wi-Fi and try again.'
        );
        setStep('failed');
        return;
      }

      if (cancelledRef.current) return;

      // 3. Wait for router to come online
      setStageOnline('active');
      const pollRouterId = routerObj?.id || routerId;
      const isOnline = await pollUntilOnline(pollRouterId);
      if (cancelledRef.current) return;

      if (isOnline) {
        setStageOnline('done');
        try {
          await onProvisioned(routerObj || undefined);
        } catch {}
        if (!cancelledRef.current) setStep('success');
      } else {
        setStageOnline('error');
        setFailureTitle('Router Not Online Yet');
        setFailureReason(
          'Setup was applied, but the router has not connected yet. Check that the internet cable is plugged into the MikroTik, then check again.'
        );
        try {
          await onProvisioned(routerObj || undefined);
        } catch {}
        if (!cancelledRef.current) setStep('failed');
      }
    } finally {
      provisioningInFlightRef.current = false;
    }
  };

  const handleRetryOnlineCheck = async () => {
    if (!createdRouter?.id || provisioningInFlightRef.current) return;
    provisioningInFlightRef.current = true;
    try {
      setStep('provisioning');
      setStageServer('done');
      setStagePush('done');
      setStageOnline('active');

      const isOnline = await pollUntilOnline(createdRouter.id);
      if (cancelledRef.current) return;

      if (isOnline) {
        setStageOnline('done');
        try {
          await onProvisioned(createdRouter);
        } catch {}
        if (!cancelledRef.current) setStep('success');
      } else {
        setStageOnline('error');
        setStep('failed');
      }
    } finally {
      provisioningInFlightRef.current = false;
    }
  };

  const handleCopyScript = async () => {
    if (!generatedScript) return;
    await Clipboard.setStringAsync(generatedScript);
    Alert.alert('Copied', 'Setup script copied to clipboard.');
  };

  // Back navigation
  const canGoBack =
    step === 'manual' ||
    step === 'prepare' ||
    step === 'scan' ||
    step === 'login' ||
    step === 'new_password';

  const handleBack = () => {
    if (step === 'manual' || step === 'prepare') setStep('choice');
    else if (step === 'scan') setStep('prepare');
    else if (step === 'login') setStep('scan');
    else if (step === 'new_password') setStep('login');
  };

  // Auto progress indicator (Steps 1–4)
  const autoStepNum =
    step === 'prepare'
      ? 1
      : step === 'scan'
      ? 2
      : step === 'login'
      ? 3
      : step === 'new_password'
      ? 4
      : null;

  const headerTitle =
    step === 'choice'
      ? 'Add Router'
      : step === 'manual' || step === 'manual_script'
      ? 'Manual Setup'
      : 'Automatic Setup';

  const headerSub =
    autoStepNum != null
      ? `Step ${autoStepNum} of 4`
      : step === 'provisioning'
      ? 'Finishing setup...'
      : step === 'success'
      ? 'Complete'
      : step === 'failed'
      ? 'Needs attention'
      : undefined;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (step !== 'provisioning') onClose();
      }}
    >
      <View style={s.root}>
        {/* Top Bar */}
        <View style={[s.header, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
          <View style={s.headerLeft}>
            {canGoBack ? (
              <TouchableOpacity onPress={handleBack} style={s.headerBtn}>
                <Ionicons name="arrow-back" size={18} color={colors.foreground} />
              </TouchableOpacity>
            ) : null}
            <View>
              <Text style={s.headerTitle}>{headerTitle}</Text>
              {headerSub ? <Text style={s.headerSub}>{headerSub}</Text> : null}
            </View>
          </View>

          {step !== 'provisioning' ? (
            <TouchableOpacity onPress={onClose} style={s.headerBtn}>
              <Ionicons name="close" size={18} color={colors.foreground} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Progress Bar (Auto flow only) */}
        {autoStepNum != null ? (
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${(autoStepNum / 4) * 100}%` }]} />
          </View>
        ) : null}

        <KeyboardAvoidingView
          style={s.flex1}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={s.flex1}
            contentContainerStyle={[
              s.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 24 },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {/* ───────────────── CHOICE: AUTO OR MANUAL ───────────────── */}
            {step === 'choice' && (
              <View style={s.choicePage}>
                <View style={s.choiceTopContent}>
                  <SetupModeIllustration mode={setupMode} />

                  <View style={s.introBlockCentered}>
                    <Text style={s.pageHeadingCentered}>Add Your Router</Text>
                    <Text style={s.pageDescCentered}>
                      Choose how you'd like to connect your MikroTik.
                    </Text>
                  </View>

                  <View style={s.choiceStack}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => setSetupMode('auto')}
                      style={[s.choiceCard, setupMode === 'auto' && s.choiceCardSelected]}
                    >
                      <View
                        style={[
                          s.choiceIcon,
                          setupMode === 'auto' && s.choiceIconSelected,
                        ]}
                      >
                        <Ionicons
                          name="flash-outline"
                          size={22}
                          color={setupMode === 'auto' ? colors.white : colors.foreground}
                        />
                      </View>
                      <View style={s.choiceTextCol}>
                        <View style={s.choiceTitleRow}>
                          <Text style={s.choiceTitle}>Automatic Setup</Text>
                          <View style={s.recommendedPill}>
                            <Text style={s.recommendedText}>Recommended</Text>
                          </View>
                        </View>
                        <Text style={s.choiceDesc}>
                          Connect to Wi-Fi and configure the router automatically.
                        </Text>
                      </View>
                      <View
                        style={[
                          s.radioOuter,
                          setupMode === 'auto' && s.radioOuterSelected,
                        ]}
                      >
                        {setupMode === 'auto' ? <View style={s.radioInner} /> : null}
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => setSetupMode('manual')}
                      style={[s.choiceCard, setupMode === 'manual' && s.choiceCardSelected]}
                    >
                      <View
                        style={[
                          s.choiceIcon,
                          setupMode === 'manual' && s.choiceIconSelected,
                        ]}
                      >
                        <Ionicons
                          name="terminal-outline"
                          size={21}
                          color={setupMode === 'manual' ? colors.white : colors.foreground}
                        />
                      </View>
                      <View style={s.choiceTextCol}>
                        <Text style={s.choiceTitle}>Manual Setup</Text>
                        <Text style={s.choiceDesc}>
                          Generate a script and paste it into MikroTik Terminal.
                        </Text>
                      </View>
                      <View
                        style={[
                          s.radioOuter,
                          setupMode === 'manual' && s.radioOuterSelected,
                        ]}
                      >
                        {setupMode === 'manual' ? <View style={s.radioInner} /> : null}
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setStep(setupMode === 'auto' ? 'prepare' : 'manual')}
                  style={[styles.button, s.actionBtn]}
                >
                  <Text style={styles.buttonText}>
                    {setupMode === 'auto' ? 'Continue with Automatic' : 'Continue with Manual'}
                  </Text>
                  <Ionicons name="arrow-forward" size={17} color={colors.white} />
                </TouchableOpacity>
              </View>
            )}

            {/* ───────────────── MANUAL: DETAILS FORM ───────────────── */}
            {step === 'manual' && (
              <View style={s.pageBody}>
                <View style={s.introBlock}>
                  <Text style={s.pageHeading}>Router Details</Text>
                  <Text style={s.pageDesc}>
                    Enter basic details to generate your RouterOS setup script.
                  </Text>
                </View>

                <View style={s.card}>
                  <Text style={styles.label}>Router Name</Text>
                  <TextInput
                    value={manualName}
                    onChangeText={setManualName}
                    placeholder="e.g. Main Cafe Router"
                    placeholderTextColor={colors.textDim}
                    style={styles.input}
                  />

                  <Text style={styles.label}>Wi-Fi Name (Optional)</Text>
                  <TextInput
                    value={manualWifi}
                    onChangeText={setManualWifi}
                    placeholder="e.g. Cafe-Hotspot"
                    placeholderTextColor={colors.textDim}
                    style={styles.input}
                  />

                  <Text style={styles.label}>Hardware Model</Text>
                  <View style={s.modelsRow}>
                    {MODELS.map((m) => (
                      <TouchableOpacity
                        key={m.value}
                        onPress={() => setManualModel(m.value)}
                        style={[s.modelChip, manualModel === m.value && s.modelChipActive]}
                      >
                        <Text style={[s.modelChipText, manualModel === m.value && s.modelChipTextActive]}>
                          {m.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <TouchableOpacity
                    disabled={creatingManual}
                    onPress={handleGenerateManualScript}
                    style={[styles.button, s.primaryBtn, creatingManual && styles.buttonDisabled]}
                  >
                    {creatingManual ? (
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <>
                        <Ionicons name="terminal-outline" size={17} color={colors.white} />
                        <Text style={styles.buttonText}>Generate Script</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ───────────────── MANUAL: GENERATED SCRIPT ───────────────── */}
            {step === 'manual_script' && (
              <View style={s.pageBody}>
                <View style={s.introBlock}>
                  <Text style={s.pageHeading}>Setup Script Ready</Text>
                  <Text style={s.pageDesc}>
                    Copy and paste this script into your MikroTik Terminal (WinBox or WebFig).
                  </Text>
                </View>

                <View style={s.scriptBox}>
                  <Text style={s.scriptText} selectable>
                    {generatedScript}
                  </Text>
                </View>

                <View style={s.actionsStack}>
                  <TouchableOpacity onPress={handleCopyScript} style={[styles.button, s.actionBtn]}>
                    <Ionicons name="copy-outline" size={17} color={colors.white} />
                    <Text style={styles.buttonText}>Copy Script</Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={onClose} style={s.secondaryBtn}>
                    <Text style={s.secondaryBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ───────────────── AUTO STEP 1: PREPARE / CONNECT ───────────────── */}
            {step === 'prepare' && (
              <View style={s.pageBody}>
                <ConnectionIllustration />

                <View style={s.introBlockCentered}>
                  <Text style={s.pageHeadingCentered}>Connect to Your MikroTik</Text>
                  <Text style={s.pageDescCentered}>
                    Check these two quick tips before scanning.
                  </Text>
                </View>

                <View style={s.tipsBox}>
                  <View style={s.tipsHeader}>
                    <Ionicons name="bulb-outline" size={14} color={colors.primaryText} />
                    <Text style={s.tipsHeaderText}>QUICK TIPS</Text>
                  </View>

                  <View style={s.tipRow}>
                    <View style={s.tipNumber}>
                      <Text style={s.tipNumberText}>1</Text>
                    </View>
                    <View style={s.flex1}>
                      <Text style={s.tipTitle}>Join the MikroTik Wi-Fi</Text>
                      <Text style={s.tipDesc}>
                        Connect your phone to the MikroTik Wi-Fi, or to an Access Point connected to it.
                      </Text>
                    </View>
                  </View>

                  <View style={s.tipDivider} />

                  <View style={s.tipRow}>
                    <View style={[s.tipNumber, s.tipNumberSuccess]}>
                      <Text style={[s.tipNumberText, s.tipNumberTextSuccess]}>2</Text>
                    </View>
                    <View style={s.flex1}>
                      <Text style={s.tipTitle}>Make sure MikroTik has internet</Text>
                      <Text style={s.tipDesc}>
                        Plug your internet cable into the MikroTik so it can reach the server.
                      </Text>
                    </View>
                  </View>
                </View>

                <TouchableOpacity onPress={handleStartScan} style={[styles.button, s.actionBtn]}>
                  <Ionicons name="search" size={17} color={colors.white} />
                  <Text style={styles.buttonText}>Scan for Router</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* ───────────────── AUTO STEP 2: SCAN ───────────────── */}
            {step === 'scan' && (
              <View style={s.pageBody}>
                <View style={s.scanTopRow}>
                  <View style={s.flex1}>
                    <Text style={s.pageHeading}>Select Your Router</Text>
                    <Text style={s.pageDesc}>Tap your MikroTik below to continue.</Text>
                  </View>
                  <TouchableOpacity
                    onPress={runDiscovery}
                    disabled={scanningLan}
                    style={s.rescanBtn}
                  >
                    {scanningLan ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons name="refresh" size={15} color={colors.primaryText} />
                    )}
                    <Text style={s.rescanText}>{scanningLan ? 'Scanning' : 'Scan'}</Text>
                  </TouchableOpacity>
                </View>

                {scanningLan && discovered.length === 0 ? (
                  <View style={s.centerCard}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={s.centerCardTitle}>Scanning network...</Text>
                    <Text style={s.centerCardDesc}>Looking for MikroTik routers on your Wi-Fi.</Text>
                  </View>
                ) : discovered.length > 0 ? (
                  <View style={s.discoveredList}>
                    {discovered.map((item) => {
                      const major = parseMajorRosVersion(item.version);
                      const unsupported = major > 0 && major < 7;
                      return (
                        <TouchableOpacity
                          key={`${item.ip}-${item.mac}`}
                          activeOpacity={0.78}
                          onPress={() => handleSelectRouter(item)}
                          style={[s.routerCard, unsupported && s.routerCardDanger]}
                        >
                          <View style={[s.routerIcon, unsupported && s.routerIconDanger]}>
                            <Ionicons
                              name="hardware-chip-outline"
                              size={20}
                              color={unsupported ? colors.danger : colors.primaryText}
                            />
                          </View>

                          <View style={s.routerInfo}>
                            <View style={s.routerTitleRow}>
                              <Text style={s.routerTitle} numberOfLines={1}>
                                {item.board && item.board !== 'Gateway REST API'
                                  ? item.board
                                  : item.identity || 'MikroTik Router'}
                              </Text>
                              {item.version ? (
                                <View
                                  style={[
                                    s.versionPill,
                                    unsupported ? s.versionPillDanger : s.versionPillSuccess,
                                  ]}
                                >
                                  <Text
                                    style={[
                                      s.versionText,
                                      unsupported ? s.versionTextDanger : s.versionTextSuccess,
                                    ]}
                                  >
                                    {item.version.split(' ')[0]}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={s.routerSub} numberOfLines={1}>
                              {item.ip || 'No IP'}
                            </Text>
                          </View>

                          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : hasScannedOnce ? (
                  <View style={s.centerCard}>
                    <Ionicons name="wifi-outline" size={30} color={colors.warningText} />
                    <Text style={s.centerCardTitle}>No MikroTik Found</Text>
                    <Text style={s.centerCardDesc}>
                      Make sure your phone is connected to the MikroTik Wi-Fi or an AP connected to it, then scan again.
                    </Text>
                    <TouchableOpacity onPress={runDiscovery} style={[styles.button, s.retryScanBtn]}>
                      <Ionicons name="refresh" size={16} color={colors.white} />
                      <Text style={styles.buttonText}>Scan Again</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* Subtle Manual IP Fallback */}
                <View style={s.manualIpSection}>
                  <TouchableOpacity
                    onPress={() => setShowManualIp((v) => !v)}
                    style={s.manualIpToggle}
                  >
                    <Text style={s.manualIpToggleText}>
                      {showManualIp ? 'Hide manual IP' : 'Not listed? Enter IP manually'}
                    </Text>
                  </TouchableOpacity>

                  {showManualIp ? (
                    <View style={s.manualIpRow}>
                      <TextInput
                        value={manualIp}
                        onChangeText={setManualIp}
                        placeholder="192.168.88.1"
                        placeholderTextColor={colors.textDim}
                        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={[styles.input, s.monoInput]}
                      />
                      <TouchableOpacity onPress={handleManualIpContinue} style={s.inlineNextBtn}>
                        <Text style={s.inlineNextText}>Next</Text>
                        <Ionicons name="arrow-forward" size={15} color={colors.white} />
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              </View>
            )}

            {/* ───────────────── AUTO STEP 3: LOGIN ───────────────── */}
            {step === 'login' && (
              <View style={s.pageBody}>
                <View style={s.introBlock}>
                  <Text style={s.pageHeading}>Router Login</Text>
                  <Text style={s.pageDesc}>
                    Enter the current username and password for {targetIp}.
                  </Text>
                </View>

                <View style={s.card}>
                  <Text style={styles.label}>Username</Text>
                  <TextInput
                    value={currentUser}
                    onChangeText={setCurrentUser}
                    placeholder="admin"
                    placeholderTextColor={colors.textDim}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.input}
                  />

                  <Text style={styles.label}>Password</Text>
                  <View style={s.passwordWrap}>
                    <TextInput
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Leave empty if none"
                      placeholderTextColor={colors.textDim}
                      secureTextEntry={!showCurrentPass}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.input, s.passwordInput]}
                    />
                    <TouchableOpacity
                      onPress={() => setShowCurrentPass((v) => !v)}
                      style={s.eyeBtn}
                    >
                      <Ionicons
                        name={showCurrentPass ? 'eye-off-outline' : 'eye-outline'}
                        size={18}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    onPress={() => setScannerOpen(true)}
                    style={s.scanStickerBtn}
                  >
                    <Ionicons name="scan-outline" size={16} color={colors.primaryText} />
                    <Text style={s.scanStickerText}>Scan password from router sticker</Text>
                  </TouchableOpacity>

                  {loginError ? (
                    <View style={s.errorBanner}>
                      <Ionicons name="alert-circle" size={16} color={colors.dangerText} />
                      <Text style={s.errorBannerText}>{loginError}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    onPress={handleVerifyLogin}
                    disabled={verifyingLogin}
                    style={[styles.button, s.primaryBtn, verifyingLogin && styles.buttonDisabled]}
                  >
                    {verifyingLogin ? (
                      <>
                        <ActivityIndicator color={colors.white} size="small" />
                        <Text style={styles.buttonText}>Connecting...</Text>
                      </>
                    ) : (
                      <>
                        <Text style={styles.buttonText}>Continue</Text>
                        <Ionicons name="arrow-forward" size={16} color={colors.white} />
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ───────────────── AUTO STEP 4: NEW PASSWORD ───────────────── */}
            {step === 'new_password' && (
              <View style={s.pageBody}>
                <View style={s.introBlock}>
                  <Text style={s.pageHeading}>Set New Password</Text>
                  <Text style={s.pageDesc}>
                    Connected to {deviceInfo?.boardName || 'MikroTik'}. Choose a new password to secure your router.
                  </Text>
                </View>

                {routerHasInternet === false ? (
                  <View style={s.warningBanner}>
                    <Ionicons name="warning-outline" size={17} color={colors.warningText} />
                    <Text style={s.warningBannerText}>
                      No internet detected on this router. Make sure the internet cable is plugged in.
                    </Text>
                  </View>
                ) : null}

                <View style={s.card}>
                  <Text style={styles.label}>Router Name</Text>
                  <TextInput
                    value={routerName}
                    onChangeText={setRouterName}
                    placeholder="e.g. Main Cafe Router"
                    placeholderTextColor={colors.textDim}
                    style={styles.input}
                  />

                  <Text style={styles.label}>New Password</Text>
                  <View style={[s.passwordWrap, s.fieldGap]}>
                    <TextInput
                      value={newPassword}
                      onChangeText={setNewPassword}
                      placeholder="At least 4 characters"
                      placeholderTextColor={colors.textDim}
                      secureTextEntry={!showNewPass}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.input, s.passwordInput]}
                    />
                    <TouchableOpacity
                      onPress={() => setShowNewPass((v) => !v)}
                      style={s.eyeBtn}
                    >
                      <Ionicons
                        name={showNewPass ? 'eye-off-outline' : 'eye-outline'}
                        size={18}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.label}>Confirm New Password</Text>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Re-enter new password"
                    placeholderTextColor={colors.textDim}
                    secureTextEntry={!showNewPass}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.input}
                  />

                  {configError ? (
                    <View style={s.errorBanner}>
                      <Ionicons name="alert-circle" size={16} color={colors.dangerText} />
                      <Text style={s.errorBannerText}>{configError}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    onPress={handleStartProvisioning}
                    style={[styles.button, s.primaryBtn]}
                  >
                    <Ionicons name="checkmark-circle-outline" size={18} color={colors.white} />
                    <Text style={styles.buttonText}>Finish Setup</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ───────────────── PROVISIONING ───────────────── */}
            {step === 'provisioning' && (
              <View style={s.pageBody}>
                <View style={s.centerCard}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={s.resultTitle}>Setting up {routerName || 'Router'}</Text>
                  <Text style={s.resultDesc}>{statusNote || 'Please keep the app open...'}</Text>

                  <View style={s.stagesStack}>
                    <StageRow label="Register router" state={stageServer} />
                    <StageRow label="Apply setup & new password" state={stagePush} />
                    <StageRow label="Connect router online" state={stageOnline} />
                  </View>
                </View>
              </View>
            )}

            {/* ───────────────── SUCCESS ───────────────── */}
            {step === 'success' && (
              <View style={s.pageBody}>
                <View style={[s.resultCard, s.resultCardSuccess]}>
                  <View style={[s.resultIconRing, s.resultIconRingSuccess]}>
                    <Ionicons name="checkmark-circle" size={52} color={colors.success} />
                  </View>
                  <Text style={s.resultTitle}>Router Connected!</Text>
                  <Text style={s.resultDesc}>
                    {createdRouter?.name || routerName || 'Your MikroTik'} is set up and online.
                  </Text>
                </View>

                <View style={s.actionsStack}>
                  {createdRouter && onOpenRouter ? (
                    <TouchableOpacity
                      onPress={() => {
                        onClose();
                        onOpenRouter(createdRouter);
                      }}
                      style={[styles.button, s.actionBtn]}
                    >
                      <Ionicons name="open-outline" size={17} color={colors.white} />
                      <Text style={styles.buttonText}>Open Router</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity onPress={onClose} style={s.secondaryBtn}>
                    <Text style={s.secondaryBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ───────────────── FAILED ───────────────── */}
            {step === 'failed' && (
              <View style={s.pageBody}>
                <View style={[s.resultCard, s.resultCardDanger]}>
                  <View style={[s.resultIconRing, s.resultIconRingDanger]}>
                    <Ionicons name="close-circle" size={52} color={colors.danger} />
                  </View>
                  <Text style={s.resultTitle}>{failureTitle || 'Setup Failed'}</Text>
                  <Text style={s.resultDesc}>{failureReason}</Text>

                  <View style={s.stagesStack}>
                    <StageRow label="Register router" state={stageServer} />
                    <StageRow label="Apply setup & new password" state={stagePush} />
                    <StageRow label="Connect router online" state={stageOnline} />
                  </View>
                </View>

                <View style={s.actionsStack}>
                  {scriptAlreadyApplied && createdRouter?.id ? (
                    <TouchableOpacity
                      onPress={handleRetryOnlineCheck}
                      style={[styles.button, s.actionBtn]}
                    >
                      <Ionicons name="refresh" size={17} color={colors.white} />
                      <Text style={styles.buttonText}>Check Again</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      onPress={() => setStep('new_password')}
                      style={[styles.button, s.actionBtn]}
                    >
                      <Ionicons name="refresh" size={17} color={colors.white} />
                      <Text style={styles.buttonText}>Try Again</Text>
                    </TouchableOpacity>
                  )}

                  {generatedScript ? (
                    <TouchableOpacity onPress={handleCopyScript} style={s.secondaryBtn}>
                      <Ionicons name="copy-outline" size={16} color={colors.primaryText} />
                      <Text style={[s.secondaryBtnText, s.textPrimary]}>Copy Setup Script</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity onPress={onClose} style={s.secondaryBtn}>
                    <Text style={s.secondaryBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        <StickerScannerModal
          visible={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onSelectPassword={(pass) => {
            setCurrentPassword(pass);
            setShowCurrentPass(true);
            setLoginError(null);
          }}
        />
      </View>
    </Modal>
  );
}

function SetupModeIllustration({ mode }: { mode: 'auto' | 'manual' }) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const fade = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    fade.setValue(0.2);
    scale.setValue(0.96);
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [mode, fade, scale]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.45] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.55, 0.35, 0] });

  if (mode === 'auto') {
    return (
      <Animated.View style={[s.illustrationCard, { opacity: fade, transform: [{ scale }] }]}>
        {/* Phone Node */}
        <View style={s.illustrationNode}>
          <View style={s.illustrationVisualSlot}>
            <View style={s.phoneFrame}>
              <View style={s.phoneNotch} />
              <View style={s.phoneScreen}>
                <Ionicons name="flash" size={15} color={colors.primaryText} />
              </View>
              <View style={s.phoneHomeBar} />
            </View>
          </View>
          <Text style={s.illustrationLabel} numberOfLines={1}>MikMan App</Text>
        </View>

        {/* Auto Wi-Fi Signal Bridge */}
        <View style={s.signalBridge}>
          <View style={s.signalDotsRow}>
            <View style={[s.signalDot, s.signalDotFaint]} />
            <View style={[s.signalDot, s.signalDotMid]} />
            <View style={s.signalCenterWrap}>
              <Animated.View
                style={[
                  s.signalPulseRing,
                  { opacity: ringOpacity, transform: [{ scale: ringScale }] },
                ]}
              />
              <View style={s.signalBadge}>
                <Ionicons name="wifi" size={18} color={colors.white} />
              </View>
            </View>
            <View style={[s.signalDot, s.signalDotMid]} />
            <View style={[s.signalDot, s.signalDotFaint]} />
          </View>
          <Text style={s.signalCaption} numberOfLines={1}>Auto-Configure</Text>
        </View>

        {/* MikroTik Router Node */}
        <View style={s.illustrationNode}>
          <View style={s.illustrationVisualSlot}>
            <View style={s.routerStage}>
              <Image
                source={ROUTER_ILLUSTRATION}
                style={s.routerIllustrationImg}
                resizeMode="contain"
              />
              <View style={s.internetBadge}>
                <Ionicons name="checkmark" size={12} color={colors.white} />
              </View>
            </View>
          </View>
          <Text style={s.illustrationLabel} numberOfLines={1}>MikroTik</Text>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[s.illustrationCard, { opacity: fade, transform: [{ scale }] }]}>
      {/* Script Terminal Window Node */}
      <View style={s.illustrationNode}>
        <View style={s.illustrationVisualSlot}>
          <View style={s.terminalWindow}>
            <View style={s.terminalBar}>
              <View style={[s.terminalDot, s.terminalDotRed]} />
              <View style={[s.terminalDot, s.terminalDotAmber]} />
              <View style={[s.terminalDot, s.terminalDotGreen]} />
            </View>
            <View style={s.terminalBody}>
              <Text style={s.terminalPrompt}>&gt;_</Text>
              <View style={[s.terminalLine, s.terminalLineLong]} />
              <View style={[s.terminalLine, s.terminalLineMed]} />
              <View style={[s.terminalLine, s.terminalLineShort]} />
            </View>
          </View>
        </View>
        <Text style={s.illustrationLabel} numberOfLines={1}>CLI Script</Text>
      </View>

      {/* Copy & Paste Bridge */}
      <View style={s.signalBridge}>
        <View style={s.signalDotsRow}>
          <View style={[s.signalDotNeutral, s.signalDotFaint]} />
          <View style={[s.signalDotNeutral, s.signalDotMid]} />
          <View style={s.signalCenterWrap}>
            <View style={s.signalBadgeNeutral}>
              <Ionicons name="copy-outline" size={16} color={colors.white} />
            </View>
          </View>
          <View style={[s.signalDotNeutral, s.signalDotMid]} />
          <View style={[s.signalDotNeutral, s.signalDotFaint]} />
        </View>
        <Text style={s.signalCaptionNeutral} numberOfLines={1}>Copy &amp; Paste</Text>
      </View>

      {/* MikroTik Router Node */}
      <View style={s.illustrationNode}>
        <View style={s.illustrationVisualSlot}>
          <View style={s.routerStage}>
            <Image
              source={ROUTER_ILLUSTRATION}
              style={s.routerIllustrationImg}
              resizeMode="contain"
            />
            <View style={s.terminalCornerBadge}>
              <Ionicons name="terminal-outline" size={10} color={colors.white} />
            </View>
          </View>
        </View>
        <Text style={s.illustrationLabel} numberOfLines={1}>Terminal</Text>
      </View>
    </Animated.View>
  );
}

function ConnectionIllustration() {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.45] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.55, 0.35, 0] });

  return (
    <View style={s.illustrationCard}>
      {/* Phone Node */}
      <View style={s.illustrationNode}>
        <View style={s.phoneFrame}>
          <View style={s.phoneNotch} />
          <View style={s.phoneScreen}>
            <Ionicons name="wifi" size={16} color={colors.primaryText} />
          </View>
          <View style={s.phoneHomeBar} />
        </View>
        <Text style={s.illustrationLabel}>Your Phone</Text>
      </View>

      {/* Wi-Fi Signal Bridge */}
      <View style={s.signalBridge}>
        <View style={s.signalDotsRow}>
          <View style={[s.signalDot, s.signalDotFaint]} />
          <View style={[s.signalDot, s.signalDotMid]} />
          <View style={s.signalCenterWrap}>
            <Animated.View
              style={[
                s.signalPulseRing,
                { opacity: ringOpacity, transform: [{ scale: ringScale }] },
              ]}
            />
            <View style={s.signalBadge}>
              <Ionicons name="wifi" size={18} color={colors.white} />
            </View>
          </View>
          <View style={[s.signalDot, s.signalDotMid]} />
          <View style={[s.signalDot, s.signalDotFaint]} />
        </View>
        <Text style={s.signalCaption}>Wi-Fi / LAN</Text>
      </View>

      {/* MikroTik Router Node */}
      <View style={s.illustrationNode}>
        <View style={s.routerStage}>
          <Image
            source={ROUTER_ILLUSTRATION}
            style={s.routerIllustrationImg}
            resizeMode="contain"
          />
          <View style={s.internetBadge}>
            <Ionicons name="globe-outline" size={11} color={colors.white} />
          </View>
        </View>
        <Text style={s.illustrationLabel}>MikroTik</Text>
      </View>
    </View>
  );
}

function StageRow({ label, state }: { label: string; state: ProgressStageState }) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.stageRow}>
      {state === 'active' ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : state === 'done' ? (
        <Ionicons name="checkmark-circle" size={19} color={colors.success} />
      ) : state === 'error' ? (
        <Ionicons name="close-circle" size={19} color={colors.danger} />
      ) : (
        <Ionicons name="ellipse-outline" size={18} color={colors.textDim} />
      )}
      <Text
        style={[
          s.stageLabel,
          state === 'pending'
            ? s.stageLabelPending
            : state === 'error'
            ? s.stageLabelError
            : null,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    flex1: { flex: 1 },
    textPrimary: { color: c.primaryText },
    root: {
      flex: 1,
      backgroundColor: c.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
      backgroundColor: c.headerBg,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    headerTitle: {
      fontSize: fontSizes.md,
      color: c.foreground,
      ...fonts.bold,
    },
    headerSub: {
      fontSize: fontSizes['2xs'],
      color: c.textMuted,
      marginTop: spacing.xxs,
      ...fonts.medium,
    },
    headerBtn: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    progressTrack: {
      height: 3,
      width: '100%',
      backgroundColor: c.secondary,
    },
    progressFill: {
      height: '100%',
      backgroundColor: c.primary,
    },
    scrollContent: {
      flexGrow: 1,
      padding: spacing.lg,
    },
    choicePage: {
      flex: 1,
      justifyContent: 'space-between',
      gap: spacing.xl,
    },
    choiceTopContent: {
      gap: spacing.xl,
    },
    pageBody: {
      gap: spacing.lg,
    },
    introBlock: {
      gap: 6,
    },
    introBlockCentered: {
      alignItems: 'center',
      gap: 6,
    },
    pageHeading: {
      fontSize: fontSizes.xl,
      color: c.foreground,
      ...fonts.extrabold,
    },
    pageHeadingCentered: {
      fontSize: fontSizes.xl,
      color: c.foreground,
      textAlign: 'center',
      ...fonts.extrabold,
    },
    pageDesc: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      lineHeight: 20,
      ...fonts.regular,
    },
    pageDescCentered: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      ...fonts.regular,
    },
    illustrationCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
      height: 136,
    },
    terminalWindow: {
      width: 68,
      height: 68,
      borderRadius: radii.lg,
      backgroundColor: c.slateBtnBg,
      borderWidth: 1,
      borderColor: c.glassBorderStrong,
      overflow: 'hidden',
    },
    terminalBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 5,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'rgba(255,255,255,0.12)',
    },
    terminalDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
    },
    terminalDotRed: { backgroundColor: '#ef4444' },
    terminalDotAmber: { backgroundColor: '#f59e0b' },
    terminalDotGreen: { backgroundColor: '#10b981' },
    terminalBody: {
      flex: 1,
      paddingHorizontal: 7,
      paddingVertical: 5,
      gap: 4,
      justifyContent: 'center',
    },
    terminalPrompt: {
      fontSize: 9,
      color: c.primaryText,
      ...fonts.mono,
    },
    terminalLine: {
      height: 3.5,
      borderRadius: 2,
      backgroundColor: 'rgba(255,255,255,0.38)',
    },
    terminalLineLong: { width: '92%' },
    terminalLineMed: { width: '70%' },
    terminalLineShort: { width: '48%', backgroundColor: c.primary },
    signalDotNeutral: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: c.textMuted,
    },
    signalBadgeNeutral: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.slateBtnBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signalCaptionNeutral: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      letterSpacing: 0.4,
      ...fonts.bold,
    },
    terminalCornerBadge: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: c.slateBtnBg,
      borderWidth: 2,
      borderColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    illustrationNode: {
      alignItems: 'center',
      gap: spacing.sm,
      width: 88,
    },
    illustrationVisualSlot: {
      height: 72,
      alignItems: 'center',
      justifyContent: 'center',
    },
    phoneFrame: {
      width: 44,
      height: 70,
      borderRadius: radii.lg,
      borderWidth: 2,
      borderColor: c.foreground,
      backgroundColor: c.cardBg,
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 5,
      paddingHorizontal: 4,
    },
    phoneNotch: {
      width: 14,
      height: 3,
      borderRadius: radii.pill,
      backgroundColor: c.glassBorderStrong,
    },
    phoneScreen: {
      flex: 1,
      width: '100%',
      marginVertical: 4,
      borderRadius: radii.xs,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    phoneHomeBar: {
      width: 14,
      height: 2.5,
      borderRadius: radii.pill,
      backgroundColor: c.textDim,
    },
    signalBridge: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    signalDotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    signalDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: c.primary,
    },
    signalDotFaint: { opacity: 0.3 },
    signalDotMid: { opacity: 0.65 },
    signalCenterWrap: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signalPulseRing: {
      position: 'absolute',
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 2,
      borderColor: c.primary,
    },
    signalBadge: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signalCaption: {
      fontSize: fontSizes['3xs'],
      color: c.primaryText,
      letterSpacing: 0.4,
      ...fonts.bold,
    },
    routerStage: {
      width: 72,
      height: 72,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    routerIllustrationImg: {
      width: 68,
      height: 68,
    },
    internetBadge: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: c.success,
      borderWidth: 2,
      borderColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    illustrationLabel: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      ...fonts.bold,
    },
    choiceStack: {
      gap: spacing.md,
    },
    choiceCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: spacing.lg,
      borderRadius: radii['2xl'],
      borderWidth: 1.5,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    choiceCardSelected: {
      borderColor: c.primary,
      backgroundColor: c.primaryBgSubtle,
    },
    choiceIcon: {
      width: 44,
      height: 44,
      borderRadius: radii.xl,
      backgroundColor: c.secondary,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    choiceIconSelected: {
      backgroundColor: c.primary,
    },
    radioOuter: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: c.glassBorderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    radioOuterSelected: {
      borderColor: c.primary,
      backgroundColor: c.primary,
    },
    radioInner: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.white,
    },
    choiceTextCol: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    choiceTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flexWrap: 'wrap',
    },
    choiceTitle: {
      fontSize: fontSizes.md,
      color: c.foreground,
      ...fonts.bold,
    },
    recommendedPill: {
      paddingHorizontal: 7,
      paddingVertical: spacing.xxs,
      borderRadius: radii.sm,
      backgroundColor: c.primary,
    },
    recommendedText: {
      fontSize: fontSizes['3xs'],
      color: c.white,
      ...fonts.bold,
    },
    choiceDesc: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      lineHeight: 18,
      ...fonts.regular,
    },
    tipsBox: {
      borderRadius: radii['2xl'],
      backgroundColor: c.secondary,
      paddingHorizontal: spacing.lg,
      paddingVertical: 14,
      gap: spacing.md,
    },
    tipsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    tipsHeaderText: {
      fontSize: fontSizes['3xs'],
      color: c.primaryText,
      letterSpacing: 0.7,
      ...fonts.extrabold,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    tipNumber: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
      flexShrink: 0,
    },
    tipNumberSuccess: {
      backgroundColor: c.successBgSubtle,
    },
    tipNumberText: {
      fontSize: fontSizes['2xs'],
      color: c.primaryText,
      ...fonts.extrabold,
    },
    tipNumberTextSuccess: {
      color: c.successText,
    },
    tipTitle: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      marginBottom: 2,
      ...fonts.bold,
    },
    tipDesc: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      lineHeight: 18,
      ...fonts.regular,
    },
    tipDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.glassBorder,
    },
    scanTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    rescanBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      height: 36,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    rescanText: {
      fontSize: fontSizes.xs,
      color: c.primaryText,
      ...fonts.bold,
    },
    centerCard: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      paddingVertical: 28,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      gap: 10,
    },
    centerCardTitle: {
      fontSize: fontSizes.md,
      color: c.foreground,
      textAlign: 'center',
      ...fonts.bold,
    },
    centerCardDesc: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 18,
      ...fonts.regular,
    },
    retryScanBtn: {
      marginTop: 6,
      paddingHorizontal: spacing.xl,
    },
    discoveredList: {
      gap: 10,
    },
    routerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: 14,
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    routerCardDanger: {
      borderColor: c.dangerBorderSubtle,
    },
    routerIcon: {
      width: 42,
      height: 42,
      borderRadius: radii.lg,
      backgroundColor: c.primaryBgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    routerIconDanger: {
      backgroundColor: c.dangerBgSubtle,
    },
    routerInfo: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    routerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    routerTitle: {
      fontSize: fontSizes.base,
      color: c.foreground,
      ...fonts.bold,
    },
    routerSub: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.medium,
    },
    versionPill: {
      paddingHorizontal: 6,
      paddingVertical: spacing.xxs,
      borderRadius: radii.sm,
    },
    versionPillSuccess: {
      backgroundColor: c.successBgSubtle,
    },
    versionPillDanger: {
      backgroundColor: c.dangerBgSubtle,
    },
    versionText: {
      fontSize: fontSizes['3xs'],
      ...fonts.bold,
    },
    versionTextSuccess: { color: c.successText },
    versionTextDanger: { color: c.dangerText },
    manualIpSection: {
      gap: 10,
      alignItems: 'center',
    },
    manualIpToggle: {
      paddingVertical: spacing.xs,
    },
    manualIpToggleText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.semibold,
    },
    manualIpRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      width: '100%',
    },
    monoInput: {
      flex: 1,
      marginBottom: 0,
      ...fonts.mono,
    },
    inlineNextBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: c.primary,
    },
    inlineNextText: {
      color: c.white,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    card: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      padding: spacing.lg,
    },
    fieldGap: {
      marginBottom: spacing.md,
    },
    passwordWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      position: 'relative',
    },
    passwordInput: {
      flex: 1,
      marginBottom: 0,
      paddingRight: 44,
    },
    eyeBtn: {
      position: 'absolute',
      right: 0,
      width: 42,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scanStickerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      marginTop: spacing.md,
      paddingVertical: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.primaryBorderSubtle,
      backgroundColor: c.primaryBgSubtle,
    },
    scanStickerText: {
      fontSize: fontSizes.xs,
      color: c.primaryText,
      ...fonts.bold,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
      backgroundColor: c.dangerBgSubtle,
      padding: 10,
      marginTop: spacing.md,
    },
    errorBannerText: {
      flex: 1,
      fontSize: fontSizes.xs,
      color: c.dangerText,
      lineHeight: 17,
      ...fonts.medium,
    },
    warningBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.warningBorderSubtle,
      backgroundColor: c.warningBgSubtle,
      padding: spacing.md,
    },
    warningBannerText: {
      flex: 1,
      fontSize: fontSizes.xs,
      color: c.foreground,
      lineHeight: 18,
      ...fonts.medium,
    },
    modelsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: spacing.lg,
    },
    modelChip: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    modelChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    modelChipText: {
      color: c.foreground,
      fontSize: fontSizes['2xs'],
      ...fonts.bold,
    },
    modelChipTextActive: {
      color: c.white,
    },
    scriptBox: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.inputBg,
      padding: 14,
    },
    scriptText: {
      fontSize: fontSizes['2xs'],
      color: c.foreground,
      lineHeight: 17,
      ...fonts.mono,
    },
    primaryBtn: {
      marginTop: spacing.lg,
      minHeight: 48,
    },
    actionBtn: {
      minHeight: 48,
    },
    actionsStack: {
      gap: 10,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      minHeight: 48,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
    },
    secondaryBtnText: {
      fontSize: fontSizes.sm,
      color: c.foreground,
      ...fonts.semibold,
    },
    stagesStack: {
      width: '100%',
      gap: 10,
      marginTop: spacing.sm,
    },
    stageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.glassBorder,
      backgroundColor: c.secondary,
      paddingHorizontal: spacing.md,
      paddingVertical: 11,
    },
    stageLabel: {
      flex: 1,
      fontSize: fontSizes.xs,
      color: c.foreground,
      ...fonts.semibold,
    },
    stageLabelPending: { color: c.textMuted },
    stageLabelError: { color: c.dangerText },
    resultCard: {
      borderRadius: radii['2xl'],
      borderWidth: 1,
      backgroundColor: c.cardBg,
      padding: spacing['2xl'],
      alignItems: 'center',
      gap: spacing.md,
    },
    resultCardSuccess: {
      borderColor: c.successBorderSubtle,
    },
    resultCardDanger: {
      borderColor: c.dangerBorderSubtle,
    },
    resultIconRing: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resultIconRingSuccess: { backgroundColor: c.successBgSubtle },
    resultIconRingDanger: { backgroundColor: c.dangerBgSubtle },
    resultTitle: {
      fontSize: fontSizes.xl,
      color: c.foreground,
      textAlign: 'center',
      ...fonts.bold,
    },
    resultDesc: {
      fontSize: fontSizes.sm,
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      ...fonts.regular,
    },
  });
