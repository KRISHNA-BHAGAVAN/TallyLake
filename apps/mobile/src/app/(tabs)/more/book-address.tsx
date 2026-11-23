import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapPin } from 'lucide-react-native';
import { useBookProfile } from '../../../business/use-book-profile';
import { validateAddressForm, type AddressForm } from '../../../business/book-profile-display';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { SaveBar } from '../../../components/book-profile/SaveBar';
import { Input } from '../../../components/Input';
import { colors, spacing } from '../../../theme/tokens';

const EMPTY: AddressForm = { addressBuilding: '', addressArea: '', pincode: '' };

export default function BookAddressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, save } = useBookProfile();
  const [form, setForm] = useState<AddressForm>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof AddressForm, string>>>({});
  const [saving, setSaving] = useState(false);
  const areaRef = useRef<TextInput>(null);
  const pinRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!profile) return;
    setForm({
      addressBuilding: profile.addressBuilding ?? '',
      // Older books only have a single-line address: offer it for editing
      addressArea: profile.addressArea ?? (profile.pincode ? '' : profile.address),
      pincode: profile.pincode ?? '',
    });
  }, [profile?.id]);

  const set = (key: keyof AddressForm) => (value: string) => {
    setForm((f) => ({ ...f, [key]: key === 'pincode' ? value.replace(/\D/g, '') : value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const handleSave = async () => {
    const next = validateAddressForm(form);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    try {
      await save({
        addressBuilding: form.addressBuilding.trim() || null,
        addressArea: form.addressArea.trim(),
        pincode: form.pincode.trim(),
      });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ProfileHeader title="Business Address" topInset={insets.top} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Input
            label="Flat / Building Number"
            value={form.addressBuilding}
            onChangeText={set('addressBuilding')}
            placeholder="e.g. 5-2-10/1, Sai Residency"
            leftIcon={<MapPin size={18} color={colors.textSecondary} />}
            maxLength={200}
            returnKeyType="next"
            onSubmitEditing={() => areaRef.current?.focus()}
          />
          <Input
            ref={areaRef}
            label="Area / Locality, City"
            required
            value={form.addressArea}
            onChangeText={set('addressArea')}
            placeholder="e.g. Bank Colony, Tuni"
            error={errors.addressArea}
            maxLength={300}
            returnKeyType="next"
            onSubmitEditing={() => pinRef.current?.focus()}
          />
          <Input
            ref={pinRef}
            label="Pincode"
            required
            value={form.pincode}
            onChangeText={set('pincode')}
            placeholder="e.g. 533401"
            keyboardType="number-pad"
            maxLength={6}
            error={errors.pincode}
            returnKeyType="done"
            onSubmitEditing={handleSave}
          />
        </ScrollView>
        <SaveBar onPress={handleSave} loading={saving} bottomInset={insets.bottom} />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.sm },
});
