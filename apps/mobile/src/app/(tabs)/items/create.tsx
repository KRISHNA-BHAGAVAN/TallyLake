import React, { useMemo } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { toLocalDate } from '@tally-lake/core';
import { useAuth } from '../../../auth/auth-context';
import { ItemFormScreen } from '../../../components/inventory/ItemFormScreen';
import { emptyItemForm, formToCreateInput } from '../../../inventory/item-form';
import { createItemLocal, findDuplicateName } from '../../../db/inventory-queries';
import { useSyncSoon } from '../../../inventory/use-inventory';
import { generateUUID } from '../../../utils/uuid';

/** Add Item / Add Service. `?kind=SERVICE` opens the service form. */
export default function CreateItemScreen() {
  const router = useRouter();
  const { kind: kindParam } = useLocalSearchParams<{ kind?: string }>();
  const kind = kindParam === 'SERVICE' ? 'SERVICE' : 'PRODUCT';
  const { business } = useAuth();
  const syncSoon = useSyncSoon();
  const draftKey = useMemo(() => `draft-${generateUUID()}`, []);
  const initial = useMemo(() => emptyItemForm(kind, toLocalDate()), [kind]);
  const businessId = business?.id;

  return (
    <ItemFormScreen
      key={kind}
      title={kind === 'SERVICE' ? 'Add Service' : 'Add Item'}
      initial={initial}
      isEdit={false}
      photoKey={draftKey}
      onBack={() => router.back()}
      checkDuplicate={(name) =>
        businessId ? findDuplicateName(businessId, kind, name) : Promise.resolve(false)
      }
      onSave={async (values) => {
        if (!businessId) throw new Error('No active business book');
        const item = await createItemLocal(formToCreateInput(values, businessId));
        syncSoon();
        router.replace({ pathname: '/items/[id]', params: { id: item.id } });
      }}
    />
  );
}
