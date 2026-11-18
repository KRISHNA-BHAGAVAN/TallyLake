import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../auth/auth-context';
import { getLocalDb, enqueueOutbox } from '../../../db/sqlite';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatINR, rupeesToPaise } from '@tally-lake/core';
import { InventoryItem } from '@tally-lake/contracts';
import { generateUUID } from '../../../utils/uuid';

export default function InventoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const insets = useSafeAreaInsets();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Add Item Modal state
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [unit, setUnit] = useState('piece');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [openingStock, setOpeningStock] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');

  // Stock Adjustment state
  const [adjModalVisible, setAdjModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [adjQty, setAdjQty] = useState('');
  const [adjType, setAdjType] = useState<'STOCK_IN' | 'STOCK_OUT'>('STOCK_IN');
  const [adjReason, setAdjReason] = useState('');

  const loadItems = useCallback(async () => {
    try {
      const db = await getLocalDb();
      const rows = await db.getAllAsync<any>(
        `SELECT * FROM inventory_items WHERE business_id = ? AND is_archived = 0 ORDER BY name ASC`,
        [businessId]
      );
      setItems(
        rows.map((r) => ({
          id: r.id,
          businessId: r.business_id,
          name: r.name,
          sku: r.sku,
          category: r.category,
          unit: r.unit,
          purchasePriceMinor: r.purchase_price_minor,
          sellingPriceMinor: r.selling_price_minor,
          openingStock: r.opening_stock,
          currentStock: r.current_stock,
          lowStockThreshold: r.low_stock_threshold,
          isArchived: r.is_archived === 1,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }))
      );
    } catch (err) {
      console.error('Failed to load inventory items:', err);
    }
  }, [businessId]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadItems();
    setRefreshing(false);
  };

  const handleSaveItem = async () => {
    if (!name.trim()) {
      Alert.alert(t('common.error'), 'Item name is required.');
      return;
    }

    try {
      const db = await getLocalDb();
      const itemId = generateUUID();
      const now = new Date().toISOString();
      const opStock = parseFloat(openingStock) || 0;
      const lowThresh = parseFloat(lowStockThreshold) || 5;

      const item: InventoryItem = {
        id: itemId,
        businessId,
        name: name.trim(),
        sku: sku.trim() || null,
        category: null,
        unit: unit.trim() || 'piece',
        purchasePriceMinor: rupeesToPaise(parseFloat(purchasePrice) || 0),
        sellingPriceMinor: rupeesToPaise(parseFloat(sellingPrice) || 0),
        openingStock: opStock,
        currentStock: opStock,
        lowStockThreshold: lowThresh,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      await db.runAsync(
        `INSERT INTO inventory_items
         (id, business_id, name, sku, category, unit, purchase_price_minor, selling_price_minor, opening_stock, current_stock, low_stock_threshold, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.businessId,
          item.name,
          item.sku ?? null,
          item.category ?? null,
          item.unit,
          item.purchasePriceMinor,
          item.sellingPriceMinor,
          item.openingStock,
          item.currentStock,
          item.lowStockThreshold,
          0,
          now,
          now,
        ]
      );

      await enqueueOutbox('INVENTORY_ITEM', item.id, 'INSERT', item as any);
      setAddModalVisible(false);
      setName('');
      setSku('');
      setPurchasePrice('');
      setSellingPrice('');
      loadItems();
    } catch {
      Alert.alert(t('common.error'), 'Failed to create item.');
    }
  };

  const handleSaveAdjustment = async () => {
    if (!selectedItem) return;
    const qty = parseFloat(adjQty) || 0;
    if (qty <= 0) {
      Alert.alert(t('common.error'), 'Please enter a valid quantity.');
      return;
    }

    try {
      const db = await getLocalDb();
      const movId = generateUUID();
      const now = new Date().toISOString();
      const change = adjType === 'STOCK_IN' ? qty : -qty;

      await db.runAsync(
        `INSERT INTO stock_movements (id, business_id, item_id, movement_type, quantity_change, reason, reference_id, occurred_at, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          movId,
          businessId,
          selectedItem.id,
          adjType,
          change,
          adjReason.trim() || 'Manual Adjustment',
          null,
          now,
          null,
          now,
        ]
      );

      await db.runAsync(
        `UPDATE inventory_items SET current_stock = current_stock + ?, updated_at = ? WHERE id = ?`,
        [change, now, selectedItem.id]
      );

      await enqueueOutbox('STOCK_MOVEMENT', movId, 'INSERT', {
        id: movId,
        businessId,
        itemId: selectedItem.id,
        movementType: adjType,
        quantityChange: change,
        reason: adjReason,
        occurredAt: now,
      });

      setAdjModalVisible(false);
      setAdjQty('');
      setAdjReason('');
      loadItems();
      Alert.alert(t('common.success'), 'Stock updated successfully.');
    } catch {
      Alert.alert(t('common.error'), 'Failed to adjust stock.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleRow}>
          <Text style={styles.title}>{t('more.inventory')}</Text>
          <Button
            title="+ Add Item"
            variant="brand"
            onPress={() => setAddModalVisible(true)}
            style={styles.addBtn}
          />
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
        renderItem={({ item }) => {
          const isLow = item.currentStock <= item.lowStockThreshold;

          return (
            <Card style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  {item.sku && <Text style={styles.itemSku}>SKU: {item.sku}</Text>}
                  <Text style={styles.itemPrice}>
                    Price: {formatINR(item.sellingPriceMinor)} / {item.unit}
                  </Text>
                </View>

                <View style={styles.stockCol}>
                  <Text style={[styles.stockVal, isLow && { color: colors.statusWarning }]}>
                    {item.currentStock} {item.unit}
                  </Text>
                  {isLow && (
                    <View style={styles.lowBadge}>
                      <Text style={styles.lowBadgeText}>Low Stock</Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.itemFooter}>
                <Button
                  title="Adjust Stock"
                  variant="outline"
                  onPress={() => {
                    setSelectedItem(item);
                    setAdjModalVisible(true);
                  }}
                  style={styles.adjustBtn}
                />
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No inventory products found.</Text>
          </Card>
        }
      />

      {/* Add Item Modal */}
      <Modal visible={addModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={[styles.modalCard, { maxHeight: '90%' }]}>
            <ScrollView>
              <Text style={styles.modalTitle}>Add Product / Service</Text>
              <TextInput
                style={styles.input}
                placeholder="Item Name *"
                value={name}
                onChangeText={setName}
              />
              <TextInput
                style={styles.input}
                placeholder="SKU / Barcode (Optional)"
                value={sku}
                onChangeText={setSku}
              />
              <TextInput
                style={styles.input}
                placeholder="Unit (piece, kg, litre, box)"
                value={unit}
                onChangeText={setUnit}
              />
              <TextInput
                style={styles.input}
                placeholder="Selling Price ₹"
                keyboardType="decimal-pad"
                value={sellingPrice}
                onChangeText={setSellingPrice}
              />
              <TextInput
                style={styles.input}
                placeholder="Purchase Price ₹"
                keyboardType="decimal-pad"
                value={purchasePrice}
                onChangeText={setPurchasePrice}
              />
              <TextInput
                style={styles.input}
                placeholder="Opening Stock Qty"
                keyboardType="numeric"
                value={openingStock}
                onChangeText={setOpeningStock}
              />
              <TextInput
                style={styles.input}
                placeholder="Low Stock Alert Threshold (e.g. 5)"
                keyboardType="numeric"
                value={lowStockThreshold}
                onChangeText={setLowStockThreshold}
              />

              <Button
                title={t('common.save')}
                variant="brand"
                onPress={handleSaveItem}
                style={{ marginTop: spacing.md }}
              />
              <Button
                title={t('common.cancel')}
                variant="outline"
                onPress={() => setAddModalVisible(false)}
                style={{ marginTop: spacing.sm }}
              />
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal visible={adjModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>Stock Adjustment</Text>
            <Text style={styles.modalSub}>{selectedItem?.name}</Text>

            <View style={styles.toggleRow}>
              <TouchableOpacity
                onPress={() => setAdjType('STOCK_IN')}
                style={[
                  styles.toggleBtn,
                  adjType === 'STOCK_IN' && {
                    backgroundColor: colors.brandSoft,
                    borderColor: colors.brandPrimary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    adjType === 'STOCK_IN' && { color: colors.brandPrimary },
                  ]}
                >
                  + Stock In (Purchase / Return)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setAdjType('STOCK_OUT')}
                style={[
                  styles.toggleBtn,
                  adjType === 'STOCK_OUT' && {
                    backgroundColor: colors.brandSoft,
                    borderColor: colors.brandPrimary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    adjType === 'STOCK_OUT' && { color: colors.brandPrimary },
                  ]}
                >
                  - Stock Out (Damage / Loss)
                </Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Quantity"
              keyboardType="numeric"
              value={adjQty}
              onChangeText={setAdjQty}
            />

            <TextInput
              style={styles.input}
              placeholder="Reason / Note"
              value={adjReason}
              onChangeText={setAdjReason}
            />

            <Button
              title="Save Adjustment"
              variant="brand"
              onPress={handleSaveAdjustment}
              style={{ marginTop: spacing.md }}
            />
            <Button
              title={t('common.cancel')}
              variant="outline"
              onPress={() => setAdjModalVisible(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  addBtn: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  list: {
    padding: spacing.lg,
  },
  itemCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  itemName: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  itemSku: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemPrice: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  stockCol: {
    alignItems: 'flex-end',
  },
  stockVal: {
    ...typography.bodyLarge,
    fontWeight: '700',
  },
  lowBadge: {
    backgroundColor: colors.statusWarningSoft,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: radii.sm,
    marginTop: 4,
  },
  lowBadgeText: {
    ...typography.caption,
    color: colors.statusWarning,
    fontWeight: '700',
  },
  itemFooter: {
    marginTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.xs,
  },
  adjustBtn: {
    paddingVertical: spacing.xs,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.bgPrimary,
    padding: spacing.lg,
  },
  modalTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  modalSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: 4,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    marginHorizontal: 2,
  },
  toggleText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
