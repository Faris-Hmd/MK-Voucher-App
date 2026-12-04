import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useTheme, useThemedStyles } from '../ThemeContext';
import { ColorPalette, fontSizes, fonts, radii, spacing } from '../theme';
import { supabase } from '../lib/supabase';
import {
  fetchPlansCatalogAPI,
  PlanCatalogItem,
  UserData,
} from '../api';
import BrandLogo from '../components/BrandLogo';
import PageHeaderCard from '../components/PageHeaderCard';
import ConfirmModal from '../components/ConfirmModal';

const WHATSAPP_NUMBER = '249966626693';

const FALLBACK_PLANS: PlanCatalogItem[] = [
  {
    id: 'basic',
    name: 'Basic',
    priceSdg: 30000,
    priceUsd: 5,
    days: 30,
    maxRouters: 1,
  },
  {
    id: 'pro',
    name: 'Pro',
    priceSdg: 50000,
    priceUsd: 8,
    days: 30,
    maxRouters: 5,
  },
  {
    id: 'max',
    name: 'Max',
    priceSdg: 80000,
    priceUsd: 13,
    days: 30,
    maxRouters: 20,
  },
];

interface PlansScreenProps {
  userEmail: string | null;
  userData?: UserData | null;
  routersCount?: number;
  isExpired?: boolean;
  onBack?: () => void;
  onRefreshStatus?: () => Promise<void>;
}

