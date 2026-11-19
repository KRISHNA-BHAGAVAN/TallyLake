import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Paperclip, Image as ImageIcon, FileText, X, Camera } from 'lucide-react-native';
import { useAuth } from '../../../../auth/auth-context';
import { generateUUID } from '../../../../utils/uuid';
import {
  saveLocalLedgerEntry,
  getLocalCustomerById,
  saveLocalAttachment,
} from '../../../../db/local-queries';
import { Button } from '../../../../components/Button';
import { Input } from '../../../../components/Input';
import { DatePicker } from '../../../../components/DatePicker';
import { CalculatorKeypad, evaluateExpression } from '../../../../components/CalculatorKeypad';
import {
  pickPhotoAttachment,
  takePhotoAttachment,
  pickPdfAttachment,
  PickedAttachmentResult,
} from '../../../../services/attachments';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { LedgerEntry } from '@tally-lake/contracts';
import { validateTransactionForm } from '../../../../utils/validation';
import { ATTACHMENT_MAX_COUNT_PER_ENTITY } from '@tally-lake/contracts';

export default function AddTransactionScreen() {
  const { id, type } = useLocalSearchParams<{ id: string; type: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business, user } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const entryType: 'YOU_GAVE' | 'YOU_GOT' = type === 'YOU_GOT' ? 'YOU_GOT' : 'YOU_GAVE';
  const isGave = entryType === 'YOU_GAVE';

  const [customerName, setCustomerName] = useState('');
  const [amountExpr, setAmountExpr] = useState('');
  const [description, setDescription] = useState('');
  const [txDate, setTxDate] = useState(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
  const [dueDate, setDueDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER'>(
    'CASH'
  );
  const [reference, setReference] = useState('');
  const [attachments, setAttachments] = useState<PickedAttachmentResult[]>([]);
  const [saving, setSaving] = useState(false);

  // Field validation errors
  const [errors, setErrors] = useState<{
    amount?: string;
    dueDate?: string;
    description?: string;
    reference?: string;
    form?: string;
  }>({});

  // Live calculation preview (e.g. 100 * 2 = 200)
  const evalResult = evaluateExpression(amountExpr);
  const effectiveAmountStr = evalResult.result !== null ? String(evalResult.result) : amountExpr;

  // Load customer name on mount
  useEffect(() => {
    if (id) {
      getLocalCustomerById(id).then((c) => {
        if (c?.name) setCustomerName(c.name);
      });
    }
  }, [id]);

  // Calculator Keypad Handlers
  const handleKeypadPress = (key: string) => {
    if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));

    if (key === 'M+' || key === 'M-') {
      return;
    }

    setAmountExpr((prev) => {
      // Prevent consecutive operators
      if (['+', '-', '*', '/', '%'].includes(key)) {
        if (!prev) return '';
        const lastChar = prev.slice(-1);
        if (['+', '-', '*', '/', '%'].includes(lastChar)) {
          return prev.slice(0, -1) + key;
        }
      }
      // Prevent multiple decimals in same segment
      if (key === '.') {
        const parts = prev.split(/[+\-*/%]/);
        const lastPart = parts[parts.length - 1] ?? '';
        if (lastPart.includes('.')) return prev;
      }
      return prev + key;
    });
  };

  const handleKeypadClear = () => {
    setAmountExpr('');
    if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
  };

  const handleKeypadBackspace = () => {
    setAmountExpr((prev) => prev.slice(0, -1));
  };

  const handleKeypadEvaluate = () => {
    if (evalResult.result !== null) {
      setAmountExpr(String(evalResult.result));
    }
  };

  // Attachment Handlers
  const handleAddPhoto = async () => {
    if (attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      Alert.alert(
        'Limit Reached',
        `You can attach at most ${ATTACHMENT_MAX_COUNT_PER_ENTITY} bills per transaction.`
      );
      return;
    }

    Alert.alert('Attach Photo', 'Choose an option', [
      {
        text: 'Camera',
        onPress: async () => {
          const photo = await takePhotoAttachment();
          if (photo) setAttachments((prev) => [...prev, photo]);
        },
      },
      {
        text: 'Photo Gallery',
        onPress: async () => {
          const photo = await pickPhotoAttachment();
          if (photo) setAttachments((prev) => [...prev, photo]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleAddPdf = async () => {
    if (attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      Alert.alert(
        'Limit Reached',
        `You can attach at most ${ATTACHMENT_MAX_COUNT_PER_ENTITY} bills per transaction.`
      );
      return;
    }

    const doc = await pickPdfAttachment();
    if (doc) setAttachments((prev) => [...prev, doc]);
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  // Save Transaction & Attachments
  const handleSave = async () => {
    const finalAmount = evalResult.result !== null ? String(evalResult.result) : amountExpr;

    const validation = validateTransactionForm({
      amount: finalAmount,
      description,
      dueDate,
      isGave,
      reference,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    try {
      const entryId = generateUUID();
      const now = new Date().toISOString();
      const occurredDate = txDate ? `${txDate}T12:00:00.000Z` : now;

      const entry: LedgerEntry = {
        id: entryId,
        businessId,
        customerId: id,
        entryType,
        amountMinor: validation.amountMinor,
        currency: 'INR',
        occurredAt: occurredDate,
        dueDate: isGave ? dueDate.trim() || null : null,
        description: description.trim() || (isGave ? 'Credit Given' : 'Payment Received'),
        paymentMethod: !isGave ? paymentMethod : null,
        reference: !isGave ? reference.trim() || null : null,
        attachmentUri: attachments.length > 0 ? (attachments[0]?.localFilePath ?? null) : null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: user?.id || null,
        createdAt: now,
        updatedAt: now,
      };

      // 1. Save ledger entry into SQLite
      await saveLocalLedgerEntry(entry);

      // 2. Save each attached bill into local SQLite attachments table with status pending_upload
      for (const att of attachments) {
        const fileKey = `${businessId}/attachments/${att.id}.${att.contentType === 'application/pdf' ? 'pdf' : 'jpg'}`;
        await saveLocalAttachment({
          id: att.id,
          businessId,
          entityType: 'LEDGER_ENTRY',
          entityId: entryId,
          localFilePath: att.localFilePath,
          fileKey,
          fileName: att.fileName,
          contentType: att.contentType,
          fileSizeBytes: att.fileSizeBytes,
          status: 'pending_upload',
          createdAt: now,
          updatedAt: now,
        });
      }

      router.back();
    } catch {
      setErrors((prev) => ({ ...prev, form: 'Failed to save transaction. Please try again.' }));
    } finally {
      setSaving(false);
    }
  };

  const headerTitle = isGave
    ? `You gave ₹ ${effectiveAmountStr || '0'} to ${customerName || t('customers.customer')}`
    : `You got ₹ ${effectiveAmountStr || '0'} from ${customerName || t('customers.customer')}`;

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
          <ArrowLeft size={22} color={isGave ? colors.statusDebit : colors.statusCredit} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text
            style={[
              styles.headerTitle,
              { color: isGave ? colors.statusDebit : colors.statusCredit },
            ]}
            numberOfLines={1}
          >
            {headerTitle}
          </Text>
        </View>

        <View
          style={[
            styles.typeBadge,
            {
              backgroundColor: isGave ? colors.statusDebitSoft : colors.statusCreditSoft,
              borderColor: isGave ? colors.statusDebit : colors.statusCredit,
            },
          ]}
        >
          <Text
            style={[
              styles.typeBadgeText,
              { color: isGave ? colors.statusDebit : colors.statusCredit },
            ]}
          >
            {isGave ? 'DEBIT' : 'CREDIT'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.md) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Large Amount Display Card */}
        <View style={styles.amountCard}>
          <View style={styles.amountRow}>
            <Text
              style={[
                styles.amountCurrency,
                { color: isGave ? colors.statusDebit : colors.statusCredit },
              ]}
            >
              ₹
            </Text>
            <Text
              style={[
                styles.amountValueText,
                { color: isGave ? colors.statusDebit : colors.statusCredit },
              ]}
            >
              {amountExpr || '0'}
            </Text>
          </View>

          {evalResult.displayFormula ? (
            <Text style={styles.amountFormulaText}>{evalResult.displayFormula}</Text>
          ) : null}

          {errors.amount ? <Text style={styles.errorText}>{errors.amount}</Text> : null}
        </View>

        {/* Enter Details Input */}
        <View style={styles.fieldSection}>
          <Input
            placeholder="Enter details (Items, bill no., quantity, etc.)"
            value={description}
            onChangeText={(val) => {
              setDescription(val);
              if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            error={errors.description}
          />
        </View>

        {/* Date Picker Button */}
        <View style={styles.fieldSection}>
          <DatePicker value={txDate} onChange={(d) => setTxDate(d)} />
        </View>

        {/* Attach Bills Section */}
        <View style={styles.attachSection}>
          <View style={styles.attachHeader}>
            <Paperclip size={18} color={colors.textSecondary} style={{ marginRight: 6 }} />
            <Text style={styles.attachTitle}>
              Attach bills (max {ATTACHMENT_MAX_COUNT_PER_ENTITY})
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.attachButtonsRow}>
            <TouchableOpacity
              style={[
                styles.attachBtn,
                attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY && styles.attachBtnDisabled,
              ]}
              onPress={handleAddPhoto}
              activeOpacity={0.7}
              disabled={attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY}
            >
              <ImageIcon
                size={18}
                color={isGave ? colors.statusDebit : colors.statusCredit}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.attachBtnText,
                  { color: isGave ? colors.statusDebit : colors.statusCredit },
                ]}
              >
                Add photo
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.attachBtn,
                attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY && styles.attachBtnDisabled,
              ]}
              onPress={handleAddPdf}
              activeOpacity={0.7}
              disabled={attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY}
            >
              <FileText
                size={18}
                color={isGave ? colors.statusDebit : colors.statusCredit}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.attachBtnText,
                  { color: isGave ? colors.statusDebit : colors.statusCredit },
                ]}
              >
                Add PDF
              </Text>
            </TouchableOpacity>
          </View>

          {/* Attached Files List */}
          {attachments.length > 0 ? (
            <View style={styles.attachmentsList}>
              {attachments.map((att) => (
                <View key={att.id} style={styles.attachmentChip}>
                  {att.contentType === 'application/pdf' ? (
                    <FileText size={16} color={colors.brandPrimary} style={{ marginRight: 6 }} />
                  ) : (
                    <ImageIcon size={16} color={colors.brandPrimary} style={{ marginRight: 6 }} />
                  )}
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {att.fileName}
                  </Text>
                  <Text style={styles.attachmentSize}>
                    ({Math.round(att.fileSizeBytes / 1024)} KB)
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveAttachment(att.id)}
                    style={styles.attachmentRemoveBtn}
                    hitSlop={8}
                  >
                    <X size={14} color={colors.statusDebit} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Due Date (Optional for You Gave) */}
        {isGave ? (
          <View style={styles.fieldSection}>
            <DatePicker
              label="Due Date (Optional)"
              value={dueDate}
              onChange={(d) => setDueDate(d)}
              error={errors.dueDate}
            />
          </View>
        ) : (
          <View style={styles.fieldSection}>
            <Text style={styles.methodLabel}>{t('ledger.paymentMethod')}</Text>
            <View style={styles.methodsRow}>
              {(['CASH', 'UPI', 'BANK_TRANSFER'] as const).map((method) => (
                <TouchableOpacity
                  key={method}
                  onPress={() => setPaymentMethod(method)}
                  style={[styles.methodPill, paymentMethod === method && styles.methodPillActive]}
                >
                  <Text
                    style={[styles.methodText, paymentMethod === method && styles.methodTextActive]}
                  >
                    {method}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Input
              label="Reference / UTR / Cheque # (Optional)"
              placeholder="e.g. UPI-12345678"
              value={reference}
              onChangeText={(val) => {
                setReference(val);
                if (errors.reference) setErrors((prev) => ({ ...prev, reference: undefined }));
              }}
              error={errors.reference}
            />
          </View>
        )}

        {errors.form ? <Text style={styles.formErrorText}>{errors.form}</Text> : null}
      </ScrollView>

      {/* Full-Width SAVE Button */}
      <View style={styles.saveContainer}>
        <TouchableOpacity
          style={[styles.saveButton, { backgroundColor: isGave ? '#991B1B' : '#166534' }]}
          onPress={handleSave}
          activeOpacity={0.85}
          disabled={saving}
        >
          <Text style={styles.saveButtonText}>{saving ? 'SAVING...' : 'SAVE'}</Text>
        </TouchableOpacity>
      </View>

      {/* Built-in Financial Calculator Keypad */}
      <CalculatorKeypad
        onKeyPress={handleKeypadPress}
        onClear={handleKeypadClear}
        onBackspace={handleKeypadBackspace}
        onEvaluate={handleKeypadEvaluate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    padding: spacing.xs,
    marginRight: spacing.sm,
  },
  headerTitleWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  headerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
  },
  typeBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  typeBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
  },
  amountCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
    minHeight: 68,
    justifyContent: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  amountCurrency: {
    fontFamily: 'Segoe UI',
    fontSize: 26,
    fontWeight: '700',
    marginRight: spacing.xs,
  },
  amountValueText: {
    fontFamily: 'Segoe UI',
    fontSize: 30,
    fontWeight: '700',
  },
  amountFormulaText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
  },
  fieldSection: {
    marginBottom: spacing.sm,
  },
  attachSection: {
    marginVertical: spacing.sm,
  },
  attachHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  attachTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  attachButtonsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  attachBtnDisabled: {
    opacity: 0.5,
  },
  attachBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
  },
  attachmentsList: {
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  attachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  attachmentName: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textPrimary,
    flex: 1,
  },
  attachmentSize: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginRight: spacing.sm,
  },
  attachmentRemoveBtn: {
    padding: 2,
  },
  methodLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  methodsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  methodPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPrimary,
  },
  methodPillActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  methodText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  methodTextActive: {
    color: '#FFFFFF',
  },
  errorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    marginTop: 4,
  },
  formErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.statusDebit,
    textAlign: 'center',
    marginVertical: spacing.sm,
  },
  saveContainer: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    backgroundColor: '#EEF2F6',
  },
  saveButton: {
    height: 48,
    borderRadius: radii.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveButtonText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
