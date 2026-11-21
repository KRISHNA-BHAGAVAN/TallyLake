import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Smartphone, Check, RefreshCw } from 'lucide-react-native';
import { colors, radii, spacing, typography, fontFamilies } from '../theme/tokens';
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
  sim1Label = 'Sim 1 (JIO 4G)',
  sim2Label = 'Sim 2 (Airtel 4G)',
  onSelectSimSlot,
}: SimSelectorModalProps) {
  const insets = useSafeAreaInsets();
  const [selectedSlot, setSelectedSlot] = useState<1 | 2>(currentSimSlot);
  const [detectedSim1, setDetectedSim1] = useState<string | null>(null);
  const [detectedSim2, setDetectedSim2] = useState<string | null>(null);
  const [sim1SubId, setSim1SubId] = useState<number | undefined>(undefined);
  const [sim2SubId, setSim2SubId] = useState<number | undefined>(undefined);
  const [isDetecting, setIsDetecting] = useState(false);

  const querySimCards = async () => {
    if (isTelephonyNativeAvailable()) {
      setIsDetecting(true);
      try {
        const sims = await getActiveSimCards();
        if (sims && sims.length > 0) {
          const s1 = sims.find((s: SimCardInfo) => s.slotIndex === 0);
          const s2 = sims.find((s: SimCardInfo) => s.slotIndex === 1);
          if (s1) {
            setDetectedSim1(`Sim 1 (${s1.carrierName})`);
            setSim1SubId(s1.subscriptionId);
          }
          if (s2) {
            setDetectedSim2(`Sim 2 (${s2.carrierName})`);
            setSim2SubId(s2.subscriptionId);
          }
        }
      } catch (err) {
        console.warn('Failed to query SIM cards:', err);
      } finally {
        setIsDetecting(false);
      }
    }
  };

  useEffect(() => {
    setSelectedSlot(currentSimSlot);
    if (visible) {
      querySimCards();
    }
  }, [currentSimSlot, visible]);

  const handleRequestAndDetect = async () => {
    const granted = await requestTelephonyPermissions();
    if (granted) {
      await querySimCards();
    }
  };

  const activeSim1Label = detectedSim1 || sim1Label;
  const activeSim2Label = detectedSim2 || sim2Label;

  const handleSave = () => {
    const finalLabel = selectedSlot === 1 ? activeSim1Label : activeSim2Label;
    const finalSubId = selectedSlot === 1 ? sim1SubId : sim2SubId;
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

          {/* SIM Options */}
          <View style={styles.optionsContainer}>
            {/* SIM 1 */}
            <TouchableOpacity
              style={[styles.simCard, selectedSlot === 1 && styles.simCardSelected]}
              onPress={() => setSelectedSlot(1)}
              activeOpacity={0.8}
              testID="sim-slot-1-card"
            >
              <View style={styles.simCardLeft}>
                <View style={[styles.simIconWrap, selectedSlot === 1 && styles.simIconWrapActive]}>
                  <Smartphone
                    size={20}
                    color={selectedSlot === 1 ? colors.brandPrimary : colors.textSecondary}
                  />
                </View>
                <Text style={[styles.simLabel, selectedSlot === 1 && styles.simLabelActive]}>
                  {activeSim1Label}
                </Text>
              </View>
              <View style={[styles.radioCircle, selectedSlot === 1 && styles.radioCircleActive]}>
                {selectedSlot === 1 && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
              </View>
            </TouchableOpacity>

            {/* SIM 2 */}
            <TouchableOpacity
              style={[styles.simCard, selectedSlot === 2 && styles.simCardSelected]}
              onPress={() => setSelectedSlot(2)}
              activeOpacity={0.8}
              testID="sim-slot-2-card"
            >
              <View style={styles.simCardLeft}>
                <View style={[styles.simIconWrap, selectedSlot === 2 && styles.simIconWrapActive]}>
                  <Smartphone
                    size={20}
                    color={selectedSlot === 2 ? colors.brandPrimary : colors.textSecondary}
                  />
                </View>
                <Text style={[styles.simLabel, selectedSlot === 2 && styles.simLabelActive]}>
                  {activeSim2Label}
                </Text>
              </View>
              <View style={[styles.radioCircle, selectedSlot === 2 && styles.radioCircleActive]}>
                {selectedSlot === 2 && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
              </View>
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
            style={styles.saveBtn}
            onPress={handleSave}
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
  simLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    color: colors.textPrimary,
  },
  simLabelActive: {
    fontFamily: fontFamilies.semiBold,
    color: colors.brandPrimary,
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
  saveBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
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
