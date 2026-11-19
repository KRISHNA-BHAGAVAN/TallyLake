import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '../../../components/Card';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function FaqScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isTe = i18n.language === 'te';

  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggleExpand = (idx: number) => {
    setExpandedIndex(expandedIndex === idx ? null : idx);
  };

  const faqItems = isTe
    ? [
        {
          q: '1. కస్టమర్‌ను ఎలా చేర్చాలి?',
          a: 'కస్టమర్స్ ట్యాబ్‌లో "+ కొత్త ఖాతాదారుడు" బటన్ నొక్కండి. పేరు, ఫోన్ నంబర్, ప్రారంభ బకాయి మరియు ఐచ్ఛికంగా ప్రధాన ఖాతా (పేరెంట్) ఎంచుకుని భద్రపరచండి.',
        },
        {
          q: '2. "మీరు ఇచ్చారు" (You Gave) అంటే ఏమిటి?',
          a: 'మీరు కస్టమర్‌కు అప్పుగా సరుకులు లేదా డబ్బులు ఇచ్చినప్పుడు ఇది నమోదు చేయాలి. దీని వలన కస్టమర్ మీకు చెల్లించవలసిన బకాయి పెరుగుతుంది (ఎరుపు రంగు).',
        },
        {
          q: '3. "మీరు తీసుకున్నారు" (You Got) అంటే ఏమిటి?',
          a: 'కస్టమర్ నుండి మీకు చెల్లింపు వచ్చినప్పుడు ఇది నమోదు చేయాలి. దీని వలన బకాయి తగ్గుతుంది (ఆకుపచ్చ రంగు).',
        },
        {
          q: '4. ప్రారంభ నిల్వ (Opening Balance) ఎలా పనిచేస్తుంది?',
          a: 'యాప్ వాడకముందు పాత బకాయిలు లేదా అడ్వాన్స్‌లు ఉంటే, కొత్త కస్టమర్ వివరాలు నమోదు చేసేటప్పుడే ఆ మొత్తాన్ని ప్రారంభ నిల్వగా నమోదు చేయవచ్చు.',
        },
        {
          q: '5. ప్రధాన ఖాతా (Parent) మరియు శాఖల (Sub-customers) శ్రేణి ఎలా పనిచేస్తుంది?',
          a: 'ఒక ప్రధాన వ్యాపారికి పలు బ్రాంచీలు ఉంటే, వాటిని సబ్-కస్టమర్లుగా ఒకే ప్రధాన ఖాతా కింద కలపవచ్చు. ప్రతి బ్రాంచీకి స్వతంత్ర లెడ్జర్ ఉంటుంది.',
        },
        {
          q: '6. ఏకీకృత వీక్షణ (Consolidated View) అంటే ఏమిటి?',
          a: 'ప్రధాన ఖాతాలో ఆ పేరెంట్ స్వంత బకాయి మరియు దాని కింద ఉన్న అన్ని శాఖల బకాయిల మొత్తం (Gross), కేటాయించని చెల్లింపులు, మరియు నికర బకాయి (Net) స్పష్టంగా కనిపిస్తుంది.',
        },
        {
          q: '7. ప్రధాన ఖాతా చెల్లింపు కేటాయింపు (Payment Allocation) ఎలా పనిచేస్తుంది?',
          a: 'పేరెంట్ ఖాతా వద్ద వచ్చిన చెల్లింపు తొలుత కేటాయించని క్రెడిట్‌గా ఉంటుంది. యజమాని దానిని తర్వాత శాఖలకు మాన్యువల్‌గా లేదా ఓల్డెస్ట్-ఫస్ట్ పద్ధతిలో కేటాయించవచ్చు.',
        },
        {
          q: '8. పాత కస్టమర్‌ను సబ్-కస్టమర్‌గా ఎలా మార్చాలి?',
          a: 'కస్టమర్ లెడ్జర్‌లో "Hierarchy" బటన్ నొక్కండి. నూతన ప్రధాన ఖాతాను ఎంచుకోండి. పాత లావాదేవీలన్నీ సురక్షితంగా ఉంటాయి.',
        },
        {
          q: '9. ఆఫ్‌లైన్ మోడ్ ఎలా పనిచేస్తుంది?',
          a: 'ఇంటర్నెట్ లేకపోయినా యాప్ 100% పనిచేస్తుంది. లావాదేవీలు, బిల్లులు మీ ఫోన్ మెమరీలోనే భద్రపరచబడతాయి. ఇంటర్నెట్ రాగానే స్వయంచాలకంగా క్లౌడ్‌తో సింక్ అవుతాయి.',
        },
        {
          q: '10. వాట్సాప్ & SMS రిమైండర్ ఎలా పంపాలి?',
          a: 'కస్టమర్ లెడ్జర్‌లో WhatsApp లేదా SMS బటన్ నొక్కగానే, కస్టమర్ బకాయి మరియు మీ UPI వివరాలతో కూడిన సందేశం వాట్సాప్ లేదా మెసేజ్ యాప్‌లో సిద్ధంగా తెరుచుకుంటుంది.',
        },
        {
          q: '11. UPI QR కోడ్ ఎలా చూపించాలి?',
          a: 'కస్టమర్ లెడ్జర్‌లో "UPI QR" బటన్ నొక్కగానే కస్టమర్ బకాయి మొత్తంతో QR కోడ్ కనిపిస్తుంది. కస్టమర్ PhonePe, GPay లేదా Paytm ద్వారా స్కాన్ చేసి చెల్లించవచ్చు.',
        },
        {
          q: '12. యాప్ లాక్ మరియు పిన్ ఎలా పెట్టుకోవాలి?',
          a: '"More" ట్యాబ్‌లో App Lock ఎంచుకుని 4 అంకెల పిన్ సెట్ చేసుకోవచ్చు. వేలిముద్ర (Fingerprint) ద్వారా కూడా అన్‌లాక్ చేయవచ్చు.',
        },
        {
          q: '13. తెలుగు మరియు ఇంగ్లీష్ భాషల మధ్య ఎలా మారాలి?',
          a: '"More" ట్యాబ్‌లో App Language విభాగంలో తెలుగు లేదా English బటన్ నొక్కి వెంటనే భాష మార్చుకోవచ్చు.',
        },
      ]
    : [
        {
          q: '1. How to add a customer?',
          a: 'Go to the Customers tab and tap "+ Add Customer". Enter customer name, phone number, optional opening balance, and assign to a parent account if needed.',
        },
        {
          q: '2. What does "YOU GAVE" mean?',
          a: 'Record this when you provide goods, services, or cash on credit to a customer. It increases the amount the customer owes you (displayed in Red).',
        },
        {
          q: '3. What does "YOU GOT" mean?',
          a: 'Record this when you receive a payment from the customer. It decreases the outstanding due (displayed in Green).',
        },
        {
          q: '4. How does Opening Balance work?',
          a: 'When migrating historical records into Tally Lake, capture earlier dues or advances directly when creating the customer or as an opening balance entry.',
        },
        {
          q: '5. How does the Parent and Sub-customer hierarchy work?',
          a: 'Group multiple branch accounts under one main parent account. Each branch retains its own independent ledger, while the parent shows consolidated dues.',
        },
        {
          q: '6. What is the Consolidated View?',
          a: 'The parent account consolidates: Parent own ledger + sum of branch outstandings (Gross), minus unallocated parent payment credits, calculating Net Consolidated Due.',
        },
        {
          q: '7. How does Parent Payment Allocation work?',
          a: 'Central payments received from a parent customer remain unallocated credits by default. The business owner can allocate them manually or via oldest-outstanding-first.',
        },
        {
          q: '8. How to convert an existing customer into a branch/sub-customer?',
          a: 'Open the customer, tap "Hierarchy", and select an eligible parent account. All historical transactions, payments, and balances are strictly preserved without duplication.',
        },
        {
          q: '9. How does Offline Mode work?',
          a: 'Tally Lake stores all data locally in SQLite on your device first. You can record transactions, bills, and stock adjustments without internet. When connected, changes automatically sync.',
        },
        {
          q: '10. How to send WhatsApp & SMS payment reminders?',
          a: 'Tap the WhatsApp or SMS button in the customer ledger. The app generates the reminder with the latest balance and opens your messaging app prefilled. You review and send manually.',
        },
        {
          q: '11. How does UPI QR collection work?',
          a: 'Configure your UPI ID in settings. In the customer ledger, tap "UPI QR" to display a dynamic payment QR code with the customer\'s outstanding balance.',
        },
        {
          q: '12. How to enable App Lock and PIN security?',
          a: 'In the More tab, select "App Lock & Security". Set a 4-digit PIN. You can also unlock using your device fingerprint or face recognition.',
        },
        {
          q: '13. How to switch between Telugu and English?',
          a: 'In the More tab, choose your preferred language under "App Language". The entire app interface, forms, and reminder templates switch instantly.',
        },
      ];

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('more.faq')}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
      >
        {faqItems.map((item, idx) => {
          const isExpanded = expandedIndex === idx;

          return (
            <TouchableOpacity key={idx} activeOpacity={0.8} onPress={() => toggleExpand(idx)}>
              <Card style={styles.faqCard}>
                <View style={styles.qRow}>
                  <Text style={styles.qText}>{item.q}</Text>
                  <Text style={styles.arrow}>{isExpanded ? '▲' : '▼'}</Text>
                </View>
                {isExpanded && (
                  <View style={styles.aContainer}>
                    <Text style={styles.aText}>{item.a}</Text>
                  </View>
                )}
              </Card>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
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
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  scroll: {
    padding: spacing.lg,
  },
  faqCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  qRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  qText: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
  },
  arrow: {
    fontSize: 14,
    color: colors.textSecondary,
    marginLeft: spacing.sm,
  },
  aContainer: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  aText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    lineHeight: 20,
  },
});
