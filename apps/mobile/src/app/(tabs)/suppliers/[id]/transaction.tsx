import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Paperclip, Image as ImageIcon, FileText, X, Camera } from 'lucide-react-native';
import { useAuth } from '../../../../auth/auth-context';
import { generateUUID } from '../../../../utils/uuid';
import {
  saveLocalSupplierTransaction,
  getLocalSupplierById,
  saveLocalAttachment,
  getLocalSupplierLedgerEntryById,
  updateLocalSupplierLedgerEntry,
} from '../../../../db/local-queries';
import { Input } from '../../../../components/Input';
import { DatePicker } from '../../../../components/DatePicker';
import { CalculatorKeypad } from '../../../../components/CalculatorKeypad';
import { reduceCalculatorInput, evaluateCalculator } from '@tally-lake/core';
import {
  pickPhotoAttachment,
  takePhotoAttachment,
  pickPdfAttachment,
  PickedAttachmentResult,
} from '../../../../services/attachments';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { SupplierLedgerEntry } from '@tally-lake/contracts';
import { validateTransactionForm } from '../../../../utils/validation';
import { ATTACHMENT_MAX_COUNT_PER_ENTITY } from '@tally-lake/contracts';

export default function SupplierTransactionScreen() {
  const { id, type, entryId, mode } = useLocalSearchParams<{
    id: string;
    type?: string;
    entryId?: string;
    mode?: string;
  }>();
  const isEditMode = mode === 'edit' && !!entryId;
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business, user } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [entryType, setEntryType] = useState<'YOU_GAVE' | 'YOU_GOT'>(
    type === 'YOU_GOT' ? 'YOU_GOT' : 'YOU_GAVE'
  );
  const isGave = entryType === 'YOU_GAVE';

  const [supplierName, setSupplierName] = useState('');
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

  const [errors, setErrors] = useState<{
    amount?: string;
    dueDate?: string;
    description?: string;
    reference?: string;
    form?: string;
  }>({});

  const hasOperator = /[+\-*/%×÷]/.test(amountExpr);
  const calcResult = evaluateCalculator(amountExpr);
  const effectiveAmountStr =
    calcResult.isValid && calcResult.result !== null ? String(calcResult.result) : amountExpr;

  // Load supplier name and prefill in edit mode
  useEffect(() => {
    if (id) {
      getLocalSupplierById(id).then((s) => {
        if (s?.name) setSupplierName(s.name);
      });
    }

    if (isEditMode && entryId) {
      getLocalSupplierLedgerEntryById(entryId).then((entry) => {
        if (!entry) return;
        if (entry.status === 'REVERSED') {
          Alert.alert('Cannot Edit', 'Reversed entries cannot be edited.', [
            { text: 'OK', onPress: () => router.back() },
          ]);
          return;
        }
        setEntryType(entry.entryType as any);
        setAmountExpr((entry.amountMinor / 100).toString());
        setDescription(entry.description || '');
        const dateVal = entry.occurredAt || (entry as any).transactionDate;
        if (dateVal) {
          setTxDate(dateVal.slice(0, 10));
        }
        if (entry.dueDate) {
          setDueDate(entry.dueDate.slice(0, 10));
        }
        if (entry.paymentMethod) {
          setPaymentMethod(entry.paymentMethod as any);
        }
        if (entry.reference) {
          setReference(entry.reference);
        }
        if (entry.attachmentsList && entry.attachmentsList.length > 0) {
          setAttachments(
            entry.attachmentsList.map((att: any) => ({
              id: att.id,
              localFilePath: att.localFilePath,
              fileName: att.fileName,
              contentType: att.contentType,
              fileSizeBytes: att.fileSizeBytes,
            }))
          );
        }
      });
    }
  }, [id, isEditMode, entryId, router]);

  const handleKeypadPress = (key: string) => {
    if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
    if (key === 'M+' || key === 'M-') return;
    setAmountExpr((prev) => reduceCalculatorInput(prev, key));
  };

  const handleKeypadBackspace = () => {
    setAmountExpr((prev) => reduceCalculatorInput(prev, '⌫'));
  };

  const handleKeypadClear = () => {
    setAmountExpr('');
    if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
  };

  const handleKeypadEvaluate = () => {
    if (!amountExpr) return;
    const calc = evaluateCalculator(amountExpr);
    if (calc.isValid && calc.result !== null) {
      setAmountExpr(String(calc.result));
      if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
    } else if (calc.error === 'DIVISION_BY_ZERO') {
      setErrors((prev) => ({ ...prev, amount: 'Cannot divide by zero.' }));
    } else if (calc.error === 'MAX_BOUND_EXCEEDED') {
      setErrors((prev) => ({ ...prev, amount: 'Amount cannot exceed ₹10,00,00,000.' }));
    } else if (calc.error === 'NEGATIVE_AMOUNT') {
      setErrors((prev) => ({ ...prev, amount: 'Amount cannot be negative.' }));
    } else if (calc.error === 'INVALID_SYNTAX') {
      setErrors((prev) => ({ ...prev, amount: 'Invalid calculator expression.' }));
    }
  };

  const handlePickPhoto = async () => {
    if (attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      Alert.alert(
        'Limit Reached',
        `Maximum ${ATTACHMENT_MAX_COUNT_PER_ENTITY} attachments allowed.`
      );
      return;
    }
    const res = await pickPhotoAttachment();
    if (res) setAttachments((prev) => [...prev, res]);
  };

  const handleTakePhoto = async () => {
    if (attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      Alert.alert(
        'Limit Reached',
        `Maximum ${ATTACHMENT_MAX_COUNT_PER_ENTITY} attachments allowed.`
      );
      return;
    }
    const res = await takePhotoAttachment();
    if (res) setAttachments((prev) => [...prev, res]);
  };

  const handlePickPdf = async () => {
    if (attachments.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      Alert.alert(
        'Limit Reached',
        `Maximum ${ATTACHMENT_MAX_COUNT_PER_ENTITY} attachments allowed.`
      );
      return;
    }
    const res = await pickPdfAttachment();
    if (res) setAttachments((prev) => [...prev, res]);
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleSave = async () => {
    if (amountExpr.trim()) {
      const calc = evaluateCalculator(amountExpr);
      if (!calc.isValid) {
        const errorMsg =
          calc.error === 'DIVISION_BY_ZERO'
            ? 'Cannot divide by zero.'
            : calc.error === 'MAX_BOUND_EXCEEDED'
              ? 'Amount cannot exceed ₹10,00,00,000.'
              : calc.error === 'NEGATIVE_AMOUNT'
                ? 'Amount cannot be negative.'
                : 'Please enter a valid amount.';
        setErrors((prev) => ({ ...prev, amount: errorMsg }));
        return;
      }
    }

    const finalAmount =
      calcResult.isValid && calcResult.result !== null ? String(calcResult.result) : amountExpr;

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
      const now = new Date().toISOString();
      const occurredDate = txDate ? `${txDate}T12:00:00.000Z` : now;

      if (isEditMode && entryId) {
        // Atomic update of existing supplier entry
        await updateLocalSupplierLedgerEntry({
          id: entryId,
          amountMinor: validation.amountMinor,
          entryType,
          occurredAt: occurredDate,
          transactionDate: occurredDate,
          dueDate: isGave ? dueDate.trim() || null : null,
          description:
            description.trim() || (isGave ? 'Payment to Supplier' : 'Purchase from Supplier'),
          paymentMethod: isGave ? paymentMethod : null,
          reference: reference.trim() || null,
          attachmentUri: attachments.length > 0 ? (attachments[0]?.localFilePath ?? null) : null,
          attachments: JSON.stringify(attachments.map((a) => a.localFilePath)),
          newAttachments: attachments.map((att) => ({
            id: att.id,
            localFilePath: att.localFilePath,
            fileName: att.fileName,
            contentType: att.contentType,
            fileSizeBytes: att.fileSizeBytes,
          })),
        });
      } else {
        const newEntryId = generateUUID();
        const entry: SupplierLedgerEntry = {
          id: newEntryId,
          businessId,
          supplierId: id,
          entryType,
          amountMinor: validation.amountMinor,
          currency: 'INR',
          occurredAt: occurredDate,
          dueDate: isGave ? dueDate.trim() || null : null,
          description:
            description.trim() || (isGave ? 'Payment to Supplier' : 'Purchase from Supplier'),
          paymentMethod: isGave ? paymentMethod : null,
          reference: reference.trim() || null,
          attachmentUri: attachments.length > 0 ? (attachments[0]?.localFilePath ?? null) : null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: user?.id || null,
          createdAt: now,
          updatedAt: now,
        };

        await saveLocalSupplierTransaction(entry);

        for (const att of attachments) {
          const fileKey = `${businessId}/attachments/${att.id}.${att.contentType === 'application/pdf' ? 'pdf' : 'jpg'}`;
          await saveLocalAttachment({
            id: att.id,
            businessId,
            entityType: 'SUPPLIER_LEDGER_ENTRY',
            entityId: newEntryId,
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
      }

      router.back();
    } catch {
      setErrors((prev) => ({ ...prev, form: 'Failed to record entry. Please try again.' }));
    } finally {
      setSaving(false);
    }
  };

  const themeColor = isGave ? colors.statusDebit : colors.statusCredit;
  const themeSoftBg = isGave ? colors.statusDebitSoft : colors.statusCreditSoft;

  const headerTitle = isEditMode
    ? `Edit Entry: ${isGave ? 'Payment to' : 'Purchase from'} ${supplierName || 'Supplier'}`
    : isGave
      ? `You Gave (Payment to ${supplierName || 'Supplier'})`
      : `You Got (Purchase from ${supplierName || 'Supplier'})`;

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, 16) + spacing.xs, backgroundColor: themeColor },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="supplier-transaction-back-btn"
        >
          <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
        <View style={styles.headerTitleCol}>
          <Text style={styles.headerType}>{headerTitle}</Text>
          <Text style={styles.headerParty} numberOfLines={1}>
            ₹ {effectiveAmountStr || '0'}
          </Text>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.md }]}
        keyboardShouldPersistTaps="handled"
      >
        {errors.form ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errors.form}</Text>
          </View>
        ) : null}

        {/* Amount Display Card */}
        <View
          style={[styles.amountCard, { backgroundColor: themeSoftBg, borderColor: themeColor }]}
        >
          <Text style={styles.currencySymbol}>₹</Text>
          <View style={styles.amountTextCol}>
            <Text
              style={[
                styles.amountValueText,
                { color: amountExpr ? themeColor : colors.textMuted },
              ]}
              testID="supplier-transaction-amount-display"
            >
              {amountExpr || '0'}
            </Text>
            {hasOperator &&
              (calcResult.isValid && calcResult.result !== null ? (
                <Text style={styles.evalPreviewText}>= ₹ {calcResult.result}</Text>
              ) : calcResult.displayFormula ? (
                <Text style={styles.evalPreviewText}>{calcResult.displayFormula}</Text>
              ) : null)}
          </View>
        </View>
        {errors.amount && <Text style={styles.errorCaption}>{errors.amount}</Text>}

        {/* Date & Due Date Row */}
        <View style={styles.dateRow}>
          <View style={{ flex: 1 }}>
            <DatePicker
              label="Transaction Date"
              value={txDate}
              onChange={setTxDate}
              testID="supplier-tx-date-picker"
            />
          </View>
          <View style={{ flex: 1 }}>
            <DatePicker
              label="Due Date (Optional)"
              value={dueDate}
              onChange={setDueDate}
              error={errors.dueDate}
              testID="supplier-due-date-picker"
            />
          </View>
        </View>

        {/* Note / Description */}
        <Input
          label="Note / Item details (Optional)"
          placeholder="e.g. 5 bags cement, invoice #1024"
          value={description}
          onChangeText={setDescription}
          error={errors.description}
          testID="supplier-description-input"
        />

        {/* Reference / Bill # */}
        <Input
          label="Bill / Reference # (Optional)"
          placeholder="e.g. INV-2026-99"
          value={reference}
          onChangeText={setReference}
          error={errors.reference}
          testID="supplier-reference-input"
        />

        {/* Attachments Section */}
        <View style={styles.attachmentSection}>
          <Text style={styles.attachmentTitle}>Attach Bill / Receipts</Text>
          <View style={styles.attachmentBtnRow}>
            <TouchableOpacity style={styles.attachmentToolBtn} onPress={handlePickPhoto}>
              <ImageIcon size={18} color={colors.brandPrimary} />
              <Text style={styles.attachmentToolText}>Gallery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachmentToolBtn} onPress={handleTakePhoto}>
              <Camera size={18} color={colors.brandPrimary} />
              <Text style={styles.attachmentToolText}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachmentToolBtn} onPress={handlePickPdf}>
              <FileText size={18} color={colors.brandPrimary} />
              <Text style={styles.attachmentToolText}>PDF</Text>
            </TouchableOpacity>
          </View>

          {attachments.map((att) => (
            <View key={att.id} style={styles.attachmentItemRow}>
              <Paperclip size={16} color={colors.textSecondary} />
              <Text style={styles.attachmentItemName} numberOfLines={1}>
                {att.fileName}
              </Text>
              <TouchableOpacity onPress={() => handleRemoveAttachment(att.id)}>
                <X size={16} color={colors.statusDebit} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Full-Width Save / Update Button Fixed Above Docked Keypad */}
      <View style={styles.saveContainer}>
        <TouchableOpacity
          style={[styles.saveButton, { backgroundColor: themeColor }]}
          onPress={handleSave}
          activeOpacity={0.85}
          disabled={saving}
          testID="supplier-transaction-save-btn"
        >
          <Text style={styles.saveButtonText}>
            {saving
              ? isEditMode
                ? 'UPDATING...'
                : 'SAVING...'
              : isEditMode
                ? 'UPDATE ENTRY'
                : isGave
                  ? 'Save Payment'
                  : 'Save Purchase'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Docked Built-in Financial Calculator Keypad */}
      <CalculatorKeypad
        onKeyPress={handleKeypadPress}
        onClear={handleKeypadClear}
        onBackspace={handleKeypadBackspace}
        onEvaluate={handleKeypadEvaluate}
        testID="supplier-transaction-calculator"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  backBtn: {
    padding: spacing.xs,
  },
  headerTitleCol: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: spacing.sm,
  },
  headerType: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  headerParty: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorBanner: {
    backgroundColor: colors.statusDebitSoft,
    borderWidth: 1,
    borderColor: colors.statusDebit,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorBannerText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.statusDebit,
    fontWeight: '600',
  },
  amountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  currencySymbol: {
    fontFamily: 'Segoe UI',
    fontSize: 32,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  amountTextCol: {
    flex: 1,
  },
  amountValueText: {
    fontFamily: 'Segoe UI',
    fontSize: 32,
    fontWeight: '700',
  },
  evalPreviewText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
    marginTop: 2,
  },
  errorCaption: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    marginTop: -spacing.sm,
  },
  dateRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  attachmentSection: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  attachmentTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  attachmentBtnRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  attachmentToolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  attachmentToolText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  attachmentItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: spacing.sm,
  },
  attachmentItemName: {
    flex: 1,
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textPrimary,
  },
  saveContainer: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  saveButton: {
    height: 48,
    borderRadius: radii.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveButtonText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
