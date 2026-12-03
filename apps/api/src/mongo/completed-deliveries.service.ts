import { Injectable, Logger } from '@nestjs/common';
import { MongoService } from './mongo.service';

export interface CompletedDeliveryItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface CompletedDeliveryDocument {
  orderId: string;
  orderNumber: string;
  status: string;
  deliveredAt: Date;
  assignedAt?: Date | null;
  pickedUpAt?: Date | null;
  createdAt: Date;
  billing: {
    subtotal: number;
    deliveryFee: number;
    tax: number;
    discount: number;
    total: number;
  };
  payment?: {
    method?: string | null;
    status?: string | null;
    transactionRef?: string | null;
  } | null;
  customer: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  };
  store: {
    id?: string | null;
    name?: string | null;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  };
  deliveryAddress: {
    label?: string | null;
    street?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  };
  deliveryPartner?: {
    id?: string | null;
    userId?: string | null;
    name?: string | null;
    phone?: string | null;
    vehicleType?: string | null;
    vehicleNumber?: string | null;
  } | null;
  items: CompletedDeliveryItem[];
  notes?: string | null;
  archivedAt: Date;
}

@Injectable()
export class CompletedDeliveriesService {
  private readonly logger = new Logger(CompletedDeliveriesService.name);
  private readonly collectionName = 'completed_deliveries';

  constructor(private readonly mongoService: MongoService) {}

  isConnected(): boolean {
    return this.mongoService.isConnected;
  }

  /**
   * Upserts a flattened, zero-join completed delivery document into MongoDB.
   * Safe to call on DELIVERED transitions; failures are logged and never break order completion.
   */
  async archiveOrder(doc: Omit<CompletedDeliveryDocument, 'archivedAt'>): Promise<boolean> {
    const collection = this.mongoService.getCollection<CompletedDeliveryDocument>(
      this.collectionName,
    );
    if (!collection) return false;

    try {
      await collection.updateOne(
        { orderId: doc.orderId },
        {
          $set: {
            ...doc,
            archivedAt: new Date(),
          },
        },
        { upsert: true },
      );
      this.logger.log(`Archived completed delivery #${doc.orderNumber} to MongoDB`);
      return true;
    } catch (err: any) {
      this.logger.warn(
        `Failed to archive completed delivery ${doc.orderId} to MongoDB: ${err.message}`,
      );
      return false;
    }
  }

  /**
   * Zero-join read of a rider's completed deliveries from MongoDB.
   * Returns null if MongoDB is disconnected so callers can fall back cleanly.
   */
  async getPartnerHistory(userId: string): Promise<any[] | null> {
    const collection = this.mongoService.getCollection<CompletedDeliveryDocument>(
      this.collectionName,
    );
    if (!collection) return null;

    const docs = await collection
      .find({ 'deliveryPartner.userId': userId })
      .sort({ deliveredAt: -1 })
      .toArray();

    return docs.map((doc) => ({
      id: `mongo-${doc.orderId}`,
      orderId: doc.orderId,
      status: doc.status,
      deliveredAt: doc.deliveredAt,
      assignedAt: doc.assignedAt ?? doc.createdAt,
      pickedUpAt: doc.pickedUpAt ?? null,
      order: {
        id: doc.orderId,
        orderNumber: doc.orderNumber,
        status: doc.status,
        total: doc.billing.total,
        createdAt: doc.createdAt,
        updatedAt: doc.deliveredAt,
        customer: doc.customer,
        address: doc.deliveryAddress,
        store: doc.store,
        items: doc.items,
        payment: doc.payment,
      },
    }));
  }

  async getByOrderId(orderId: string): Promise<CompletedDeliveryDocument | null> {
    const collection = this.mongoService.getCollection<CompletedDeliveryDocument>(
      this.collectionName,
    );
    if (!collection) return null;
    return collection.findOne({ orderId });
  }
}

