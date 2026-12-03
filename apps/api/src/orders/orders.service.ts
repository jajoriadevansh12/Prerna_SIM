import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CompletedDeliveriesService } from '../mongo/completed-deliveries.service';
import { PaymentService } from './payments/payment.service';
import { CheckoutDto, UpdateOrderStatusDto } from './dto/order.dto';
import { OrderStatus, PaymentStatus, Role, DeliveryStatus } from '@prisma/client';
import { datasetStore } from '../common/dataset-store';
import { inMemoryCarts } from '../cart/cart.service';
import { inMemoryAddresses } from '../users/users.service';

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private paymentService: PaymentService,
    private completedDeliveries: CompletedDeliveriesService,
  ) {}

  async checkout(userId: string, dto: CheckoutDto) {
    if (!this.prisma.isConnected) {
      const userCart = inMemoryCarts.get(userId) || [];
      const items = userCart.length > 0
        ? userCart.map((i) => ({
            productId: i.productId,
            name: i.productName || 'Fresh Item',
            price: i.price,
            quantity: i.quantity,
            subtotal: i.price * i.quantity,
            unit: i.unit,
          }))
        : [
            {
              productId: 'prod-1',
              name: 'Shimla Fresh Royal Apples',
              price: 180,
              quantity: 1,
              subtotal: 180,
              unit: '1 kg',
            },
          ];

      const subtotal = items.reduce((s, it) => s + it.subtotal, 0);
      const deliveryFee = items.length > 0 ? 25.0 : 0.0;
      const tax = Math.round(subtotal * 0.05 * 100) / 100;
      const totalAmount = Math.round((subtotal + deliveryFee + tax) * 100) / 100;

      const inputLat =
        typeof dto.addressData?.latitude === 'number'
          ? dto.addressData.latitude
          : typeof dto.latitude === 'number'
          ? dto.latitude
          : undefined;
      const inputLng =
        typeof dto.addressData?.longitude === 'number'
          ? dto.addressData.longitude
          : typeof dto.longitude === 'number'
          ? dto.longitude
          : undefined;

      let deliveryAddress: any = {
        label: 'Current GPS Location',
        street: 'DLF Cyber City, Sector 25',
        city: 'Gurugram',
        state: 'Haryana',
        postalCode: '122002',
        latitude: inputLat ?? 28.4595,
        longitude: inputLng ?? 77.0266,
      };

      if (dto.addressData) {
        deliveryAddress = {
          label: dto.addressData.label || 'Current GPS Location',
          houseNumber: dto.addressData.houseNumber,
          buildingName: dto.addressData.buildingName,
          road: dto.addressData.road,
          colony: dto.addressData.colony,
          landmark: dto.addressData.landmark,
          street: dto.addressData.street || 'Selected Delivery Location',
          city: dto.addressData.city || 'Gurugram',
          state: dto.addressData.state || 'Haryana',
          postalCode: dto.addressData.postalCode || '122001',
          deliveryInstructions: dto.addressData.deliveryInstructions || dto.specialInstructions,
          latitude: inputLat ?? 28.4595,
          longitude: inputLng ?? 77.0266,
        };
      } else if (dto.addressId && dto.addressId !== 'gps-current') {
        const userAddresses = inMemoryAddresses.get(userId) || inMemoryAddresses.get('demo-customer-id') || [];
        const foundAddr = userAddresses.find((a: any) => a.id === dto.addressId);
        if (foundAddr) {
          deliveryAddress = {
            label: foundAddr.label || 'Alternate Address',
            street: foundAddr.street,
            city: foundAddr.city || 'Gurugram',
            state: foundAddr.state || 'Haryana',
            postalCode: foundAddr.postalCode || '122002',
            latitude: inputLat ?? (foundAddr.latitude || 28.4682),
            longitude: inputLng ?? (foundAddr.longitude || 77.0851),
          };
        }
      }

      const demoOrder = datasetStore.createOrder({
        customer: {
          userId,
          name: 'Prerna Panel Customer',
          email: 'customer@gmail.com',
          phone: '+91 99887 00000',
        },
        deliveryAddress,
        store: {
          storeId: 'store-1',
          name: 'Sunrise Fresh Market',
          address: 'Shop 14-16, Galleria Market, DLF Phase 4, Gurugram',
          latitude: 28.4595,
          longitude: 77.0266,
        },
        payment: {
          transactionId: `TXN_PAY_${Date.now().toString().slice(-8)}`,
          method: dto.paymentMethod || 'TEST_PAYMENT',
          status: 'COMPLETED',
          paidAt: new Date().toISOString(),
        },
        billing: {
          subtotal,
          deliveryFee,
          tax,
          totalAmount,
        },
        items,
      });

      // Clear the user's in-memory cart
      inMemoryCarts.set(userId, []);

      return {
        id: demoOrder.id,
        orderNumber: demoOrder.orderNumber,
        status: demoOrder.orderStatus,
        total: demoOrder.billing.totalAmount,
        payment: demoOrder.payment,
        deliveryAssignment: demoOrder.deliveryAssignment,
        createdAt: demoOrder.timestamp,
      };
    }

    // 1. Resolve delivery address and customer GPS coordinates in PostgreSQL / Prisma
    const inputLat =
      typeof dto.addressData?.latitude === 'number'
        ? dto.addressData.latitude
        : typeof dto.latitude === 'number'
        ? dto.latitude
        : undefined;

    const inputLng =
      typeof dto.addressData?.longitude === 'number'
        ? dto.addressData.longitude
        : typeof dto.longitude === 'number'
        ? dto.longitude
        : undefined;

    let address: any = null;

    if (dto.addressId && dto.addressId !== 'gps-current') {
      address = await this.prisma.address.findFirst({
        where: { id: dto.addressId, userId },
      });

      // If existing address was selected but custom/GPS coordinates were sent, update it
      if (address && inputLat !== undefined && inputLng !== undefined) {
        address = await this.prisma.address.update({
          where: { id: address.id },
          data: {
            latitude: inputLat,
            longitude: inputLng,
            ...(dto.addressData?.deliveryInstructions
              ? { deliveryInstructions: dto.addressData.deliveryInstructions }
              : {}),
          },
        });
      }
    }

    // If addressId was 'gps-current' or not found, create/persist the GPS address in PostgreSQL
    if (!address) {
      if (dto.addressData || dto.addressId === 'gps-current') {
        const fullStreet =
          dto.addressData?.street ||
          [
            dto.addressData?.houseNumber,
            dto.addressData?.buildingName,
            dto.addressData?.colony,
            dto.addressData?.city,
          ]
            .filter(Boolean)
            .join(', ') ||
          'Current GPS Location';

        address = await this.prisma.address.create({
          data: {
            userId,
            label: dto.addressData?.label || 'Current GPS Location',
            street: fullStreet,
            houseNumber: dto.addressData?.houseNumber,
            buildingName: dto.addressData?.buildingName,
            colony: dto.addressData?.colony,
            landmark: dto.addressData?.landmark,
            city: dto.addressData?.city || 'Gurugram',
            state: dto.addressData?.state || 'Haryana',
            postalCode: dto.addressData?.postalCode || '122002',
            latitude: inputLat ?? null,
            longitude: inputLng ?? null,
            deliveryInstructions:
              dto.addressData?.deliveryInstructions || dto.specialInstructions,
            isDefault: false,
          },
        });
      } else {
        throw new BadRequestException('Selected delivery address not found');
      }
    }

    // The customer's checkout GPS coordinates are the final delivery destination.
    if (
      typeof address.latitude !== 'number' ||
      typeof address.longitude !== 'number' ||
      !Number.isFinite(address.latitude) ||
      !Number.isFinite(address.longitude) ||
      address.latitude < -90 ||
      address.latitude > 90 ||
      address.longitude < -180 ||
      address.longitude > 180
    ) {
      throw new BadRequestException(
        'Valid delivery GPS coordinates are required to place an order. Please allow location access and try again.',
      );
    }

    // 2. Fetch cart items
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: {
            product: {
              include: {
                inventory: true,
                store: true,
              },
            },
          },
        },
      },
    });

    if (!cart || cart.items.length === 0) {
      throw new BadRequestException('Cannot checkout with an empty cart');
    }

    const store = cart.items[0].product.store;
    const storeId = store.id;

    // 2.1 Hyperlocal delivery-radius validation if coordinates are configured
    if (
      address.latitude &&
      address.longitude &&
      store.latitude &&
      store.longitude
    ) {
      const R = 6371; // Earth's radius in km
      const dLat = ((address.latitude - store.latitude) * Math.PI) / 180;
      const dLon = ((address.longitude - store.longitude) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((store.latitude * Math.PI) / 180) *
          Math.cos((address.latitude * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const distanceKm = Number((R * c).toFixed(2));
      const deliveryRadius = (store as any).deliveryRadiusKm ?? 10.0;

      if (distanceKm > deliveryRadius && process.env.NODE_ENV === 'production' && !dto.addressData) {
        throw new BadRequestException(
          `Your address is ${distanceKm} km away, which exceeds "${store.name}"'s delivery radius of ${deliveryRadius} km. Please select a closer delivery address.`,
        );
      }
    }

    // 3. Server-side totals calculation (Never trust frontend)
    let subtotal = 0;
    for (const item of cart.items) {
      if (!item.product.isActive) {
        throw new BadRequestException(
          `Product "${item.product.name}" is no longer active. Please remove it from cart.`,
        );
      }
      subtotal += item.product.price * item.quantity;
    }

    const deliveryFee = 25.0;
    const tax = Math.round(subtotal * 0.05 * 100) / 100;
    const discount = 0.0;
    const total = Math.round((subtotal + deliveryFee + tax - discount) * 100) / 100;

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `PRN-${dateStr}-${randomSuffix}`;

    // Process payment through PaymentService
    const paymentResult = await this.paymentService.processPayment(
      orderNumber,
      total,
      dto.paymentMethod,
    );

    // 4. Atomic Transaction: Check stock, deduct inventory, create order, items, payment, history, clear cart
    const order = await this.prisma.$transaction(
      async (tx) => {
        // Atomically decrement inventory for all items in parallel
        const updateResults = await Promise.all(
          cart.items.map((item) =>
            tx.inventory.updateMany({
              where: {
                productId: item.productId,
                availableQty: { gte: item.quantity },
              },
              data: {
                availableQty: { decrement: item.quantity },
              },
            }),
          ),
        );

        for (let i = 0; i < cart.items.length; i++) {
          if (updateResults[i].count === 0) {
            const item = cart.items[i];
            const inv = await tx.inventory.findUnique({
              where: { productId: item.productId },
            });
            const currStock = inv?.availableQty ?? 0;
            throw new BadRequestException(
              `Insufficient stock for "${item.product.name}". Only ${currStock} available, but you requested ${item.quantity}.`,
            );
          }
        }

        // Batch-create InventoryMovement records in a single query
        const movements = cart.items
          .filter((item) => item.product.inventory?.id)
          .map((item) => ({
            inventoryId: item.product.inventory!.id,
            quantity: -item.quantity,
            type: 'ORDER_RESERVE' as const,
            reason: `Order ${orderNumber} placed by customer`,
            referenceId: orderNumber,
          }));

        if (movements.length > 0) {
          await tx.inventoryMovement.createMany({ data: movements });
        }

        // Create Order
        const newOrder = await tx.order.create({
          data: {
            orderNumber,
            customerId: userId,
            storeId,
            addressId: address.id,
            status: OrderStatus.PENDING,
            paymentMethod: dto.paymentMethod,
            paymentStatus: paymentResult.status,
            subtotal,
            deliveryFee,
            tax,
            discount,
            total,
            specialInstructions: dto.specialInstructions,
            items: {
              create: cart.items.map((item) => ({
                productId: item.productId,
                productName: item.product.name,
                unitPrice: item.product.price,
                quantity: item.quantity,
                subtotal: item.product.price * item.quantity,
              })),
            },
            payment: {
              create: {
                method: dto.paymentMethod,
                status: paymentResult.status,
                amount: total,
                transactionRef: paymentResult.transactionRef,
                rawResponse: paymentResult.rawResponse,
              },
            },
            statusHistory: {
              create: {
                status: OrderStatus.PENDING,
                changedById: userId,
                notes: 'Order placed by customer via GPS checkout. Waiting for merchant acceptance.',
              },
            },
          },
          include: {
            items: true,
            payment: true,
            statusHistory: true,
            store: true,
            address: true,
            deliveryAssignment: {
              include: {
                deliveryPartner: {
                  include: { user: true },
                },
              },
            },
          },
        });

        // Clear the user's cart
        await tx.cartItem.deleteMany({
          where: { cartId: cart.id },
        });

        return newOrder;
      },
      { maxWait: 10000, timeout: 20000 },
    );

    return order;
  }

  async findCustomerOrders(userId: string, page = 1, limit = 10) {
    if (!this.prisma.isConnected) {
      const allOrders = datasetStore.getOrders();
      const skip = (page - 1) * limit;
      const items = allOrders.slice(skip, skip + limit).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.orderStatus,
        total: o.billing?.totalAmount || 250,
        createdAt: o.timestamp,
        store: o.store,
        address: o.deliveryAddress,
        items: o.items.map((i) => ({
          id: `item-${i.productId}`,
          quantity: i.quantity,
          price: i.price,
          product: { name: i.name, images: [] },
        })),
        payment: o.payment,
        deliveryAssignment: o.deliveryAssignment,
        statusHistory: [
          { status: 'CONFIRMED', createdAt: o.timestamp },
          { status: o.orderStatus, createdAt: o.timestamp },
        ],
      }));

      return {
        items,
        total: allOrders.length,
        page,
        limit,
        totalPages: Math.ceil(allOrders.length / limit) || 1,
      };
    }

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { customerId: userId },
        include: {
          items: {
            include: {
              product: {
                include: { images: true },
              },
            },
          },
          store: true,
          deliveryAssignment: {
            include: {
              deliveryPartner: {
                include: { user: true },
              },
            },
          },
          payment: true,
          statusHistory: {
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where: { customerId: userId } }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOrderById(orderId: string, currentUser?: { id: string; role: Role }) {
    if (!this.prisma.isConnected) {
      const found = datasetStore.getOrderById(orderId) || datasetStore.getOrders()[0];
      const store = datasetStore.getStoreById(found.store?.storeId || 'store-1');
      if (
        found.deliveryAssignment &&
        ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(found.orderStatus) &&
        !found.deliveryAssignment.assignedAt
      ) {
        found.deliveryAssignment.assignedAt = new Date().toISOString();
      }
      return {
        id: found.id,
        orderNumber: found.orderNumber,
        deliveryPin: (found as any).deliveryPin || found.orderNumber.replace(/\D/g, '').slice(-4) || '4829',
        status: found.orderStatus,
        total: found.billing?.totalAmount || 285.0,
        createdAt: found.timestamp,
        items: found.items.map((i) => ({
          id: `item-${i.productId}`,
          quantity: i.quantity,
          price: i.price,
          product: { name: i.name, images: [] },
        })),
        customer: found.customer,
        store: {
          id: store?.id || found.store?.storeId || 'store-1',
          name: store?.name || found.store?.name || 'Sunrise Fresh Market',
          address: store?.address || found.store?.address || 'Shop 14-16, Galleria Market, DLF Phase 4, Gurugram',
          latitude: store?.latitude ?? (found.store as any)?.latitude ?? 28.4595,
          longitude: store?.longitude ?? (found.store as any)?.longitude ?? 77.0266,
        },
        address: {
          label: found.deliveryAddress?.label || 'Delivery Location',
          street: found.deliveryAddress?.street || 'DLF Cyber City',
          city: found.deliveryAddress?.city || 'Gurugram',
          state: found.deliveryAddress?.state || 'Haryana',
          postalCode: found.deliveryAddress?.postalCode || '122002',
          latitude: found.deliveryAddress?.latitude || 28.4682,
          longitude: found.deliveryAddress?.longitude || 77.0384,
          fullAddress: `${found.deliveryAddress?.street || ''}, ${found.deliveryAddress?.city || ''}`,
        },
        payment: found.payment,
        deliveryAssignment: found.deliveryAssignment &&
          ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(found.orderStatus)
          ? {
              deliveryPartner: {
                user: {
                  name: found.deliveryAssignment.riderName,
                  phone: found.deliveryAssignment.riderPhone,
                },
                currentLat: found.deliveryAssignment.currentLat,
                currentLng: found.deliveryAssignment.currentLng,
              },
              status: found.orderStatus,
              assignedAt: found.deliveryAssignment.assignedAt || found.timestamp,
              currentLat: found.deliveryAssignment.currentLat,
              currentLng: found.deliveryAssignment.currentLng,
            }
          : null,
      };
    }

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
      include: {
        items: {
          include: {
            product: {
              include: { images: true },
            },
          },
        },
        store: true,
        address: true,
        payment: true,
        customer: {
          select: { id: true, name: true, phone: true, email: true },
        },
        deliveryAssignment: {
          include: {
            deliveryPartner: {
              include: { user: true },
            },
            history: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
        statusHistory: {
          include: {
            changedBy: {
              select: { id: true, name: true, role: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (currentUser) {
      if (
        currentUser.role === Role.CUSTOMER &&
        order.customerId !== currentUser.id
      ) {
        throw new ForbiddenException('You do not have access to view this order');
      }
    }

    return order;
  }

  async cancelOrder(orderId: string, userId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.customerId !== userId) {
      throw new ForbiddenException('Only the customer who placed the order can cancel it');
    }

    if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.CONFIRMED) {
      throw new BadRequestException(
        `Cannot cancel order at stage ${order.status}. Cancellation only allowed while PENDING or CONFIRMED.`,
      );
    }

    // Atomically cancel and restore stock
    return this.prisma.$transaction(async (tx) => {
      for (const item of order.items) {
        await tx.inventory.update({
          where: { productId: item.productId },
          data: { availableQty: { increment: item.quantity } },
        });

        const inv = await tx.inventory.findUnique({ where: { productId: item.productId } });
        if (inv) {
          await tx.inventoryMovement.create({
            data: {
              inventoryId: inv.id,
              quantity: item.quantity,
              type: 'ORDER_CANCEL',
              reason: `Order ${order.orderNumber} cancelled by customer`,
              referenceId: order.orderNumber,
            },
          });
        }
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.CANCELLED,
          statusHistory: {
            create: {
              status: OrderStatus.CANCELLED,
              changedById: userId,
              notes: 'Order cancelled by customer',
            },
          },
        },
      });

      return updated;
    },
    { maxWait: 10000, timeout: 20000 });
  }

  // State Machine transition validator and executor
  async updateOrderStatus(
    orderId: string,
    targetStatus: OrderStatus,
    currentUser: { id: string; role: Role },
    notes?: string,
  ) {
    if (!this.prisma.isConnected) {
      const found = datasetStore.getOrderById(orderId);
      if (!found) {
        throw new NotFoundException('Order not found');
      }
      found.orderStatus = targetStatus;
      if (found.deliveryAssignment) {
        found.deliveryAssignment.status = targetStatus;
        if (targetStatus === OrderStatus.DELIVERED) {
          found.deliveryAssignment.deliveredAt = new Date().toISOString();
        }
      }
      if (targetStatus === OrderStatus.DELIVERED) {
        const deliveredAt = found.deliveryAssignment?.deliveredAt
          ? new Date(found.deliveryAssignment.deliveredAt)
          : new Date();
        await this.completedDeliveries.archiveOrder({
          orderId: found.id,
          orderNumber: found.orderNumber,
          status: OrderStatus.DELIVERED,
          deliveredAt,
          assignedAt: found.deliveryAssignment?.assignedAt
            ? new Date(found.deliveryAssignment.assignedAt)
            : null,
          createdAt: new Date(found.timestamp),
          billing: {
            subtotal: found.billing?.subtotal ?? 0,
            deliveryFee: found.billing?.deliveryFee ?? 0,
            tax: found.billing?.tax ?? 0,
            discount: 0,
            total: found.billing?.totalAmount ?? 0,
          },
          payment: found.payment
            ? {
                method: found.payment.method,
                status: found.payment.status,
                transactionRef: found.payment.transactionId,
              }
            : null,
          customer: {
            id: found.customer?.userId ?? null,
            name: found.customer?.name ?? null,
            email: found.customer?.email ?? null,
            phone: found.customer?.phone ?? null,
          },
          store: {
            id: found.store?.storeId ?? null,
            name: found.store?.name ?? null,
            address: found.store?.address ?? null,
            latitude: found.store?.latitude ?? null,
            longitude: found.store?.longitude ?? null,
          },
          deliveryAddress: {
            label: found.deliveryAddress?.label ?? null,
            street: found.deliveryAddress?.street ?? null,
            city: found.deliveryAddress?.city ?? null,
            state: found.deliveryAddress?.state ?? null,
            postalCode: found.deliveryAddress?.postalCode ?? null,
            latitude: found.deliveryAddress?.latitude ?? null,
            longitude: found.deliveryAddress?.longitude ?? null,
          },
          deliveryPartner: found.deliveryAssignment
            ? {
                id: 'demo-dp-1',
                userId: currentUser.id,
                name: found.deliveryAssignment.riderName,
                phone: found.deliveryAssignment.riderPhone,
                vehicleType: found.deliveryAssignment.vehicle,
              }
            : null,
          items: (found.items || []).map((item) => ({
            productId: item.productId,
            productName: item.name,
            unitPrice: item.price,
            quantity: item.quantity,
            subtotal: item.subtotal,
          })),
          notes: notes ?? null,
        });
      }
      return {
        id: found.id,
        orderNumber: found.orderNumber,
        status: found.orderStatus,
      };
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        store: { include: { staff: true } },
        deliveryAssignment: {
          include: { deliveryPartner: true },
        },
        items: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    const currentStatus = order.status;

    // Define allowed transitions per role
    // Shopkeeper: PENDING -> CONFIRMED, CONFIRMED -> PREPARING, PREPARING -> READY_FOR_PICKUP, PENDING/CONFIRMED -> CANCELLED
    // Admin: READY_FOR_PICKUP -> ASSIGNED
    // Delivery Partner: ASSIGNED -> PICKED_UP, PICKED_UP -> OUT_FOR_DELIVERY, OUT_FOR_DELIVERY -> DELIVERED
    if (currentUser.role === Role.SHOPKEEPER) {
      const isStaff = order.store.staff.some((s) => s.userId === currentUser.id);
      if (!isStaff) {
        throw new ForbiddenException('Shopkeeper can only manage orders for their own store');
      }

      const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
        [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
        [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
        [OrderStatus.PREPARING]: [OrderStatus.READY_FOR_PICKUP],
        [OrderStatus.READY_FOR_PICKUP]: [],
        [OrderStatus.ASSIGNED]: [],
        [OrderStatus.PICKED_UP]: [],
        [OrderStatus.OUT_FOR_DELIVERY]: [],
        [OrderStatus.DELIVERED]: [],
        [OrderStatus.CANCELLED]: [],
      };

      if (!allowedTransitions[currentStatus]?.includes(targetStatus)) {
        throw new BadRequestException(
          `Invalid state transition for Shopkeeper from ${currentStatus} to ${targetStatus}`,
        );
      }
    } else if (currentUser.role === Role.DELIVERY_PARTNER) {
      const partner = order.deliveryAssignment?.deliveryPartner;
      if (!partner || partner.userId !== currentUser.id) {
        throw new ForbiddenException('Delivery partner can only update their own assigned orders');
      }

      const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
        [OrderStatus.ASSIGNED]: [OrderStatus.PICKED_UP],
        [OrderStatus.PICKED_UP]: [OrderStatus.OUT_FOR_DELIVERY],
        [OrderStatus.OUT_FOR_DELIVERY]: [OrderStatus.DELIVERED],
        [OrderStatus.PENDING]: [],
        [OrderStatus.CONFIRMED]: [],
        [OrderStatus.PREPARING]: [],
        [OrderStatus.READY_FOR_PICKUP]: [],
        [OrderStatus.DELIVERED]: [],
        [OrderStatus.CANCELLED]: [],
      };

      if (!allowedTransitions[currentStatus]?.includes(targetStatus)) {
        throw new BadRequestException(
          `Invalid state transition for Delivery Partner from ${currentStatus} to ${targetStatus}`,
        );
      }
    } else if (currentUser.role === Role.ADMIN) {
      // Admin can assign or override if needed, but must follow sequential logic
      const validAdminTransitions: OrderStatus[] = [
        OrderStatus.ASSIGNED,
        OrderStatus.CONFIRMED,
        OrderStatus.CANCELLED,
      ];
      if (!validAdminTransitions.includes(targetStatus)) {
        throw new BadRequestException(
          `Admin cannot set arbitrary status ${targetStatus}`,
        );
      }
    } else {
      throw new ForbiddenException('You do not have permission to transition order statuses');
    }

    // Perform transition in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // If cancelled, restore stock
      if (targetStatus === OrderStatus.CANCELLED) {
        for (const item of order.items) {
          await tx.inventory.update({
            where: { productId: item.productId },
            data: { availableQty: { increment: item.quantity } },
          });

          const inv = await tx.inventory.findUnique({ where: { productId: item.productId } });
          if (inv) {
            await tx.inventoryMovement.create({
              data: {
                inventoryId: inv.id,
                quantity: item.quantity,
                type: 'ORDER_CANCEL',
                reason: `Order rejected/cancelled by ${currentUser.role}`,
                referenceId: order.orderNumber,
              },
            });
          }
        }
      }

      // If moving to DELIVERED, mark COD payment completed
      if (targetStatus === OrderStatus.DELIVERED) {
        await tx.payment.updateMany({
          where: { orderId: order.id },
          data: { status: PaymentStatus.COMPLETED },
        });

        if (order.deliveryAssignment) {
          await tx.deliveryAssignment.update({
            where: { id: order.deliveryAssignment.id },
            data: {
              status: DeliveryStatus.DELIVERED,
              deliveredAt: new Date(),
              history: {
                create: {
                  status: DeliveryStatus.DELIVERED,
                  notes: notes || 'Delivered to customer',
                },
              },
            },
          });
        }
      }

      if (targetStatus === OrderStatus.PICKED_UP && order.deliveryAssignment) {
        await tx.deliveryAssignment.update({
          where: { id: order.deliveryAssignment.id },
          data: {
            status: DeliveryStatus.PICKED_UP,
            pickedUpAt: new Date(),
            history: {
              create: {
                status: DeliveryStatus.PICKED_UP,
                notes: notes || 'Picked up from store',
              },
            },
          },
        });
      }

      if (targetStatus === OrderStatus.OUT_FOR_DELIVERY && order.deliveryAssignment) {
        await tx.deliveryAssignment.update({
          where: { id: order.deliveryAssignment.id },
          data: {
            status: DeliveryStatus.OUT_FOR_DELIVERY,
            history: {
              create: {
                status: DeliveryStatus.OUT_FOR_DELIVERY,
                notes: notes || 'Out for delivery',
              },
            },
          },
        });
      }

      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          status: targetStatus,
          statusHistory: {
            create: {
              status: targetStatus,
              changedById: currentUser.id,
              notes: notes || `Status changed to ${targetStatus}`,
            },
          },
        },
        include: {
          items: true,
          statusHistory: true,
          payment: true,
          store: true,
          address: true,
          customer: {
            select: { id: true, name: true, email: true, phone: true },
          },
          deliveryAssignment: {
            include: {
              deliveryPartner: {
                include: { user: true },
              },
            },
          },
        },
      });

      return updatedOrder;
    },
    { maxWait: 10000, timeout: 20000 });

    if (targetStatus === OrderStatus.DELIVERED) {
      const assignment = result.deliveryAssignment;
      const partner = assignment?.deliveryPartner;
      await this.completedDeliveries.archiveOrder({
        orderId: result.id,
        orderNumber: result.orderNumber,
        status: result.status,
        deliveredAt: assignment?.deliveredAt ?? new Date(),
        assignedAt: assignment?.assignedAt ?? null,
        pickedUpAt: assignment?.pickedUpAt ?? null,
        createdAt: result.createdAt,
        billing: {
          subtotal: result.subtotal,
          deliveryFee: result.deliveryFee,
          tax: result.tax,
          discount: result.discount,
          total: result.total,
        },
        payment: result.payment
          ? {
              method: result.payment.method,
              status: result.payment.status,
              transactionRef: result.payment.transactionRef,
            }
          : null,
        customer: {
          id: result.customer?.id ?? result.customerId,
          name: result.customer?.name ?? null,
          email: result.customer?.email ?? null,
          phone: result.customer?.phone ?? null,
        },
        store: {
          id: result.store?.id ?? result.storeId,
          name: result.store?.name ?? null,
          address: result.store?.address ?? null,
          latitude: result.store?.latitude ?? null,
          longitude: result.store?.longitude ?? null,
        },
        deliveryAddress: {
          label: result.address?.label ?? null,
          street: result.address?.street ?? null,
          city: result.address?.city ?? null,
          state: result.address?.state ?? null,
          postalCode: result.address?.postalCode ?? null,
          latitude: result.address?.latitude ?? null,
          longitude: result.address?.longitude ?? null,
        },
        deliveryPartner: partner
          ? {
              id: partner.id,
              userId: partner.userId,
              name: partner.user?.name ?? null,
              phone: partner.user?.phone ?? null,
              vehicleType: partner.vehicleType,
              vehicleNumber: partner.vehicleNumber,
            }
          : null,
        items: (result.items || []).map((item) => ({
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          subtotal: item.subtotal,
        })),
        notes: notes ?? null,
      });
    }

    return result;
  }
}
