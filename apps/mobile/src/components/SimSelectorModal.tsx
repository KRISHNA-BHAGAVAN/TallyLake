import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Smartphone, Check, RefreshCw, AlertCircle } from 'lucide-react-native';
import { colors, radii, spacing, fontFamilies } from '../theme/tokens';
import {
  isTelephonyNativeAvailable,
  getActiveSimCards,
  requestTelephonyPermissions,
  SimCardInfo,
} from '../../modules/tallylake-telephony';

export interface SimSelectorModalProps {
  visible: boolean;
  onClose: () => void;
  currentSimSlot: 1 | 2;
  sim1Label?: string;
  sim2Label?: string;
  onSelectSimSlot: (slot: 1 | 2, customLabel?: string, subId?: number) => void;
}

export function SimSelectorModal({
  visible,
  onClose,
  currentSimSlot,
  sim1Label = 'SIM 1',
  sim2Label = 'SIM 2',
  onSelectSimSlot,
}: SimSelectorModalProps) {
  const insets = useSafeAreaInsets();
  const [selectedSlot, setSelectedSlot] = useState<1 | 2>(currentSimSlot);
  const [detectedSims, setDetectedSims] = useState<SimCardInfo[] | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const isNative = isTelephonyNativeAvailable();

  const querySimCards = useCallback(async () => {
    if (isNative) {
      setIsDetecting(true);
      try {
        const sims = await getActiveSimCards();
        setDetectedSims(sims);
        if (sims && sims.length > 0) {
          const s1 = sims.find((s: SimCardInfo) => s.slotIndex === 0);
          const s2 = sims.find((s: SimCardInfo) => s.slotIndex === 1);
          // If device has only 1 SIM inserted, auto-correct selection if pointing to empty slot
          if (s1 && !s2 && selectedSlot === 2) {
            setSelectedSlot(1);
          } else if (!s1 && s2 && selectedSlot === 1) {
            setSelectedSlot(2);
          }
        }
      } catch (err) {
        console.warn('Failed to query SIM cards:', err);
      } finally {
        setIsDetecting(false);
      }
    }
  }, [isNative, selectedSlot]);

  useEffect(() => {
    setSelectedSlot(currentSimSlot);
    if (visible) {
      querySimCards();
    }
  }, [currentSimSlot, visible, querySimCards]);

  const handleRequestAndDetect = async () => {
    const granted = await requestTelephonyPermissions();
    if (granted) {
      await querySimCards();
    }
  };

  // Determine slot properties based on hardware detection or fallback
  let slot1Title = sim1Label;
  let slot1SubId: number | undefined;
  let slot1Enabled = true;
  let slot1Empty = false;

  let slot2Title = sim2Label;
  let slot2SubId: number | undefined;
  let slot2Enabled = true;
  let slot2Empty = false;

  if (isNative && detectedSims !== null) {
    if (detectedSims.length === 0) {
      slot1Title = 'No SIM card detected';
      slot1Enabled = false;
      slot1Empty = true;
      slot2Title = 'No SIM card detected';
      slot2Enabled = false;
      slot2Empty = true;
    } else {
      const s1 = detectedSims.find((s: SimCardInfo) => s.slotIndex === 0);
      const s2 = detectedSims.find((s: SimCardInfo) => s.slotIndex === 1);

      if (s1) {
        slot1Title = `SIM 1: ${s1.carrierName || s1.displayName || 'Carrier'}`;
        slot1SubId = s1.subscriptionId;
        slot1Enabled = true;
        slot1Empty = false;
      } else {
        slot1Title = 'Slot 1: No SIM inserted';
        slot1Enabled = false;
        slot1Empty = true;
      }

      if (s2) {
        slot2Title = `SIM 2: ${s2.carrierName || s2.displayName || 'Carrier'}`;
        slot2SubId = s2.subscriptionId;
        slot2Enabled = true;
        slot2Empty = false;
      } else {
        slot2Title = 'Slot 2: No SIM inserted';
        slot2Enabled = false;
        slot2Empty = true;
      }
    }
  }

  const handleSave = () => {
    const finalLabel = selectedSlot === 1 ? slot1Title : slot2Title;
    const finalSubId = selectedSlot === 1 ? slot1SubId : slot2SubId;
    onSelectSimSlot(selectedSlot, finalLabel, finalSubId);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      testID="sim-selector-modal"
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Select SIM Slot</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="sim-close-btn"
            >
              <X size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Dev / Native Warning Banner when native module is missing from current APK */}
          {!isNative && (
            <View style={styles.devBanner} testID="sim-dev-banner">
              <AlertCircle size={16} color="#D97706" style={{ marginTop: 2 }} />
              <View style={styles.devBannerContent}>
                <Text style={styles.devBannerTitle}>Physical Detection Requires New Build</Text>
                <Text style={styles.devBannerDesc}>
                  Your current APK doesn't have the telephony native module compiled yet. Run EAS
                  build once to detect real device SIM slots.
                </Text>
              </View>
            </View>
          )}

          {/* SIM Options */}
          <View style={styles.optionsContainer}>
            {/* SIM 1 */}
            <TouchableOpacity
              style={[
                styles.simCard,
                selectedSlot === 1 && styles.simCardSelected,
                !slot1Enabled && styles.simCardDisabled,
              ]}
              onPress={() => {
                if (slot1Enabled) setSelectedSlot(1);
              }}
              disabled={!slot1Enabled}
              activeOpacity={0.8}
              testID="sim-slot-1-card"
            >
              <View style={styles.simCardLeft}>
                <View
                  style={[
                    styles.simIconWrap,
                    selectedSlot === 1 && styles.simIconWrapActive,
                    !slot1Enabled && styles.simIconWrapDisabled,
                  ]}
                >
                  <Smartphone
                    size={20}
                    color={
                      !slot1Enabled
                        ? colors.textSecondary
                        : selectedSlot === 1
                          ? colors.brandPrimary
                          : colors.textSecondary
                    }
                  />
                </View>
                <View>
                  <Text
                    style={[
                      styles.simLabel,
                      selectedSlot === 1 && styles.simLabelActive,
                      !slot1Enabled && styles.simLabelDisabled,
                    ]}
                  >
                    {slot1Title}
                  </Text>
                  {slot1Empty && <Text style={styles.emptySlotSub}>Empty slot</Text>}
                </View>
              </View>
              {slot1Enabled ? (
                <View style={[styles.radioCircle, selectedSlot === 1 && styles.radioCircleActive]}>
                  {selectedSlot === 1 && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
                </View>
              ) : (
                <View style={styles.emptyBadge}>
                  <Text style={styles.emptyBadgeText}>No SIM</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* SIM 2 */}
            <TouchableOpacity
              style={[
                styles.simCard,
                selectedSlot === 2 && styles.simCardSelected,
                !slot2Enabled && styles.simCardDisabled,
              ]}
              onPress={() => {
                if (slot2Enabled) setSelectedSlot(2);
              }}
              disabled={!slot2Enabled}
              activeOpacity={0.8}
              testID="sim-slot-2-card"
            >
              <View style={styles.simCardLeft}>
                <View
                  style={[
                    styles.simIconWrap,
                    selectedSlot === 2 && styles.simIconWrapActive,
                    !slot2Enabled && styles.simIconWrapDisabled,
                  ]}
                >
                  <Smartphone
                    size={20}
                    color={
                      !slot2Enabled
                        ? colors.textSecondary
                        : selectedSlot === 2
                          ? colors.brandPrimary
                          : colors.textSecondary
                    }
                  />
                </View>
                <View>
                  <Text
                    style={[
                      styles.simLabel,
                      selectedSlot === 2 && styles.simLabelActive,
                      !slot2Enabled && styles.simLabelDisabled,
                    ]}
                  >
                    {slot2Title}
                  </Text>
                  {slot2Empty && <Text style={styles.emptySlotSub}>Empty slot</Text>}
                </View>
              </View>
              {slot2Enabled ? (
                <View style={[styles.radioCircle, selectedSlot === 2 && styles.radioCircleActive]}>
                  {selectedSlot === 2 && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
                </View>
              ) : (
                <View style={styles.emptyBadge}>
                  <Text style={styles.emptyBadgeText}>No SIM</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Refresh / Detect Real SIMs */}
          <TouchableOpacity
            style={styles.detectRow}
            onPress={handleRequestAndDetect}
            activeOpacity={0.7}
          >
            <RefreshCw size={14} color={colors.brandPrimary} />
            <Text style={styles.detectText}>
              {isDetecting ? 'Detecting SIMs...' : 'Detect Real Device SIMs'}
            </Text>
          </TouchableOpacity>

          {/* Save Button */}
          <TouchableOpacity
            style={[styles.saveBtn, !slot1Enabled && !slot2Enabled && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!slot1Enabled && !slot2Enabled}
            activeOpacity={0.8}
            testID="sim-save-btn"
          >
            <Text style={styles.saveBtnText}>Save</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  devBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  devBannerContent: {
    flex: 1,
  },
  devBannerTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#92400E',
  },
  devBannerDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 16,
  },
  optionsContainer: {
    marginVertical: spacing.sm,
    gap: spacing.sm,
  },
  simCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgCard,
  },
  simCardSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandSoft,
  },
  simCardDisabled: {
    opacity: 0.55,
    backgroundColor: colors.bgSecondary,
    borderColor: colors.borderSubtle,
  },
  simCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  simIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simIconWrapActive: {
    backgroundColor: '#DBEAFE',
  },
  simIconWrapDisabled: {
    backgroundColor: colors.borderSubtle,
  },
  simLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    color: colors.textPrimary,
  },
  simLabelActive: {
    fontFamily: fontFamilies.semiBold,
    color: colors.brandPrimary,
  },
  simLabelDisabled: {
    color: colors.textSecondary,
  },
  emptySlotSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  emptyBadge: {
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  emptyBadgeText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  saveBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.5,
  },
  saveBtnText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  detectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    marginTop: spacing.xs,
  },
  detectText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
});
