import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  User,
  Phone,
  Store,
  MapPin,
  LayoutGrid,
  Tag,
  FileText,
  Landmark,
  CloudOff,
  Lock,
} from 'lucide-react-native';
import { normalizeGstin } from '@tally-lake/contracts';
import { useBookProfile } from '../../../business/use-book-profile';
import { pickBookLogo, deleteBookLogoFile } from '../../../business/book-logo';
import {
  displayOwnerName,
  registeredNumber,
  categoryText,
  typeText,
  bankSummary,
  validateRequiredName,
  validateBusinessName,
  validateOptionalGstin,
} from '../../../business/book-profile-display';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { ProfileRow, SectionTitle, RowDivider } from '../../../components/book-profile/ProfileRow';
import { BookLogo } from '../../../components/book-profile/BookLogo';
import { EditTextSheet } from '../../../components/book-profile/EditTextSheet';
import { colors, spacing, typography } from '../../../theme/tokens';

type Sheet = 'owner' | 'business' | 'gstin' | null;

export default function BookProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, loading, canEdit, user, save, saveOwnerName, saveLogo } = useBookProfile();
  const [sheet, setSheet] = useState<Sheet>(null);

  if (loading || !profile) {
    return (
      <View style={styles.container}>
        <ProfileHeader title="Book Profile" topInset={insets.top} onBack={() => router.back()} />
        <ActivityIndicator style={styles.loader} color={colors.brandPrimary} />
      </View>
    );
  }

  const ownerName = displayOwnerName(profile, user?.name);
  const edit = (target: Sheet) => (canEdit ? () => setSheet(target) : undefined);
  const go = (path: string) => (canEdit ? () => router.push(path as never) : undefined);

  const handlePick = async (source: 'camera' | 'library') => {
    const res = await pickBookLogo(profile.id, source);
    if (res.status === 'PICKED') {
      const old = profile.logoUri;
      await saveLogo(res.uri);
      if (old && old !== res.uri) await deleteBookLogoFile(old);
    } else if (res.status === 'DENIED') {
      Alert.alert(
        'Permission needed',
        `Allow ${source === 'camera' ? 'camera' : 'photo'} access in Settings to set a book photo.`
      );
    } else if (res.status === 'UNAVAILABLE') {
      Alert.alert('Not available', 'Photo picking needs the latest development build of the app.');
    }
  };

  const handleRemoveLogo = async () => {
    const old = profile.logoUri;
    await saveLogo(null);
    await deleteBookLogoFile(old);
  };

  return (
    <View style={styles.container}>
      <ProfileHeader title="Book Profile" topInset={insets.top} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}>
        <BookLogo
          uri={profile.logoUri}
          editable={canEdit}
          onPick={handlePick}
          onRemove={handleRemoveLogo}
        />

        {!canEdit ? (
          <Notice icon={Lock} text="Only the book owner can edit this profile." />
        ) : profile.isDirty ? (
          <Notice
            icon={CloudOff}
            text="Changes saved on this phone. They will sync when you are online."
          />
        ) : null}

        <SectionTitle title="Personal info" />
        <ProfileRow
          icon={User}
          label="Name"
          value={ownerName}
          onPress={edit('owner')}
          testID="row-owner-name"
        />
        <RowDivider />
        <ProfileRow
          icon={Phone}
          label="Registered number"
          value={registeredNumber(user?.phone, profile.phone)}
          readOnly
        />
        <RowDivider />
        <ProfileRow
          icon={Store}
          label="Business name"
          value={profile.name}
          onPress={edit('business')}
        />

        <SectionTitle title="Business info" />
        <ProfileRow
          icon={MapPin}
          label="Business address"
          value={profile.address}
          onPress={go('/more/book-address')}
        />
        <RowDivider />
        <ProfileRow
          icon={LayoutGrid}
          label="Business category"
          value={categoryText(profile.businessCategory)}
          onPress={go('/more/book-category')}
        />
        <RowDivider />
        <ProfileRow
          icon={Tag}
          label="Business type"
          value={typeText(profile.businessType)}
          onPress={go('/more/book-type')}
        />

        <SectionTitle title="Financial info" />
        <ProfileRow
          icon={FileText}
          label="GSTIN"
          value={profile.gstin}
          emptyAction="Add details"
          onPress={edit('gstin')}
        />
        <RowDivider />
        <ProfileRow
          icon={Landmark}
          label="Bank account"
          value={bankSummary(profile)}
          emptyAction="Add details"
          onPress={go('/more/book-bank')}
        />
      </ScrollView>

      <EditTextSheet
        visible={sheet === 'owner'}
        title="Your name"
        label="Name"
        initialValue={ownerName}
        placeholder="e.g. Ramesh Kumar"
        maxLength={100}
        validate={(v) => validateRequiredName(v, 'your name')}
        onSave={saveOwnerName}
        onClose={() => setSheet(null)}
      />
      <EditTextSheet
        visible={sheet === 'business'}
        title="Business name"
        label="Business name"
        initialValue={profile.name}
        placeholder="e.g. Sri Krishna Foods"
        maxLength={200}
        validate={validateBusinessName}
        onSave={(name) => save({ name }).then(() => undefined)}
        onClose={() => setSheet(null)}
      />
      <EditTextSheet
        visible={sheet === 'gstin'}
        title="GSTIN"
        label="GST identification number"
        initialValue={profile.gstin ?? ''}
        placeholder="e.g. 29AAGCB7383J1Z4"
        hint="15 characters. Printed on your invoices."
        maxLength={15}
        autoCapitalize="characters"
        format={normalizeGstin}
        validate={validateOptionalGstin}
        allowClear
        onSave={(gstin) => save({ gstin: gstin || null }).then(() => undefined)}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

function Notice({ icon: Icon, text }: { icon: typeof Lock; text: string }) {
  return (
    <View style={styles.notice}>
      <Icon size={16} color={colors.textSecondary} />
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgSecondary },
  loader: { marginTop: spacing.xxxl },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.statusWarningSoft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  noticeText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginLeft: spacing.sm,
    flex: 1,
  },
});
