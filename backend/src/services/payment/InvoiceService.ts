import { eq, and, gte, lte, sql } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { invoices, paymentMethods } from '../../db/schema/payments';
import { AppError } from '../../middleware/errorHandler';
import { generateInvoiceNumber } from '../../utils/fingerprint';
import { InvoiceLineItem } from '../../types/payment';
import { getCurrentUserId } from '../../utils/context';
import { users } from '../../db/schema/users';

export class InvoiceService {
  private readonly db = getDatabase();

  async generate(data: {
    clientName: string;
    clientEmail: string;
    clientAddress?: string;
    items: InvoiceLineItem[];
    taxRate?: number;
    notes?: string;
    dueDate?: Date;
    paymentMethodId?: string;
  }) {
    const userId = getCurrentUserId();
    
    // Get next sequence number
    const [{ count }] = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(invoices)
      .where(eq(invoices.userId, userId));

    const sequence = Number(count) + 1;
    const invoiceNumber = generateInvoiceNumber(sequence);

    const subtotal = data.items.reduce((sum, item) => sum + item.total, 0);
    const tax = subtotal * ((data.taxRate ?? 0) / 100);
    const total = subtotal + tax;

    let paymentDetails: any = null;
    let paymentLink: string | null = null;

    if (data.paymentMethodId) {
      const [method] = await this.db
        .select()
        .from(paymentMethods)
        .where(and(eq(paymentMethods.id, data.paymentMethodId), eq(paymentMethods.userId, userId)))
        .limit(1);

      if (method) {
        paymentDetails = {
          id: method.id,
          name: method.name,
          type: method.type,
          details: method.details,
        };
        const details = method.details as any;
        paymentLink = details?.url || details?.paymentLink || details?.link || details?.payPalMeUrl || details?.email || null;
      }
    }

    if (!paymentLink) {
      // Fetch user's payment settings to get the default payment link
      const [user] = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      paymentLink = (user?.paymentSettings as any)?.paymentLink || null;
    }

    const [invoice] = await this.db
      .insert(invoices)
      .values({
        userId,
        invoiceNumber,
        clientName: data.clientName,
        clientEmail: data.clientEmail,
        clientAddress: data.clientAddress || null,
        items: data.items,
        subtotal: String(subtotal.toFixed(2)),
        tax: String(tax.toFixed(2)),
        total: String(total.toFixed(2)),
        status: 'draft',
        notes: data.notes || null,
        dueDate: data.dueDate || null,
        paymentLink,
        paymentDetails,
      })
      .returning();

    return invoice;
  }

  async getById(id: string) {
    const [invoice] = await this.db
      .select()
      .from(invoices)
      .where(eq(invoices.id, id))
      .limit(1);
    if (!invoice) throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
    return invoice;
  }

  async list(filters: { status?: string; search?: string; page?: number; limit?: number }) {
    const { status, search, page = 1, limit = 20 } = filters;
    const offset = (page - 1) * limit;

    const conditions = [eq(invoices.userId, getCurrentUserId())];
    if (status) conditions.push(eq(invoices.status, status) as any);
    if (search) conditions.push(
      sql`(${invoices.clientName} ILIKE ${'%' + search + '%'} OR ${invoices.invoiceNumber} ILIKE ${'%' + search + '%'})` as any,
    );

    const rows = await this.db
      .select()
      .from(invoices)
      .where(and(...conditions))
      .orderBy(sql`created_at DESC`)
      .limit(limit)
      .offset(offset);

    const [{ count }] = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(invoices)
      .where(eq(invoices.userId, getCurrentUserId()));

    return { rows, total: Number(count) };
  }

  async markPaid(id: string) {
    const [updated] = await this.db
      .update(invoices)
      .set({ status: 'paid', paidAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();
    if (!updated) throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
    return updated;
  }

  async markSent(id: string) {
    const [updated] = await this.db
      .update(invoices)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();
    return updated;
  }
}
