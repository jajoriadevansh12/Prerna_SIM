import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as dns from 'dns';
import { Collection, Db, Document, MongoClient } from 'mongodb';

@Injectable()
export class MongoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('MongoService');
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private _isConnected = false;

  get isConnected(): boolean {
    return this._isConnected && this.db !== null;
  }

  async onModuleInit() {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) {
      this.logger.warn(
        '⚠️ MONGODB_URI is not set. Completed delivery archiving to MongoDB is disabled.',
      );
      return;
    }

    try {
      if (uri.startsWith('mongodb+srv://')) {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
      }
      this.client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
      });
      await this.client.connect();

      const dbName = process.env.MONGODB_DB_NAME?.trim() || 'prerna_store';
      this.db = this.client.db(dbName);
      await this.db.command({ ping: 1 });
      this._isConnected = true;

      // Ensure indexes for fast zero-join completed delivery lookups
      const completed = this.db.collection('completed_deliveries');
      await Promise.all([
        completed.createIndex({ orderId: 1 }, { unique: true }),
        completed.createIndex({ 'deliveryPartner.userId': 1, deliveredAt: -1 }),
        completed.createIndex({ 'customer.id': 1, deliveredAt: -1 }),
      ]);

      this.logger.log(`✅ Connected to MongoDB (${dbName}) successfully`);
    } catch (err: any) {
      this._isConnected = false;
      this.db = null;
      if (this.client) {
        await this.client.close().catch(() => undefined);
        this.client = null;
      }
      this.logger.warn(
        `⚠️ Could not connect to MongoDB. Continuing without MongoDB archive. Details: ${err.message}`,
      );
    }
  }

  getDb(): Db | null {
    return this.db;
  }

  getCollection<T extends Document = Document>(name: string): Collection<T> | null {
    if (!this.db) return null;
    return this.db.collection<T>(name);
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.close().catch(() => undefined);
      this.client = null;
      this.db = null;
      this._isConnected = false;
    }
  }
}

