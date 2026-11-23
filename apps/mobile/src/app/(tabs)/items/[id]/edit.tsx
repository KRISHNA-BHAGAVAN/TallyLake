import React from 'react';
import { View, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toLocalDate } from '@tally-lake/core';
import { useAuth } from '../../../../auth/auth-context';
import { ItemFormScreen } from '../../../../components/inventory/ItemFormScreen';
import { ProfileHeader } from '../../../../components/book-profile/ProfileHeader';
import { formToUpdatePatch, itemToForm } from '../../../../inventory/item-form';
import {
  archiveItemLocal,
  findDuplicateName,
  setItemPhotoLocal,
  updateItemLocal,
} from '../../../../db/inventory-queries';
import { useItem, useSyncSoon } from '../../../../inventory/use-inventory';
import { deleteItemPhotoFile } from '../../../../inventory/item-photo';
import { colors } from '../../../../theme/tokens';

/** Edit every field except opening stock; owners can also delete the item. */
export default function EditItemScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item, loading } = useItem(id);
  const { user, business } = useAuth();
  const syncSoon = useSyncSoon();
  const isOwner = (user?.role ?? business?.role) !== 'STAFF';

  if (loading || !item) {
    return (
      <View style={styles.container}>
        <ProfileHeader title="Edit Item" topInset={insets.top} onBack={() => router.back()} />
        {loading ? <ActivityIndicator style={styles.loader} color={colors.brandPrimary} /> : null}
      </View>
    );
  }

  const noun = item.kind === 'SERVICE' ? 'service' : 'item';
  const confirmDelete = () =>
    Alert.alert(
      `Delete ${item.name}?`,
      `This ${noun} will be removed from your list and reports on all devices. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await archiveItemLocal(item);
            syncSoon();
            router.replace('/items');
          },
        },
      ]
    );

  return (
    <ItemFormScreen
      key={item.id}
      title={item.kind === 'SERVICE' ? 'Edit Service' : 'Edit Item'}
      initial={itemToForm(item, toLocalDate())}
      isEdit
      photoKey={item.id}
      onBack={() => router.back()}
      onDelete={isOwner ? confirmDelete : undefined}
      checkDuplicate={(name) => findDuplicateName(item.businessId, item.kind, name, item.id)}
      onSave={async (values) => {
        await updateItemLocal(item, formToUpdatePatch(values, item));
        if (values.photoUri !== item.photoUri) {
          await setItemPhotoLocal(item.id, values.photoUri);
          await deleteItemPhotoFile(item.photoUri);
        }
        syncSoon();
        router.back();
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  loader: { marginTop: 48 },
});
