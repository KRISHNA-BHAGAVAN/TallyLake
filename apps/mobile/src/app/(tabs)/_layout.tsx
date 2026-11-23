import React from 'react';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { LayoutDashboard, Users, Receipt, Menu, Package } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, typography } from '../../theme/tokens';

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#F1F5F9',
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 8,
          elevation: 8,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.04,
          shadowRadius: 8,
        },
        tabBarLabelStyle: {
          fontFamily: 'Segoe UI',
          fontSize: 12,
          fontWeight: '600',
          marginTop: 2,
        },
      }}
    >
      {/* 4 Main Visible Tabs */}
      <Tabs.Screen
        name="index"
        options={{
          title: t('dashboard.title'),
          tabBarLabel: t('tabs.home', 'Home'),
          tabBarIcon: ({ color, size }) => (
            <LayoutDashboard size={22} color={color} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="customers/index"
        options={{
          title: t('customers.title'),
          tabBarLabel: t('tabs.parties', 'Parties'),
          tabBarIcon: ({ color, size }) => <Users size={22} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="invoices/index"
        options={{
          title: t('invoices.title'),
          tabBarLabel: t('tabs.bills', 'Bills'),
          tabBarIcon: ({ color, size }) => <Receipt size={22} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="items/index"
        options={{
          title: t('tabs.items', 'Items'),
          tabBarLabel: t('tabs.items', 'Items'),
          tabBarIcon: ({ color }) => <Package size={22} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="more/index"
        options={{
          title: t('more.title'),
          tabBarLabel: t('tabs.more', 'More'),
          tabBarIcon: ({ color, size }) => <Menu size={22} color={color} strokeWidth={2} />,
        }}
      />

      {/* Hidden Child Routes (href: null prevents appearing in bottom nav) */}
      <Tabs.Screen
        name="customers/create"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]/transaction"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]/consolidated"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]/convert"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]/address"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="customers/[id]/profile"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="invoices/create"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="invoices/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="items/create" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="items/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="items/[id]/edit"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="items/[id]/profit"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="items/reports"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="items/report" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="more/book-profile"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="more/book-address"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="more/book-category"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="more/book-type"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="more/book-bank"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="more/faq" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="more/cashbook"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="more/expenses"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="more/reports" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="suppliers/create"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="suppliers/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="suppliers/[id]/transaction"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="suppliers/[id]/profile"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="entries/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="customers/[id]/sms-settings"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen name="settings/sms" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}
