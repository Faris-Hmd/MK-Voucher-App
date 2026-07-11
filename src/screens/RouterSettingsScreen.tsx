import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { provisionRestOfConfigAPI } from '../api';

export default function RouterSettingsScreen() {
  const { colors, styles } = useTheme();
  const [loading, setLoading] = useState(false);

  const handleProvision = async () => {
    Alert.alert(
      'Confirm Configuration',
      'This will provision the rest of configuration on the router, including Bridge, LAN, DHCP Server, DNS, NTP, Masquerade NAT, Hotspot Server, and TTL Anti-tethering rules. Do you want to proceed?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Proceed',
          onPress: async () => {
            try {
              setLoading(true);
              const response = await provisionRestOfConfigAPI();
              Alert.alert('Success', response.message || 'Router successfully provisioned!');
            } catch (err: any) {
              console.error('Provisioning failed:', err);
              Alert.alert('Error', err.message || 'Failed to provision configuration.');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  return (
    <ScrollView contentContainerStyle={localStyles.scrollContainer} style={{ backgroundColor: colors.background }}>
      <View style={[styles.card, localStyles.card]}>
        <View style={localStyles.headerContainer}>
          <View style={[localStyles.iconWrapper, { backgroundColor: 'rgba(99, 102, 241, 0.08)', borderColor: 'rgba(99, 102, 241, 0.2)' }]}>
            <Ionicons name="cog-outline" size={32} color={colors.primary} />
          </View>
          <Text style={[localStyles.title, { color: colors.foreground }]}>Router Provisioning</Text>
          <Text style={[localStyles.subtitle, { color: colors.textMuted }]}>
            On-Demand Cloud Setup
          </Text>
        </View>

        <View style={[localStyles.divider, { backgroundColor: colors.glassBorder }]} />

        <Text style={[localStyles.infoText, { color: colors.foreground }]}>
          Complete your router's setup by sending the local network configurations. This process is performed safely over the secure VPN tunnel.
        </Text>

        <View style={[localStyles.detailsCard, { backgroundColor: colors.inputBg, borderColor: colors.glassBorder }]}>
          <Text style={[localStyles.detailsTitle, { color: colors.foreground }]}>What will be configured:</Text>
          
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>Bridge Interface & LAN IP Address</Text>
          </View>
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>IP Pool & DHCP Server Network Setup</Text>
          </View>
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>DNS Cache & SNTP Network Time client</Text>
          </View>
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>NAT Masquerade & Firewall Rules</Text>
          </View>
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>Hotspot Captive Portal Server & Profiles</Text>
          </View>
          <View style={localStyles.detailRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#10b981" />
            <Text style={[localStyles.detailText, { color: colors.textMuted }]}>Tethering Prevention (TTL postrouting rules)</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.button,
            localStyles.provisionButton,
            { backgroundColor: colors.primary },
            loading && styles.buttonDisabled
          ]}
          onPress={handleProvision}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <View style={localStyles.buttonContent}>
              <Ionicons name="rocket-outline" size={20} color="#ffffff" />
              <Text style={localStyles.buttonText}>
                Provision Rest of Configuration
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  scrollContainer: {
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
    flexGrow: 1,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 3,
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 16,
  },
  infoText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  detailsCard: {
    width: '100%',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 24,
  },
  detailsTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4,
  },
  detailText: {
    fontSize: 13,
  },
  provisionButton: {
    width: '100%',
    height: 50,
    justifyContent: 'center',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 2,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
});
