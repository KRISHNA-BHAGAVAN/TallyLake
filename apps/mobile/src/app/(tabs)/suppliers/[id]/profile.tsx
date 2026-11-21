import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Share } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Phone,
  MapPin,
  FileText,
  Trash2,
  Share2,
  ArrowLeftRight,
} from 'lucide-react-native';
import { useAuth } from '../../../../auth/auth-context';
import {
  getLocalSupplierById,
  deleteSupplier,
  convertSupplierToCustomer,
} from '../../../../db/local-queries';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { Supplier, formatStructuredAddress } from '@tally-lake/contracts';

export default function SupplierProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSupplier = useCallback(async () => {
    if (!id) return;
    try {
      const data = await getLocalSupplierById(id);
      setSupplier(data);
    } catch (e) {
      console.error('Failed to load supplier profile:', e);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadSupplier();
    }, [loadSupplier])
  );

  const handleShareCard = async () => {
    if (!supplier) return;
    const cardText = [
      `💼 Supplier Profile: ${supplier.name}`,
      supplier.phone ? `📞 Phone: ${supplier.phone}` : null,
      supplier.address ? `📍 Address: ${supplier.address}` : null,
      supplier.gstin ? `🏛️ GSTIN: ${supplier.gstin}` : null,
      supplier.notes ? `📝 Notes: ${supplier.notes}` : null,
      `Business: ${business?.name || 'Tally Lake'}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await Share.share({ message: cardText });
    } catch (e) {
      console.error('Failed to share:', e);
    }
  };

  const handleConvertToCustomer = () => {
    if (!supplier) return;
    Alert.alert(
      'Change to Customer',
      `Are you sure you want to change ${supplier.name} to a Customer? All past transactions will be preserved under Customer Khata.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change to Customer',
          onPress: async () => {
            try {
              const customerId = await convertSupplierToCustomer(id!);
              Alert.alert('Converted', `${supplier.name} is now a Customer.`, [
                {
                  text: 'View Customer',
                  onPress: () => router.replace(`/customers/${customerId}`),
                },
              ]);
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to convert supplier to customer.');
            }
          },
        },
      ]
    );
  };

  const handleDelete = () => {
    if (!supplier) return;
    Alert.alert(
      'Delete Supplier',
      `Are you sure you want to delete ${supplier.name}? Historical transactions will be archived.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSupplier(id!);
              router.replace('/customers?tab=suppliers');
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete supplier.');
            }
          },
        },
      ]
    );
  };

  const initials = supplier?.name
    ? supplier.name
        .split(' ')
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'S';

  const formattedAddress = (supplier as any)?.buildingNumber
    ? formatStructuredAddress({
        buildingNumber: (supplier as any).buildingNumber,
        areaLocality: (supplier as any).areaLocality,
        city: (supplier as any).city,
        state: (supplier as any).state,
        pincode: (supplier as any).pincode,
      })
    : supplier?.address || 'Not provided';

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="supplier-profile-back-btn"
        >
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Supplier Profile</Text>
        <TouchableOpacity onPress={handleShareCard} style={styles.backBtn}>
          <Share2 size={20} color={colors.brandPrimary} strokeWidth={2} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
      >
        {/* Avatar & Name */}
        <View style={styles.profileHeaderCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name}>{supplier?.name || 'Supplier'}</Text>
          <View style={styles.supplierBadge}>
            <Text style={styles.supplierBadgeText}>SUPPLIER</Text>
          </View>
        </View>

        {/* Info Rows */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Contact & Business Details</Text>

          <View style={styles.infoRow}>
            <Phone size={18} color={colors.textSecondary} />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>Phone Number</Text>
              <Text style={styles.infoValue}>{supplier?.phone || 'Not provided'}</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <MapPin size={18} color={colors.textSecondary} />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>Address</Text>
              <Text style={styles.infoValue}>{formattedAddress}</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <FileText size={18} color={colors.textSecondary} />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>GSTIN</Text>
              <Text style={styles.infoValue}>{supplier?.gstin || 'Not provided'}</Text>
            </View>
          </View>
        </View>

        {/* Role Conversion & Actions */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Account Actions</Text>

          <TouchableOpacity
            style={styles.actionRow}
            onPress={handleConvertToCustomer}
            activeOpacity={0.7}
            testID="supplier-convert-to-customer-btn"
          >
            <ArrowLeftRight size={20} color={colors.brandPrimary} />
            <View style={styles.actionCol}>
              <Text style={styles.actionTitle}>Change to Customer</Text>
              <Text style={styles.actionSubtitle}>
                Move ledger entries to customer khata safely
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionRow, styles.deleteRow]}
            onPress={handleDelete}
            activeOpacity={0.7}
            testID="supplier-delete-btn"
          >
            <Trash2 size={20} color={colors.statusDebit} />
            <View style={styles.actionCol}>
              <Text style={[styles.actionTitle, { color: colors.statusDebit }]}>
                Delete Supplier
              </Text>
              <Text style={styles.actionSubtitle}>Soft delete and archive this supplier</Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: spacing.xs,
  },
  headerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
  },
  profileHeaderCard: {
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.lg,
    padding: spacing.xl,
    alignItems: 'center',
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 24,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  name: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  supplierBadge: {
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.xs,
  },
  supplierBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  card: {
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  infoCol: {
    flex: 1,
  },
  infoLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
  },
  infoValue: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  deleteRow: {
    borderBottomWidth: 0,
    marginTop: 4,
  },
  actionCol: {
    flex: 1,
  },
  actionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  actionSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
});
