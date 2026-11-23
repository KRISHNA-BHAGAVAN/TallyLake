import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShoppingCart, Package, Truck, Wrench, Factory, Store, Check } from 'lucide-react-native';
import { BUSINESS_TYPES, type BusinessType } from '@tally-lake/contracts';
import { useBookProfile } from '../../../business/use-book-profile';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { SaveBar } from '../../../components/book-profile/SaveBar';
import { colors, radii, spacing, typography } from '../../../theme/tokens';

const TYPE_STYLE: Record<BusinessType, { icon: typeof Store; color: string }> = {
  RETAILER: { icon: ShoppingCart, color: '#EA580C' },
  WHOLESALER: { icon: Package, color: '#059669' },
  DISTRIBUTOR: { icon: Truck, color: '#2563EB' },
  SERVICES: { icon: Wrench, color: '#DB2777' },
  MANUFACTURER: { icon: Factory, color: '#1F2937' },
  OTHER: { icon: Store, color: '#1E40AF' },
};

export default function BookTypeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, save } = useBookProfile();
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) setSelected(profile.businessType);
  }, [profile?.businessType]);

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await save({ businessType: selected });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ProfileHeader title="Business Type" topInset={insets.top} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.question}>What do you work as?</Text>
        <View style={styles.grid}>
          {BUSINESS_TYPES.map(({ code, label }) => {
            const { icon: Icon, color } = TYPE_STYLE[code];
            const active = selected === code;
            return (
              <TouchableOpacity
                key={code}
                style={[styles.tile, active && styles.tileActive]}
                onPress={() => setSelected(code)}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.iconCircle, { backgroundColor: color }]}>
                  <Icon size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.tileLabel} numberOfLines={2}>
                  {label}
                </Text>
                {active ? (
                  <Check size={16} color={colors.brandPrimary} style={styles.check} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
      <SaveBar
        onPress={handleSave}
        loading={saving}
        disabled={!selected || selected === profile?.businessType}
        bottomInset={insets.bottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  content: { padding: spacing.lg },
  question: { ...typography.headingMedium, color: colors.textPrimary, marginBottom: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPrimary,
  },
  tileActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandSoft },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: colors.textPrimary,
    marginLeft: spacing.sm,
    flex: 1,
  },
  check: { marginLeft: 4 },
});
