import type { ItemFormErrors, ItemFormValues } from '../../inventory/item-form';

/** Props shared by every item form section. */
export interface SectionProps {
  values: ItemFormValues;
  errors: ItemFormErrors;
  set: <K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) => void;
}
