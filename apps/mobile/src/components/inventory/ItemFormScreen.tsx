import React, { useRef, useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TouchableOpacity,
  Text,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trash2 } from 'lucide-react-native';
import { toLocalDate } from '@tally-lake/core';
import { ProfileHeader } from '../book-profile/ProfileHeader';
import { SaveBar } from '../book-profile/SaveBar';
import { Input } from '../Input';
import { FormSection } from './FormSection';
import { ItemPhotoField } from './ItemPhotoField';
import { ItemUnitFields } from './ItemUnitFields';
import { ItemPriceFields } from './ItemPriceFields';
import { ItemStockFields } from './ItemStockFields';
import { ItemTaxFields } from './ItemTaxFields';
import { pickItemPhoto } from '../../inventory/item-photo';
import {
  validateItemForm,
  type ItemFormErrors,
  type ItemFormValues,
} from '../../inventory/item-form';
import { colors, spacing, typography } from '../../theme/tokens';

interface Props {
  title: string;
  initial: ItemFormValues;
  isEdit: boolean;
  /** Key used to name the photo file (item id, or a draft id). */
  photoKey: string;
  checkDuplicate: (name: string) => Promise<boolean>;
  onSave: (values: ItemFormValues) => Promise<void>;
  onBack: () => void;
  onDelete?: () => void;
}

/** Shared add / edit item form (products and services). */
export function ItemFormScreen(props: Props) {
  const { isEdit, initial } = props;
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const [values, setValues] = useState<ItemFormValues>(initial);
  const [errors, setErrors] = useState<ItemFormErrors>({});
  const [saving, setSaving] = useState(false);
  const isProduct = values.kind === 'PRODUCT';

  const set = <K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const handlePick = async (source: 'camera' | 'library') => {
    const res = await pickItemPhoto(props.photoKey, source);
    if (res.status === 'PICKED') set('photoUri', res.uri);
    else if (res.status === 'DENIED') {
      Alert.alert(
        'Permission needed',
        `Allow ${source === 'camera' ? 'camera' : 'photo'} access in Settings.`
      );
    } else if (res.status === 'UNAVAILABLE') {
      Alert.alert('Not available', 'Photo picking needs the latest development build of the app.');
    }
  };

  const handleSave = async () => {
    const duplicate = values.name.trim() ? await props.checkDuplicate(values.name) : false;
    const next = validateItemForm(values, {
      today: toLocalDate(),
      isEdit,
      duplicateName: duplicate,
    });
    setErrors(next);
    if (Object.keys(next).length > 0) {
      if (next.name) scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setSaving(true);
    try {
      await props.onSave(values);
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ProfileHeader title={props.title} topInset={insets.top} onBack={props.onBack} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <FormSection>
            <View style={styles.nameRow}>
              <Input
                containerStyle={styles.flex}
                label={isProduct ? 'Item Name' : 'Service Name'}
                required
                value={values.name}
                onChangeText={(t) => set('name', t)}
                placeholder={isProduct ? 'Enter item name here' : 'Enter service name here'}
                error={errors.name}
                maxLength={100}
                autoCapitalize="words"
                autoFocus={!isEdit}
              />
              <View style={styles.photo}>
                <ItemPhotoField
                  uri={values.photoUri}
                  onPick={handlePick}
                  onRemove={() => set('photoUri', null)}
                />
              </View>
            </View>
          </FormSection>
          <ItemUnitFields values={values} errors={errors} set={set} />
          <ItemPriceFields values={values} errors={errors} set={set} />
          {isProduct ? (
            <ItemStockFields values={values} errors={errors} set={set} isEdit={isEdit} />
          ) : null}
          <ItemTaxFields values={values} errors={errors} set={set} />
          {props.onDelete ? (
            <TouchableOpacity
              style={styles.delete}
              onPress={props.onDelete}
              accessibilityRole="button"
            >
              <Trash2 size={18} color={colors.statusDebit} />
              <Text style={styles.deleteText}>Delete {isProduct ? 'Item' : 'Service'}</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
        <SaveBar
          onPress={handleSave}
          loading={saving}
          bottomInset={insets.bottom}
          title={isEdit ? 'Save Changes' : isProduct ? 'Save Item' : 'Save Service'}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  flex: { flex: 1 },
  content: { paddingBottom: spacing.xxxl },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  photo: { paddingTop: spacing.lg, paddingRight: spacing.xs },
  delete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  deleteText: { ...typography.bodyMedium, color: colors.statusDebit, fontWeight: '700' },
});
