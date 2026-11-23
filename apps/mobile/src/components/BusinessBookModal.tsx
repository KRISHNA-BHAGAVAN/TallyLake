import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Plus } from 'lucide-react-native';
import { useAuth, BusinessBook } from '../auth/auth-context';
import { radii, spacing } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BusinessBookRow } from './business-book/BusinessBookRow';
import { CreateBookSection } from './business-book/CreateBookSection';

interface BusinessBookModalProps {
  visible: boolean;
  onClose: () => void;
}

export function BusinessBookModal({ visible, onClose }: BusinessBookModalProps) {
  const insets = useSafeAreaInsets();
  const { business, businesses, switchBusinessBook, createBusinessBook } = useAuth();

  const [isCreating, setIsCreating] = useState(false);
  const [newBookName, setNewBookName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const handleSelectBook = async (book: BusinessBook) => {
    if (book.id === business?.id) {
      onClose();
      return;
    }
    try {
      setSwitchingId(book.id);
      await switchBusinessBook(book.id);
      onClose();
    } catch (err) {
      console.error('Failed to switch book:', err);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleCreateNew = async () => {
    const trimmed = newBookName.trim();
    if (!trimmed) return;

    try {
      setSubmitting(true);
      await createBusinessBook(trimmed);
      setNewBookName('');
      setIsCreating(false);
      onClose();
    } catch (err) {
      console.error('Failed to create new business book:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = () => {
    if (isCreating) {
      setIsCreating(false);
    } else {
      onClose();
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleDismiss}
    >
      <TouchableWithoutFeedback onPress={handleDismiss}>
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.sheetWrapper}
      >
        <View
          style={[
            styles.sheetContainer,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          {isCreating ? (
            <CreateBookSection
              newBookName={newBookName}
              onNameChange={setNewBookName}
              submitting={submitting}
              onClose={() => setIsCreating(false)}
              onCreate={handleCreateNew}
            />
          ) : (
            <>
              {/* Business Books List */}
              <FlatList
                data={businesses}
                keyExtractor={(item) => item.id}
                style={styles.list}
                contentContainerStyle={styles.listContent}
                renderItem={({ item, index }) => (
                  <BusinessBookRow
                    item={item}
                    index={index}
                    isActive={item.id === business?.id}
                    isSwitching={switchingId === item.id}
                    onSelect={handleSelectBook}
                  />
                )}
              />

              {/* Bottom Action: Create New Khatabook */}
              <TouchableOpacity
                style={styles.primaryActionButton}
                activeOpacity={0.85}
                onPress={() => setIsCreating(true)}
                testID="create-new-khatabook-trigger"
              >
                <Plus size={20} color="#FFFFFF" strokeWidth={2.5} style={styles.plusIcon} />
                <Text style={styles.primaryActionButtonText}>CREATE NEW KHATABOOK</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  sheetWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    maxHeight: '75%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 16,
  },
  list: {
    maxHeight: 380,
  },
  listContent: {
    paddingVertical: spacing.xs,
  },
  primaryActionButton: {
    backgroundColor: '#0D47A1',
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  plusIcon: {
    marginRight: 8,
  },
  primaryActionButtonText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
