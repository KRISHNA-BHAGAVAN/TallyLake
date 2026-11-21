import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Check } from 'lucide-react-native';
import { getLocalCustomerById, updateCustomerAddress } from '../../../../db/local-queries';
import { Input } from '../../../../components/Input';
import { Button } from '../../../../components/Button';
import { colors, radii, spacing } from '../../../../theme/tokens';
import { validateAddressForm, AddressValidationInput } from '../../../../utils/validation';
import { StructuredAddress, formatStructuredAddress } from '@tally-lake/contracts';

export default function CustomerAddressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Billing address state
  const [flatBuilding, setFlatBuilding] = useState('');
  const [areaLocality, setAreaLocality] = useState('');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');

  // Shipping toggle & fields
  const [shippingSameAsBilling, setShippingSameAsBilling] = useState(true);
  const [shippingFlatBuilding, setShippingFlatBuilding] = useState('');
  const [shippingAreaLocality, setShippingAreaLocality] = useState('');
  const [shippingPincode, setShippingPincode] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingState, setShippingState] = useState('');

  // Validation errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    async function loadCustomer() {
      if (!id) return;
      try {
        setLoading(true);
        const cust = await getLocalCustomerById(id);
        if (cust) {
          const anyCust = cust as any;
          if (anyCust.buildingNumber || anyCust.building_number) {
            setFlatBuilding(anyCust.buildingNumber || anyCust.building_number || '');
            setAreaLocality(anyCust.areaLocality || anyCust.area_locality || '');
            setPincode(anyCust.pincode || '');
            setCity(anyCust.city || '');
            setState(anyCust.state || '');
            setShippingSameAsBilling(
              anyCust.shippingSameAsBilling !== undefined
                ? Boolean(anyCust.shippingSameAsBilling)
                : anyCust.shipping_same_as_billing !== undefined
                  ? Boolean(anyCust.shipping_same_as_billing)
                  : true
            );
          } else if (cust.address) {
            setFlatBuilding(cust.address);
          }

          if (anyCust.shippingAddress || anyCust.shipping_address) {
            const shipAddr = anyCust.shippingAddress || anyCust.shipping_address;
            setShippingSameAsBilling(false);
            setShippingFlatBuilding(shipAddr);
          }
        }
      } catch {
        Alert.alert('Error', 'Unable to load customer information.');
      } finally {
        setLoading(false);
      }
    }
    loadCustomer();
  }, [id]);

  const handlePincodeChange = (text: string) => {
    const cleaned = text.replace(/\D/g, '').slice(0, 6);
    setPincode(cleaned);
    if (errors.pincode) {
      setErrors((prev) => ({ ...prev, pincode: undefined as any }));
    }
  };

  const handleShippingPincodeChange = (text: string) => {
    const cleaned = text.replace(/\D/g, '').slice(0, 6);
    setShippingPincode(cleaned);
    if (errors.shippingPincode) {
      setErrors((prev) => ({ ...prev, shippingPincode: undefined as any }));
    }
  };

  const handleSave = async () => {
    if (!id) return;

    const validationInput: AddressValidationInput = {
      flatBuilding,
      areaLocality,
      pincode,
      city,
      state,
      shippingSameAsBilling,
      shippingFlatBuilding,
      shippingAreaLocality,
      shippingPincode,
      shippingCity,
      shippingState,
    };

    const result = validateAddressForm(validationInput);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setSaving(true);
    setErrors({});

    try {
      const shippingAddressFormatted = shippingSameAsBilling
        ? undefined
        : formatStructuredAddress({
            flatBuilding: shippingFlatBuilding,
            areaLocality: shippingAreaLocality,
            city: shippingCity,
            state: shippingState,
            pincode: shippingPincode,
          });

      const structuredData: StructuredAddress = {
        flatBuilding: flatBuilding.trim(),
        areaLocality: areaLocality.trim(),
        pincode: pincode.trim(),
        city: city.trim(),
        state: state.trim(),
        shippingSameAsBilling,
        shippingAddress: shippingAddressFormatted || null,
      };

      await updateCustomerAddress(id, structuredData);

      Alert.alert('Success', 'Customer address saved successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch {
      Alert.alert('Error', 'Failed to save customer address. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  const topInset = Math.max(insets?.top ?? 0, 16) + spacing.xs;
  const bottomInset = Math.max(insets?.bottom ?? 0, 16);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* 1. App Bar Header */}
      <View style={[styles.header, { paddingTop: topInset }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Customer Address</Text>
      </View>

      {/* 2. Scrollable Form */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomInset + 80 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionTitle}>Billing address</Text>

        <Input
          label="Flat / Building Number"
          placeholder="D.no 102, prime castle"
          value={flatBuilding}
          onChangeText={(val) => {
            setFlatBuilding(val);
            if (errors.flatBuilding)
              setErrors((prev) => ({ ...prev, flatBuilding: undefined as any }));
          }}
          error={errors.flatBuilding}
          autoCapitalize="words"
        />

        <Input
          label="Area / Locality"
          placeholder="bachupally"
          value={areaLocality}
          onChangeText={(val) => {
            setAreaLocality(val);
            if (errors.areaLocality)
              setErrors((prev) => ({ ...prev, areaLocality: undefined as any }));
          }}
          error={errors.areaLocality}
          autoCapitalize="words"
        />

        <Input
          label="Pincode"
          placeholder="500090"
          value={pincode}
          onChangeText={handlePincodeChange}
          error={errors.pincode}
          keyboardType="number-pad"
          maxLength={6}
        />

        <View style={styles.sideBySideRow}>
          <View style={styles.flexHalf}>
            <Input
              label="City"
              placeholder="Nizampet"
              value={city}
              onChangeText={(val) => {
                setCity(val);
                if (errors.city) setErrors((prev) => ({ ...prev, city: undefined as any }));
              }}
              error={errors.city}
              autoCapitalize="words"
            />
          </View>
          <View style={styles.flexHalf}>
            <Input
              label="State"
              placeholder="Telangana"
              value={state}
              onChangeText={(val) => {
                setState(val);
                if (errors.state) setErrors((prev) => ({ ...prev, state: undefined as any }));
              }}
              error={errors.state}
              autoCapitalize="words"
            />
          </View>
        </View>

        {/* Checkbox: Shipping address same as billing */}
        <TouchableOpacity
          style={styles.checkboxRow}
          activeOpacity={0.8}
          onPress={() => setShippingSameAsBilling((prev) => !prev)}
        >
          <View style={[styles.checkboxBox, shippingSameAsBilling && styles.checkboxBoxChecked]}>
            {shippingSameAsBilling && <Check size={16} color="#FFFFFF" strokeWidth={3} />}
          </View>
          <Text style={styles.checkboxLabel}>Shipping address same as billing address?</Text>
        </TouchableOpacity>

        {/* Dynamic Shipping Address Fields */}
        {!shippingSameAsBilling && (
          <View style={styles.shippingSection}>
            <Text style={styles.sectionTitle}>Shipping address</Text>

            <Input
              label="Flat / Building Number"
              placeholder="Enter shipping flat / building"
              value={shippingFlatBuilding}
              onChangeText={(val) => {
                setShippingFlatBuilding(val);
                if (errors.shippingFlatBuilding)
                  setErrors((prev) => ({ ...prev, shippingFlatBuilding: undefined as any }));
              }}
              error={errors.shippingFlatBuilding}
              autoCapitalize="words"
            />

            <Input
              label="Area / Locality"
              placeholder="Enter shipping area / locality"
              value={shippingAreaLocality}
              onChangeText={(val) => {
                setShippingAreaLocality(val);
                if (errors.shippingAreaLocality)
                  setErrors((prev) => ({ ...prev, shippingAreaLocality: undefined as any }));
              }}
              error={errors.shippingAreaLocality}
              autoCapitalize="words"
            />

            <Input
              label="Pincode"
              placeholder="Enter 6-digit pincode"
              value={shippingPincode}
              onChangeText={handleShippingPincodeChange}
              error={errors.shippingPincode}
              keyboardType="number-pad"
              maxLength={6}
            />

            <View style={styles.sideBySideRow}>
              <View style={styles.flexHalf}>
                <Input
                  label="City"
                  placeholder="Shipping City"
                  value={shippingCity}
                  onChangeText={(val) => {
                    setShippingCity(val);
                    if (errors.shippingCity)
                      setErrors((prev) => ({ ...prev, shippingCity: undefined as any }));
                  }}
                  error={errors.shippingCity}
                  autoCapitalize="words"
                />
              </View>
              <View style={styles.flexHalf}>
                <Input
                  label="State"
                  placeholder="Shipping State"
                  value={shippingState}
                  onChangeText={(val) => {
                    setShippingState(val);
                    if (errors.shippingState)
                      setErrors((prev) => ({ ...prev, shippingState: undefined as any }));
                  }}
                  error={errors.shippingState}
                  autoCapitalize="words"
                />
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* 3. Sticky Footer Action Bar */}
      <View style={[styles.footer, { paddingBottom: bottomInset }]}>
        <Button
          title="SAVE"
          variant="brand"
          onPress={handleSave}
          loading={saving}
          disabled={saving}
          style={styles.saveButton}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
  },
  header: {
    backgroundColor: '#0D52BA',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  backButton: {
    marginRight: spacing.md,
    padding: 2,
  },
  headerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sectionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  sideBySideRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flexHalf: {
    flex: 1,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: radii.xs,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    backgroundColor: 'transparent',
  },
  checkboxBoxChecked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  checkboxLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  shippingSection: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bgPrimary,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  saveButton: {
    width: '100%',
    height: 48,
    borderRadius: radii.md,
  },
});
