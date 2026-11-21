import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  StructuredAddressSchema,
  formatStructuredAddress,
  CustomerSchema,
  SupplierSchema,
  UpdateCustomerAddressSchema,
  UpdateCustomerProfileSchema,
} from '@tally-lake/contracts';

describe('Structured Address & Profile Contracts (Milestone M8)', () => {
  describe('StructuredAddressSchema Validation', () => {
    it('validates a complete, valid Indian structured address', () => {
      const validAddress = {
        flatBuilding: 'D.no 102, prime castle',
        areaLocality: 'bachupally',
        pincode: '500090',
        city: 'Nizampet',
        state: 'Telangana',
        shippingSameAsBilling: true,
      };

      const parsed = StructuredAddressSchema.parse(validAddress);
      assert.equal(parsed.flatBuilding, 'D.no 102, prime castle');
      assert.equal(parsed.areaLocality, 'bachupally');
      assert.equal(parsed.pincode, '500090');
      assert.equal(parsed.city, 'Nizampet');
      assert.equal(parsed.state, 'Telangana');
      assert.equal(parsed.shippingSameAsBilling, true);
      assert.equal(parsed.shippingAddress, undefined);
    });

    it('defaults shippingSameAsBilling to true when omitted', () => {
      const address = {
        flatBuilding: 'Shop 4, Market Complex',
        areaLocality: 'Gandhinagar',
        pincode: '500020',
        city: 'Hyderabad',
        state: 'Telangana',
      };

      const parsed = StructuredAddressSchema.parse(address);
      assert.equal(parsed.shippingSameAsBilling, true);
    });

    it('accepts custom shipping address when shippingSameAsBilling is false', () => {
      const address = {
        flatBuilding: 'Warehouse 12',
        areaLocality: 'Autonagar',
        pincode: '520007',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingAddress: 'Plot 45, Industrial Estate, Vijayawada - 520007',
      };

      const parsed = StructuredAddressSchema.parse(address);
      assert.equal(parsed.shippingSameAsBilling, false);
      assert.equal(parsed.shippingAddress, 'Plot 45, Industrial Estate, Vijayawada - 520007');
    });

    describe('Pincode 6-digit regex validation', () => {
      it('accepts valid 6-digit PIN codes across Indian postal zones', () => {
        const validPins = ['500090', '110001', '400001', '600001', '700001', '560001'];
        for (const pin of validPins) {
          const res = StructuredAddressSchema.safeParse({
            flatBuilding: 'Flat 1',
            areaLocality: 'Area 1',
            pincode: pin,
            city: 'City',
            state: 'State',
          });
          assert.equal(res.success, true, `Expected PIN ${pin} to be valid`);
        }
      });

      it('rejects invalid PIN codes (length, non-numeric, format)', () => {
        const invalidPins = [
          '50009', // 5 digits
          '5000901', // 7 digits
          '50009A', // alphanumeric
          'ABCDEF', // alphabetic
          '500-090', // hyphenated
          '500 090', // space
          '', // empty
        ];
        for (const pin of invalidPins) {
          const res = StructuredAddressSchema.safeParse({
            flatBuilding: 'Flat 1',
            areaLocality: 'Area 1',
            pincode: pin,
            city: 'City',
            state: 'State',
          });
          assert.equal(res.success, false, `Expected PIN ${pin} to fail validation`);
        }
      });
    });

    describe('Mandatory fields and length bounds', () => {
      it('rejects empty or whitespace-only flatBuilding', () => {
        const res = StructuredAddressSchema.safeParse({
          flatBuilding: '   ',
          areaLocality: 'Locality',
          pincode: '500090',
          city: 'City',
          state: 'State',
        });
        assert.equal(res.success, false);
      });

      it('rejects flatBuilding exceeding 200 characters', () => {
        const res = StructuredAddressSchema.safeParse({
          flatBuilding: 'A'.repeat(201),
          areaLocality: 'Locality',
          pincode: '500090',
          city: 'City',
          state: 'State',
        });
        assert.equal(res.success, false);
      });

      it('rejects empty areaLocality', () => {
        const res = StructuredAddressSchema.safeParse({
          flatBuilding: 'Flat 101',
          areaLocality: '',
          pincode: '500090',
          city: 'City',
          state: 'State',
        });
        assert.equal(res.success, false);
      });

      it('rejects city exceeding 100 characters', () => {
        const res = StructuredAddressSchema.safeParse({
          flatBuilding: 'Flat 101',
          areaLocality: 'Locality',
          pincode: '500090',
          city: 'C'.repeat(101),
          state: 'State',
        });
        assert.equal(res.success, false);
      });

      it('rejects state exceeding 100 characters', () => {
        const res = StructuredAddressSchema.safeParse({
          flatBuilding: 'Flat 101',
          areaLocality: 'Locality',
          pincode: '500090',
          city: 'City',
          state: 'S'.repeat(101),
        });
        assert.equal(res.success, false);
      });
    });
  });

  describe('formatStructuredAddress Helper', () => {
    it('formats a complete address matching Khatabook reference format', () => {
      const formatted = formatStructuredAddress({
        flatBuilding: 'D.no 102, prime castle',
        areaLocality: 'bachupally',
        city: 'Nizampet',
        state: 'Telangana',
        pincode: '500090',
      });
      assert.equal(formatted, 'D.no 102, prime castle, bachupally, Nizampet, Telangana - 500090');
    });

    it('supports buildingNumber alias from SQLite column representation', () => {
      const formatted = formatStructuredAddress({
        buildingNumber: 'Flat 304, Royal Palms',
        areaLocality: 'Kukatpally',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500072',
      });
      assert.equal(formatted, 'Flat 304, Royal Palms, Kukatpally, Hyderabad, Telangana - 500072');
    });

    it('safely handles missing or empty optional components without double commas', () => {
      const partial1 = formatStructuredAddress({
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      });
      assert.equal(partial1, 'Bengaluru, Karnataka - 560001');

      const partial2 = formatStructuredAddress({
        flatBuilding: 'Shop 10',
        pincode: '500001',
      });
      assert.equal(partial2, 'Shop 10 - 500001');

      const onlyPin = formatStructuredAddress({
        pincode: '500090',
      });
      assert.equal(onlyPin, '500090');

      const empty = formatStructuredAddress({});
      assert.equal(empty, '');
    });
  });

  describe('CustomerSchema & SupplierSchema Address and Profile Extensions', () => {
    it('validates customer with all extended address and profile fields', () => {
      const now = new Date().toISOString();
      const customer = {
        id: '11111111-1111-4111-8111-111111111111',
        businessId: '22222222-2222-4222-8222-222222222222',
        name: 'Sita Ram',
        phone: '+919876543210',
        address: 'D.no 102, prime castle, bachupally, Nizampet, Telangana - 500090',
        buildingNumber: 'D.no 102, prime castle',
        areaLocality: 'bachupally',
        pincode: '500090',
        city: 'Nizampet',
        state: 'Telangana',
        shippingSameAsBilling: true,
        shippingAddress: null,
        gstin: '36AAAAA0000A1Z5',
        photoUri: 'file:///data/user/0/app/cache/photo.jpg',
        smsLanguage: 'Telugu',
        smsEnabled: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      const parsed = CustomerSchema.parse(customer);
      assert.equal(parsed.name, 'Sita Ram');
      assert.equal(parsed.gstin, '36AAAAA0000A1Z5');
      assert.equal(parsed.photoUri, 'file:///data/user/0/app/cache/photo.jpg');
      assert.equal(parsed.smsLanguage, 'Telugu');
      assert.equal(parsed.smsEnabled, true);
    });

    it('validates supplier with all extended address and profile fields', () => {
      const now = new Date().toISOString();
      const supplier = {
        id: '33333333-3333-4333-8333-333333333333',
        businessId: '22222222-2222-4222-8222-222222222222',
        name: 'Balaji Wholesalers',
        phone: '+919988776655',
        address: 'Wholesale Market, Hyderabad - 500012',
        buildingNumber: 'Shop 15',
        areaLocality: 'Begum Bazaar',
        pincode: '500012',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown 3, Kattedan, Hyderabad - 500077',
        gstin: '36BBBBB0000B1Z2',
        photoUri: null,
        smsLanguage: 'English',
        smsEnabled: true,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT' as const,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      const parsed = SupplierSchema.parse(supplier);
      assert.equal(parsed.name, 'Balaji Wholesalers');
      assert.equal(parsed.gstin, '36BBBBB0000B1Z2');
      assert.equal(parsed.shippingSameAsBilling, false);
      assert.equal(parsed.shippingAddress, 'Godown 3, Kattedan, Hyderabad - 500077');
    });

    describe('GSTIN 15-character validation', () => {
      it('accepts valid 15-character alphanumeric Indian GSTINs', () => {
        const validGstins = [
          '36AAAAA0000A1Z5',
          '29ABCDE1234F2Z5',
          '27AAACG0569P1Z8',
          '07AAAAA0000A1Z5',
        ];
        for (const gstin of validGstins) {
          const res = CustomerSchema.shape.gstin.safeParse(gstin);
          assert.equal(res.success, true, `Expected GSTIN ${gstin} to pass`);
        }
      });

      it('rejects invalid GSTINs (wrong length or special characters)', () => {
        const invalidGstins = [
          '36AAAAA0000A1Z', // 14 chars
          '36AAAAA0000A1Z55', // 16 chars
          '36AAAAA-000A1Z5', // hyphen
          '36AAAAA 000A1Z5', // space
          '36AAAAA@000A1Z5', // symbol
        ];
        for (const gstin of invalidGstins) {
          const res = CustomerSchema.shape.gstin.safeParse(gstin);
          assert.equal(res.success, false, `Expected GSTIN ${gstin} to fail`);
        }
      });

      it('accepts null or undefined for optional GSTIN', () => {
        assert.equal(CustomerSchema.shape.gstin.safeParse(null).success, true);
        assert.equal(CustomerSchema.shape.gstin.safeParse(undefined).success, true);
      });
    });

    describe('UpdateCustomerProfileSchema', () => {
      it('allows partial profile updates with any subset of fields', () => {
        const update1 = UpdateCustomerProfileSchema.parse({
          smsLanguage: 'Hindi',
        });
        assert.equal(update1.smsLanguage, 'Hindi');

        const update2 = UpdateCustomerProfileSchema.parse({
          photoUri: 'file:///path/to/image.png',
          smsEnabled: false,
        });
        assert.equal(update2.photoUri, 'file:///path/to/image.png');
        assert.equal(update2.smsEnabled, false);

        const update3 = UpdateCustomerProfileSchema.parse({
          gstin: '36AAAAA0000A1Z5',
          name: 'New Name',
        });
        assert.equal(update3.gstin, '36AAAAA0000A1Z5');
        assert.equal(update3.name, 'New Name');
      });
    });
  });
});
