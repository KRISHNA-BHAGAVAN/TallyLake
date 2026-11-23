import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, CheckCircle2, Circle } from 'lucide-react-native';
import { BUSINESS_CATEGORIES } from '@tally-lake/contracts';
import { useBookProfile } from '../../../business/use-book-profile';
import { filterCategories } from '../../../business/book-profile-display';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { SaveBar } from '../../../components/book-profile/SaveBar';
import { colors, radii, spacing, typography } from '../../../theme/tokens';

export default function BookCategoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, save } = useBookProfile();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) setSelected(profile.businessCategory);
  }, [profile?.businessCategory]);

  const items = useMemo(() => filterCategories(BUSINESS_CATEGORIES, query), [query]);

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await save({ businessCategory: selected });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ProfileHeader title="Business Category" topInset={insets.top} onBack={() => router.back()} />
      <View style={styles.searchBox}>
        <Search size={18} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search category"
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
        />
      </View>
      <FlatList
        data={items}
        keyExtractor={(item) => item.code}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.empty}>No category matches. Try Other.</Text>}
        renderItem={({ item }) => {
          const active = item.code === selected;
          return (
            <TouchableOpacity
              style={styles.item}
              onPress={() => setSelected(item.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.itemText, active && styles.itemActive]}>{item.label}</Text>
              {active ? (
                <CheckCircle2 size={20} color={colors.brandPrimary} />
              ) : (
                <Circle size={20} color={colors.borderSubtle} />
              )}
            </TouchableOpacity>
          );
        }}
      />
      <SaveBar
        onPress={handleSave}
        loading={saving}
        disabled={!selected || selected === profile?.businessCategory}
        bottomInset={insets.bottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.bgSecondary,
  },
  searchInput: {
    ...typography.bodyLarge,
    flex: 1,
    paddingVertical: spacing.md,
    marginLeft: spacing.sm,
    color: colors.textPrimary,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  itemText: { ...typography.bodyLarge, color: colors.textPrimary, flex: 1 },
  itemActive: { color: colors.brandPrimary, fontWeight: '600' },
  empty: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
});