export default function PlansScreen({
  userEmail,
  userData,
  routersCount = 0,
  isExpired = false,
  onBack,
  onRefreshStatus,
}: PlansScreenProps) {
  const { mode, colors, toggleTheme } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  const [catalog, setCatalog] = useState<PlanCatalogItem[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('pro');
  const [userPicked, setUserPicked] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPlansCatalogAPI()
      .then((plans) => {
        if (active) setCatalog(plans);
      })
      .catch(() => {
        if (active) setCatalog([]);
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const plansList = useMemo(() => {
    const source = catalog.length > 0 ? catalog : FALLBACK_PLANS;
    return source.filter((p) => p.id.toLowerCase() !== 'free');
  }, [catalog]);

  const currentQuota = (userData?.quota || '').toLowerCase().trim();

  useEffect(() => {
    if (!userPicked && currentQuota && currentQuota !== 'free' && currentQuota !== 'expired') {
      const match = plansList.find((p) => p.id.toLowerCase() === currentQuota);
      if (match && match.maxRouters >= routersCount) {
        setSelectedPlanId(match.id);
        return;
      }
    }
    if (plansList.length > 0) {
      const currentSelected = plansList.find((p) => p.id === selectedPlanId);
      if (!currentSelected || currentSelected.maxRouters < routersCount) {
        const valid = plansList.find((p) => p.maxRouters >= routersCount);
        setSelectedPlanId(valid ? valid.id : '');
      }
    }
  }, [plansList, routersCount, currentQuota, userPicked, selectedPlanId]);

  const selectedPlan = plansList.find(
    (p) => p.id === selectedPlanId && p.maxRouters >= routersCount
  );

  const handleSelectPlan = (plan: PlanCatalogItem) => {
    if (plan.maxRouters < routersCount) return;
    setUserPicked(true);
    setSelectedPlanId(plan.id);
  };

  const handleOrderPlan = async () => {
    if (!selectedPlan) return;

    const actionWord = isExpired ? 'renew/order' : 'order';
    const message =
      `Hello MIKMAN Support, I would like to ${actionWord} the ${selectedPlan.name} (${selectedPlan.maxRouters} Routers).\n` +
      `Account Email: ${userEmail || ''}\n` +
      `Current Registered Routers: ${routersCount}\n\n` +
      `Please assist with the subscription setup.`;

    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Unable to Open',
        `Could not open the order link. Please contact support at +${WHATSAPP_NUMBER}.`
      );
    }
  };

  const handleCheckStatus = async () => {
    if (!onRefreshStatus) return;
    try {
      setCheckingStatus(true);
      await onRefreshStatus();
    } catch (e: any) {
      Alert.alert('Refresh Failed', e?.message || 'Could not check account status.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const confirmSignOut = async () => {
    try {
      setSigningOut(true);
      await GoogleSignin.signOut().catch(() => {});
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (e: any) {
      setSigningOut(false);
      setSignOutOpen(false);
      Alert.alert('Sign Out Failed', e?.message || 'Could not sign out. Please try again.');
    }
  };

  return (
    <View style={[s.root, isExpired && { paddingTop: insets.top }]}>
      {isExpired ? <StatusBar style={mode === 'dark' ? 'light' : 'dark'} /> : null}

      {/* Standalone Top Navbar when Subscription is Expired */}
      {isExpired ? (
        <View style={s.expiredNavbar}>
          <BrandLogo size={32} iconSize={17} showText textTitle="MIKMAN" subtitle="Plans" />
          <View style={s.expiredNavRight}>
            <TouchableOpacity onPress={toggleTheme} style={s.iconBtn} activeOpacity={0.75}>
              <Ionicons
                name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                size={19}
                color={colors.primaryText}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSignOutOpen(true)}
              style={s.signOutBtn}
              activeOpacity={0.75}
            >
              <Ionicons name="log-out-outline" size={14} color={colors.dangerText} />
              <Text style={s.signOutBtnText}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[
          s.container,
          { paddingBottom: Math.max(spacing['2xl'], insets.bottom + 16) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {!isExpired ? (
          <PageHeaderCard
            icon="card-outline"
            title="Plans"
            subtitle={userEmail || undefined}
            rightElement={
              onBack ? (
                <TouchableOpacity onPress={onBack} style={s.backBtn} activeOpacity={0.75}>
                  <Ionicons name="arrow-back" size={14} color={colors.foreground} />
                  <Text style={s.backBtnText}>Back</Text>
                </TouchableOpacity>
              ) : null
            }
          />
        ) : (
          <View style={s.expiredBanner}>
            <View style={s.expiredTopRow}>
              <View style={s.expiredTitleRow}>
                <Ionicons name="time-outline" size={17} color={colors.dangerText} />
                <Text style={s.expiredTitle}>Subscription Expired</Text>
              </View>
              {onRefreshStatus ? (
                <TouchableOpacity
                  onPress={handleCheckStatus}
                  disabled={checkingStatus}
                  style={s.refreshBtn}
                  activeOpacity={0.75}
                >
                  {checkingStatus ? (
                    <ActivityIndicator size="small" color={colors.primaryText} />
                  ) : (
                    <>
                      <Ionicons name="refresh-outline" size={13} color={colors.primaryText} />
                      <Text style={s.refreshBtnText}>Refresh</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
            </View>
            {userEmail ? (
              <Text style={s.expiredEmail} numberOfLines={1}>
                {userEmail}
              </Text>
            ) : null}
          </View>
        )}

        {/* Plans Selector */}
        {loadingPlans ? (
          <View style={s.loadingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <View style={s.plansList}>
            {plansList.map((plan) => {
              const isTooSmall = plan.maxRouters < routersCount;
              const isSelected = selectedPlanId === plan.id && !isTooSmall;
              const isCurrent =
                !isExpired && currentQuota === plan.id.toLowerCase().trim();
              const isPopular = plan.id.toLowerCase() === 'pro';
              const priceUsd = Math.round(
                plan.priceUsd ?? (plan.priceSdg ? plan.priceSdg / 6000 : 0)
              );

              return (
                <TouchableOpacity
                  key={plan.id}
                  activeOpacity={isTooSmall ? 1 : 0.8}
                  onPress={() => handleSelectPlan(plan)}
                  style={[
                    s.planCard,
                    isSelected && s.planCardSelected,
                    isTooSmall && s.planCardDisabled,
                  ]}
                >
                  <View style={s.planMainRow}>
                    {/* Selection Indicator */}
                    <View style={s.radioWrap}>
                      {isTooSmall ? (
                        <Ionicons name="alert-circle-outline" size={20} color={colors.dangerText} />
                      ) : isSelected ? (
                        <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                      ) : (
                        <View style={s.radioEmpty} />
                      )}
                    </View>

                    {/* Plan Name + Router Capacity */}
                    <View style={s.planInfo}>
                      <View style={s.nameRow}>
                        <Text style={s.planName} numberOfLines={1}>
                          {plan.name}
                        </Text>
                        {isCurrent ? (
                          <View style={s.currentBadge}>
                            <Text style={s.currentBadgeText}>CURRENT</Text>
                          </View>
                        ) : isPopular ? (
                          <View style={s.popularBadge}>
                            <Text style={s.popularBadgeText}>POPULAR</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={s.capRow}>
                        <Ionicons
                          name="server-outline"
                          size={13}
                          color={isTooSmall ? colors.dangerText : colors.primaryText}
                        />
                        <Text
                          style={[
                            s.capText,
                            isTooSmall && s.capTextDanger,
                          ]}
                        >
                          {plan.maxRouters === 1
                            ? '1 Router'
                            : `Up to ${plan.maxRouters} Routers`}
                        </Text>
                      </View>
                    </View>

                    {/* Price */}
                    <View style={s.priceCol}>
                      <Text style={s.priceVal}>${priceUsd}</Text>
                      <Text style={s.pricePeriod}>/ {plan.days}d</Text>
                    </View>
                  </View>

                  {isTooSmall ? (
                    <View style={s.capacityWarning}>
                      <Text style={s.capacityWarningText}>
                        You currently have {routersCount} routers registered
                      </Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Order CTA */}
        {!loadingPlans ? (
          <TouchableOpacity
            onPress={handleOrderPlan}
            disabled={!selectedPlan}
            activeOpacity={0.85}
            style={[s.orderBtn, !selectedPlan && s.btnDisabled]}
          >
            <Text style={s.orderBtnText}>
              {selectedPlan ? `Order ${selectedPlan.name}` : 'Order Plan'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={colors.white} />
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <ConfirmModal
        visible={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        onConfirm={confirmSignOut}
        title="Sign Out"
        message="Are you sure you want to sign out from MIKMAN?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        variant="danger"
        icon="log-out-outline"
        busy={signingOut}
      />
    </View>
  );
}

const makeStyles = (c: ColorPalette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: c.background,
    },
    scroll: {
      flex: 1,
      backgroundColor: c.background,
    },
    container: {
      padding: spacing.md,
    },
    expiredNavbar: {
      height: 52,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.glassBorder,
      backgroundColor: c.headerBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    expiredNavRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    iconBtn: {
      padding: spacing.xs,
    },
    signOutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      height: 30,
      borderRadius: radii.md,
      backgroundColor: c.dangerBgSubtle,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
    },
    signOutBtnText: {
      color: c.dangerText,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      height: 30,
      borderRadius: radii.md,
      backgroundColor: c.secondary,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    backBtnText: {
      color: c.foreground,
      fontSize: fontSizes.xs,
      ...fonts.bold,
    },
    expiredBanner: {
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
      backgroundColor: c.dangerBgSubtle,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: spacing.md,
      gap: 4,
    },
    expiredTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    expiredTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    expiredTitle: {
      fontSize: fontSizes.base,
      color: c.dangerText,
      ...fonts.extrabold,
    },
    expiredEmail: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.medium,
    },
    refreshBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingHorizontal: 10,
      height: 28,
      minWidth: 78,
      borderRadius: radii.md,
      backgroundColor: c.cardBg,
      borderWidth: 1,
      borderColor: c.primaryBorderSubtle,
    },
    refreshBtnText: {
      fontSize: fontSizes['2xs'],
      color: c.primaryText,
      ...fonts.bold,
    },
    loadingBox: {
      paddingVertical: 48,
      alignItems: 'center',
    },
    plansList: {
      gap: 10,
    },
    planCard: {
      borderRadius: radii.xl,
      borderWidth: 1.5,
      borderColor: c.glassBorder,
      backgroundColor: c.cardBg,
      paddingHorizontal: 14,
      paddingVertical: 14,
      gap: 10,
    },
    planCardSelected: {
      borderColor: c.primary,
      backgroundColor: c.cardBg,
    },
    planCardDisabled: {
      opacity: 0.55,
    },
    planMainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    radioWrap: {
      width: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioEmpty: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.75,
      borderColor: c.glassBorderStrong,
    },
    planInfo: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flexWrap: 'wrap',
    },
    planName: {
      fontSize: fontSizes.md,
      color: c.foreground,
      ...fonts.extrabold,
    },
    currentBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radii.xs,
      backgroundColor: c.successBgSubtle,
      borderWidth: 1,
      borderColor: c.successBorderSubtle,
    },
    currentBadgeText: {
      fontSize: 9,
      color: c.successText,
      letterSpacing: 0.4,
      ...fonts.extrabold,
    },
    popularBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radii.xs,
      backgroundColor: c.primaryBgSubtle,
      borderWidth: 1,
      borderColor: c.primaryBorderSubtle,
    },
    popularBadgeText: {
      fontSize: 9,
      color: c.primaryText,
      letterSpacing: 0.4,
      ...fonts.extrabold,
    },
    capRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    capText: {
      fontSize: fontSizes.xs,
      color: c.textMuted,
      ...fonts.semibold,
    },
    capTextDanger: {
      color: c.dangerText,
    },
    priceCol: {
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    priceVal: {
      fontSize: fontSizes.xl,
      color: c.foreground,
      fontVariant: ['tabular-nums'],
      ...fonts.extrabold,
    },
    pricePeriod: {
      fontSize: fontSizes['3xs'],
      color: c.textMuted,
      ...fonts.medium,
    },
    capacityWarning: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.md,
      backgroundColor: c.dangerBgSubtle,
      borderWidth: 1,
      borderColor: c.dangerBorderSubtle,
    },
    capacityWarningText: {
      fontSize: fontSizes['2xs'],
      color: c.dangerText,
      ...fonts.semibold,
    },
    orderBtn: {
      marginTop: spacing.lg,
      width: '100%',
      height: 48,
      borderRadius: radii.xl,
      backgroundColor: c.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    btnDisabled: {
      opacity: 0.45,
    },
    orderBtnText: {
      color: c.white,
      fontSize: fontSizes.base,
      ...fonts.bold,
    },
  });
