import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Check } from 'lucide-react-native';
import { BusinessBook } from '../../auth/auth-context';
import { spacing } from '../../theme/tokens';

const AVATAR_COLORS = ['#0D47A1', '#1976D2', '#0284C7', '#0F766E', '#4338CA', '#D97706'];

interface BusinessBookRowProps {
  item: BusinessBook;
  index: number;
  isActive: boolean;
  isSwitching: boolean;
  onSelect: (book: BusinessBook) => void;
}

export function BusinessBookRow({
  item,
  index,
  isActive,
  isSwitching,
  onSelect,
}: BusinessBookRowProps) {
  const getInitials = (name: string): string => {
    if (!name) return 'BK';
    const words = name.trim().split(/\s+/);
    if (words.length >= 2) {
      return (words[0]![0]! + words[1]![0]!).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const avatarBg = AVATAR_COLORS[index % AVATAR_COLORS.length];

  return (
    <TouchableOpacity
      style={styles.bookRow}
      activeOpacity={0.7}
      onPress={() => onSelect(item)}
      disabled={isSwitching}
      testID={`business-book-item-${item.id}`}
    >
      {/* Initials Avatar */}
      <View style={[styles.avatarCircle, { backgroundColor: avatarBg }]}>
        <Text style={styles.avatarText}>{getInitials(item.name)}</Text>
      </View>

      {/* Name & Customer Count */}
      <View style={styles.bookInfo}>
        <Text style={styles.bookName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.bookSubtitle}>
          {item.customerCount ?? 0} Customers
        </Text>
      </View>

      {/* Selection Indicator */}
      <View style={styles.radioContainer}>
        {isSwitching ? (
          <ActivityIndicator size="small" color="#0D47A1" />
        ) : isActive ? (
          <View style={styles.selectedCircle}>
            <Check size={14} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : (
          <View style={styles.unselectedCircle} />
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F3F4F6',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bookInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  bookName: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 3,
  },
  bookSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '500',
  },
  radioContainer: {
    marginLeft: spacing.sm,
    padding: spacing.xs,
  },
  selectedCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#0D47A1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unselectedCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
});
