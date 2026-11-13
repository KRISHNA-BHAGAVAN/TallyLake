import React from 'react';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet } from 'react-native';
import { colors, typography } from '../../theme/tokens';

function SimpleTabIcon({ label, focused }: { label: string; focused: boolean }) {
  const iconColor = focused ? colors.brandPrimary : colors.textSecondary;
  return (
    <View style={styles.iconContainer}>
      <Text style={[styles.iconText, { color: iconColor }]}>
        {label === 'Dashboard'
          ? '📊'
          : label === 'Customers'
            ? '👥'
            : label === 'Invoices'
              ? '🧾'
              : '⚙️'}
      </Text>
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.bgPrimary,
          borderTopColor: colors.borderSubtle,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          ...typography.caption,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('dashboard.title'),
          tabBarIcon: ({ focused }) => <SimpleTabIcon label="Dashboard" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="customers"
        options={{
          title: t('customers.title'),
          tabBarIcon: ({ focused }) => <SimpleTabIcon label="Customers" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          title: t('invoices.title'),
          tabBarIcon: ({ focused }) => <SimpleTabIcon label="Invoices" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('more.title'),
          tabBarIcon: ({ focused }) => <SimpleTabIcon label="More" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 20,
  },
});
