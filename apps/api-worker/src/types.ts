import { AuthSessionPayload } from '@tally-lake/contracts';
import {
  TallyLakeDb,
  IUserRepository,
  IOtpRepository,
  IBusinessRepository,
  ICustomerRepository,
  ILedgerRepository,
  IPaymentRepository,
  IInvoiceRepository,
  IInventoryRepository,
  ISyncRepository,
  IAttachmentRepository,
} from '@tally-lake/database';
import { FileStorage } from './services/storage/file-storage';

export interface Env {
  ENVIRONMENT: string;
  JWT_SECRET?: string;
  DATABASE_URL?: string; // Local development direct URL
  HYPERDRIVE?: {
    connectionString: string;
  };
  ATTACHMENTS_BUCKET?: R2Bucket;
  META_WHATSAPP_PHONE_NUMBER_ID?: string;
  META_WHATSAPP_ACCESS_TOKEN?: string;
  META_WHATSAPP_API_VERSION?: string;
  AUTH_OTP_CHANNEL?: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
}

export interface Repositories {
  users: IUserRepository;
  otps: IOtpRepository;
  businesses: IBusinessRepository;
  customers: ICustomerRepository;
  ledger: ILedgerRepository;
  payments: IPaymentRepository;
  invoices: IInvoiceRepository;
  inventory: IInventoryRepository;
  sync: ISyncRepository;
  attachments: IAttachmentRepository;
}

export type HonoVariables = {
  db: TallyLakeDb;
  repos: Repositories;
  storage: FileStorage;
  /** False when no R2 bucket is bound (uploads would not persist). */
  storageAvailable?: boolean;
  auth?: AuthSessionPayload;
};
