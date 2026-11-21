import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typography } from '../theme/tokens';
import { convertCustomerToSupplier } from '../db/local-queries';
import { Customer } from '@tally-lake/contracts';

export interface CustomerToSupplierModalProps {
  visible: boolean;
  onClose: () => void;
  customer?: Customer | null;
  customerId?: string;
  customerName?: string;
  customerPhone?: string | null;
  customerPhotoUri?: string | null;
  onSuccess?: (supplierId: string) => void;
}

export function CustomerToSupplierModal({
  visible,
  onClose,
  customer,
  customerId,
  customerName,
  customerPhone,
  customerPhotoUri,
  onSuccess,
}: CustomerToSupplierModalProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [isConverting, setIsConverting] = useState(false);

  const effectiveId = customer?.id || customerId || '';
  const effectiveName = customer?.name || customerName || 'Party';
  const effectivePhone = customer?.phone || customerPhone || '';
  const effectivePhotoUri = (customer as any)?.photoUri || customerPhotoUri || null;

  const handleConfirm = async () => {
    if (!effectiveId) return;
    setIsConverting(true);
    try {
      const supplierId = await convertCustomerToSupplier(effectiveId);
      onClose();
      if (onSuccess) {
        onSuccess(supplierId);
      } else {
        Alert.alert(
          'Converted to Supplier',
          `${effectiveName} was successfully moved to Suppliers. All past ledger entries have been preserved.`,
          [
            {
              text: 'OK',
              onPress: () => {
                router.replace('/(tabs)/customers');
              },
            },
          ]
        );
      }
    } catch (err: any) {
      Alert.alert('Conversion Failed', err?.message || 'Could not convert customer to supplier.');
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheetContainer,
            { paddingBottom: Math.max(insets?.bottom ?? 0, 16) + spacing.md },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Header Title */}
          <Text style={styles.sheetTitle}>Change {effectiveName} to Supplier?</Text>

          {/* Party Identity Row */}
          <View style={styles.partyRow}>
            {effectivePhotoUri ? (
              <Image source={{ uri: effectivePhotoUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>{effectiveName.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={styles.partyInfo}>
              <Text style={styles.partyName} numberOfLines={1}>
                {effectiveName}
              </Text>
              {effectivePhone ? <Text style={styles.partyPhone}>{effectivePhone}</Text> : null}
            </View>
          </View>

          <View style={styles.divider} />

          {/* Reassurance Informational Text */}
          <Text style={styles.infoText}>
            {'All entries of ' +
              effectiveName +
              ' will be safely transferred from Customer to Supplier section'}
          </Text>

          {/* Sticky Green CHANGE Button */}
          <TouchableOpacity
            style={[styles.changeButton, isConverting ? styles.changeButtonDisabled : null]}
            activeOpacity={0.8}
            onPress={handleConfirm}
            disabled={isConverting}
          >
            {isConverting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.changeButtonText}>CHANGE</Text>
            )}
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    elevation: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  sheetTitle: {
    ...typography.headingMedium,
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.lg,
  },
  partyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.bgSecondary,
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1E40AF',
  },
  partyInfo: {
    marginLeft: spacing.md,
    flex: 1,
  },
  partyName: {
    ...typography.headingSmall,
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  partyPhone: {
    ...typography.bodyMedium,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.lg,
  },
  infoText: {
    ...typography.bodyMedium,
    fontSize: 14,
    color: '#334155',
    lineHeight: 22,
    marginBottom: spacing.xxl,
  },
  changeButton: {
    backgroundColor: '#0E8345',
    paddingVertical: 14,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeButtonDisabled: {
    opacity: 0.7,
  },
  changeButtonText: {
    ...typography.headingSmall,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
