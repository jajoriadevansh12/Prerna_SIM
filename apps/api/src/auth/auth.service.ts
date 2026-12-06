import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto, LoginDto, ResetPasswordDto } from './dto/auth.dto';
import { Role } from '@prisma/client';
import { jwtConstants } from './constants';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existing) {
      throw new BadRequestException('An account with this email already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        name: dto.name,
        phone: dto.phone,
        role: Role.CUSTOMER,
        cart: {
          create: {},
        },
      },
    });

    const tokens = await this.generateTokens(user.id, user.email, user.role);

    const refreshTokenExpiresAt = new Date();
    refreshTokenExpiresAt.setDate(refreshTokenExpiresAt.getDate() + 7);
    await this.prisma.refreshToken.create({
      data: {
        token: tokens.refreshToken,
        userId: user.id,
        expiresAt: refreshTokenExpiresAt,
      },
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
      },
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const emailKey = dto.email.toLowerCase();
    const demoAccounts: Record<string, any> = {
      'merchant@gmail.com': {
        id: 'demo-merchant-id',
        name: 'Rajesh Kumar (Merchant)',
        email: 'merchant@gmail.com',
        phone: '+91 9876543212',
        role: Role.SHOPKEEPER,
        store: {
          id: 'demo-store-1',
          name: 'Prerna Fresh Mart - DLF Phase 4',
          slug: 'prerna-fresh-mart-dlf-phase-4',
          address: 'Shop 12, Galleria Market, DLF Phase 4, Gurugram',
          city: 'Gurugram',
          state: 'Haryana',
          postalCode: '122002',
          latitude: 28.4682,
          longitude: 77.0851,
          deliveryRadiusKm: 8,
          isActive: true,
          rating: 4.8,
        },
        deliveryPartner: null,
      },
      'customer@gmail.com': {
        id: 'demo-customer-id',
        name: 'Aarav Sharma',
        email: 'customer@gmail.com',
        phone: '+91 9876543210',
        role: Role.CUSTOMER,
        store: null,
        deliveryPartner: null,
      },
      'deliverypartner@gmail.com': {
        id: 'demo-rider-id',
        name: 'Vikram Singh (Rider)',
        email: 'deliverypartner@gmail.com',
        phone: '+91 9876543213',
        role: Role.DELIVERY_PARTNER,
        store: null,
        deliveryPartner: {
          id: 'demo-dp-1',
          vehicleType: 'EV Bike',
          vehicleNumber: 'HR-26-EE-1024',
          currentLat: 28.4625,
          currentLng: 77.0892,
          isAvailable: true,
        },
      },
      'admin@gmail.com': {
        id: 'demo-admin-id',
        name: 'System Administrator',
        email: 'admin@gmail.com',
        phone: '+91 9876543211',
        role: Role.ADMIN,
        store: null,
        deliveryPartner: null,
      },
      'customer@prernastore.local': {
        id: 'demo-customer-id',
        name: 'Customer Demo',
        email: 'customer@prernastore.local',
        phone: '+91 9876543210',
        role: Role.CUSTOMER,
        store: null,
        deliveryPartner: null,
      },
      'shopkeeper1@prernastore.local': {
        id: 'demo-merchant-id',
        name: 'Shopkeeper Demo',
        email: 'shopkeeper1@prernastore.local',
        phone: '+91 9876543212',
        role: Role.SHOPKEEPER,
        store: {
          id: 'demo-store-1',
          name: 'Prerna Fresh Mart - DLF Phase 4',
          slug: 'prerna-fresh-mart-dlf-phase-4',
          address: 'Shop 12, Galleria Market, DLF Phase 4, Gurugram',
          city: 'Gurugram',
          state: 'Haryana',
          postalCode: '122002',
          latitude: 28.4682,
          longitude: 77.0851,
          deliveryRadiusKm: 8,
          isActive: true,
          rating: 4.8,
        },
        deliveryPartner: null,
      },
      'delivery1@prernastore.local': {
        id: 'demo-rider-id',
        name: 'Rider Demo',
        email: 'delivery1@prernastore.local',
        phone: '+91 9876543213',
        role: Role.DELIVERY_PARTNER,
        store: null,
        deliveryPartner: {
          id: 'demo-dp-1',
          vehicleType: 'EV Bike',
          vehicleNumber: 'HR-26-EE-1024',
          currentLat: 28.4625,
          currentLng: 77.0892,
          isAvailable: true,
        },
      },
      'admin@prernastore.local': {
        id: 'demo-admin-id',
        name: 'Admin Demo',
        email: 'admin@prernastore.local',
        phone: '+91 9876543211',
        role: Role.ADMIN,
        store: null,
        deliveryPartner: null,
      },
    };

    const isDemoPassword = dto.password === '2026@prerna' || dto.password === 'Prerna@123';

    if (!this.prisma.isConnected) {
      if (demoAccounts[emailKey] && isDemoPassword) {
        const demoUser = demoAccounts[emailKey];
        const tokens = await this.generateTokens(demoUser.id, demoUser.email, demoUser.role);
        return {
          user: demoUser,
          ...tokens,
        };
      }
      throw new UnauthorizedException(
        'Database server is offline at localhost:5432. Please connect PostgreSQL or use University Panel Demo Accounts (password: 2026@prerna).',
      );
    }

    let user: any = null;
    try {
      user = await this.prisma.user.findUnique({
        where: { email: emailKey },
        include: {
          storeStaff: {
            include: { store: true },
          },
          deliveryPartner: true,
        },
      });
    } catch (dbError: any) {
      if (demoAccounts[emailKey] && isDemoPassword) {
        const demoUser = demoAccounts[emailKey];
        const tokens = await this.generateTokens(demoUser.id, demoUser.email, demoUser.role);
        return {
          user: demoUser,
          ...tokens,
        };
      }
      throw new UnauthorizedException(
        'Database server is offline at localhost:5432. Please connect PostgreSQL or use University Panel Demo Accounts (password: 2026@prerna).',
      );
    }

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Your account has been deactivated. Please contact support.',
      );
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.generateTokens(user.id, user.email, user.role);

    try {
      const refreshTokenExpiresAt = new Date();
      refreshTokenExpiresAt.setDate(refreshTokenExpiresAt.getDate() + 7);
      await this.prisma.refreshToken.create({
        data: {
          token: tokens.refreshToken,
          userId: user.id,
          expiresAt: refreshTokenExpiresAt,
        },
      });
    } catch {
      // Continue even if refresh token persistence fails
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        store: user.storeStaff[0]?.store || null,
        deliveryPartner: user.deliveryPartner || null,
      },
      ...tokens,
    };
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: jwtConstants.refreshSecret,
      });

      const stored = await this.prisma.refreshToken.findFirst({
        where: { token: refreshToken, revoked: false },
      });

      if (!stored || stored.expiresAt < new Date()) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      // Rotate: revoke old, issue new
      const newTokens = await this.prisma.$transaction(async (tx) => {
        await tx.refreshToken.update({
          where: { token: refreshToken },
          data: { revoked: true },
        });

        const tokens = await this.generateTokens(user.id, user.email, user.role);

        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);
        await tx.refreshToken.create({
          data: {
            token: tokens.refreshToken,
            userId: user.id,
            expiresAt,
          },
        });
        return tokens;
      });

      return newTokens;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async forgotPassword(email: string) {
    // Generate cryptographically secure token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    // Always silently proceed (no user enumeration)
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (user) {
      // Invalidate any existing unused tokens for this email
      await this.prisma.passwordResetToken.updateMany({
        where: { email: email.toLowerCase(), used: false },
        data: { used: true },
      });

      await this.prisma.passwordResetToken.create({
        data: {
          tokenHash,
          email: email.toLowerCase(),
          expiresAt,
          used: false,
        },
      });
    }

    const resetLink = `http://localhost:3000/reset-password?token=${rawToken}&email=${encodeURIComponent(email)}`;

    console.log('\n======================================================');
    console.log('🔑 [PASSWORD RESET CONSOLE]');
    console.log(`User: ${email}`);
    console.log(`Reset Link: ${resetLink}`);
    console.log('======================================================\n');
    this.logger.log(`Password reset link generated for ${email}`);

    return {
      message:
        'If the email exists in our system, a password reset link has been dispatched.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(dto.token)
      .digest('hex');

    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (
      !resetRecord ||
      resetRecord.used ||
      resetRecord.expiresAt < new Date() ||
      resetRecord.email.toLowerCase() !== dto.email.toLowerCase()
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    // Update password and mark token as used atomically
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { tokenHash },
        data: { used: true },
      }),
      // Revoke all existing refresh tokens (force re-login)
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revoked: false },
        data: { revoked: true },
      }),
    ]);

    this.logger.log(`Password reset successful for ${dto.email}`);

    return { message: 'Password has been reset successfully. Please log in with your new password.' };
  }

  async getMe(userId: string) {
    if (!this.prisma.isConnected) {
      if (userId === 'demo-merchant-id') {
        return {
          id: 'demo-merchant-id',
          email: 'merchant@gmail.com',
          name: 'Rajesh Kumar (Merchant)',
          phone: '+91 9876543212',
          role: Role.SHOPKEEPER,
          addresses: [],
          store: {
            id: 'demo-store-1',
            name: 'Prerna Fresh Mart - DLF Phase 4',
            slug: 'prerna-fresh-mart-dlf-phase-4',
            address: 'Shop 12, Galleria Market, DLF Phase 4, Gurugram',
            city: 'Gurugram',
            state: 'Haryana',
            postalCode: '122002',
            latitude: 28.4682,
            longitude: 77.0851,
            deliveryRadiusKm: 8,
            isActive: true,
            rating: 4.8,
          },
          deliveryPartner: null,
        };
      } else if (userId === 'demo-customer-id') {
        return {
          id: 'demo-customer-id',
          email: 'customer@gmail.com',
          name: 'Aarav Sharma',
          phone: '+91 9876543210',
          role: Role.CUSTOMER,
          addresses: [],
          store: null,
          deliveryPartner: null,
        };
      } else if (userId === 'demo-rider-id') {
        return {
          id: 'demo-rider-id',
          email: 'deliverypartner@gmail.com',
          name: 'Vikram Singh (Rider)',
          phone: '+91 9876543213',
          role: Role.DELIVERY_PARTNER,
          addresses: [],
          store: null,
          deliveryPartner: {
            id: 'demo-dp-1',
            vehicleType: 'EV Bike',
            vehicleNumber: 'HR-26-EE-1024',
            currentLat: 28.4625,
            currentLng: 77.0892,
            isAvailable: true,
          },
        };
      } else {
        return {
          id: 'demo-admin-id',
          email: 'admin@gmail.com',
          name: 'System Administrator',
          phone: '+91 9876543211',
          role: Role.ADMIN,
          addresses: [],
          store: null,
          deliveryPartner: null,
        };
      }
    }

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          addresses: true,
          storeStaff: {
            include: { store: true },
          },
          deliveryPartner: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        addresses: user.addresses,
        store: user.storeStaff[0]?.store || null,
        deliveryPartner: user.deliveryPartner || null,
      };
    } catch {
      // Demo fallback if database unreachable
      if (userId === 'demo-merchant-id') {
        return {
          id: 'demo-merchant-id',
          email: 'merchant@gmail.com',
          name: 'Rajesh Kumar (Merchant)',
          phone: '+91 9876543212',
          role: Role.SHOPKEEPER,
          addresses: [],
          store: {
            id: 'demo-store-1',
            name: 'Prerna Fresh Mart - DLF Phase 4',
            slug: 'prerna-fresh-mart-dlf-phase-4',
            address: 'Shop 12, Galleria Market, DLF Phase 4, Gurugram',
            city: 'Gurugram',
            state: 'Haryana',
            postalCode: '122002',
            latitude: 28.4682,
            longitude: 77.0851,
            deliveryRadiusKm: 8,
            isActive: true,
            rating: 4.8,
          },
          deliveryPartner: null,
        };
      } else if (userId === 'demo-customer-id') {
        return {
          id: 'demo-customer-id',
          email: 'customer@gmail.com',
          name: 'Aarav Sharma',
          phone: '+91 9876543210',
          role: Role.CUSTOMER,
          addresses: [],
          store: null,
          deliveryPartner: null,
        };
      } else if (userId === 'demo-rider-id') {
        return {
          id: 'demo-rider-id',
          email: 'deliverypartner@gmail.com',
          name: 'Vikram Singh (Rider)',
          phone: '+91 9876543213',
          role: Role.DELIVERY_PARTNER,
          addresses: [],
          store: null,
          deliveryPartner: {
            id: 'demo-dp-1',
            vehicleType: 'EV Bike',
            vehicleNumber: 'HR-26-EE-1024',
            currentLat: 28.4625,
            currentLng: 77.0892,
            isAvailable: true,
          },
        };
      } else {
        return {
          id: 'demo-admin-id',
          email: 'admin@gmail.com',
          name: 'System Administrator',
          phone: '+91 9876543211',
          role: Role.ADMIN,
          addresses: [],
          store: null,
          deliveryPartner: null,
        };
      }
    }
  }

  async revokeRefreshToken(token: string) {
    await this.prisma.refreshToken.updateMany({
      where: { token, revoked: false },
      data: { revoked: true },
    });
  }

  async firebaseLogin(input: {
    idToken: string;
    role?: 'CUSTOMER' | 'SHOPKEEPER' | 'DELIVERY_PARTNER';
    phone?: string;
    vehicleType?: string;
    vehicleNumber?: string;
    storeName?: string;
    storeAddress?: string;
    storeCity?: string;
    storePostalCode?: string;
  }) {
    const idToken = typeof input === 'string' ? input : input?.idToken;
    if (!idToken || typeof idToken !== 'string') {
      throw new BadRequestException('Firebase idToken is required');
    }

    const requestedRole: Role =
      input?.role === 'SHOPKEEPER'
        ? Role.SHOPKEEPER
        : input?.role === 'DELIVERY_PARTNER'
        ? Role.DELIVERY_PARTNER
        : Role.CUSTOMER;

    const cleanPhone = input?.phone?.trim() || null;
    const cleanVehicleType = input?.vehicleType?.trim() || 'Motorcycle';
    const cleanVehicleNumber = input?.vehicleNumber?.trim().toUpperCase() || null;
    const cleanStoreName = input?.storeName?.trim() || null;
    const cleanStoreAddress = input?.storeAddress?.trim() || null;
    const cleanStoreCity = input?.storeCity?.trim() || 'Gurugram';
    const cleanStorePostalCode = input?.storePostalCode?.trim() || '122001';

    const firebaseApiKey =
      process.env.FIREBASE_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      'AIzaSyAqFoF-xKYSq3GQwkx8uIFyKEEqIbxrb_s';

    let fbUser: { email?: string; displayName?: string; localId?: string } | null = null;
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      );
      if (!resp.ok) {
        throw new UnauthorizedException('Invalid Firebase token');
      }
      const data: any = await resp.json();
      fbUser = data?.users?.[0] || null;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Could not verify Firebase token');
    }

    if (!fbUser?.email) {
      throw new UnauthorizedException('Firebase account does not have a verified email');
    }

    const email = fbUser.email.toLowerCase();
    const displayName = fbUser.displayName?.trim() || email.split('@')[0];

    if (!this.prisma.isConnected) {
      const demoUser = {
        id: `firebase-${fbUser.localId || Date.now()}`,
        email,
        name: displayName,
        phone: cleanPhone,
        role: requestedRole,
        store:
          requestedRole === Role.SHOPKEEPER
            ? {
                id: `store-${Date.now()}`,
                name: cleanStoreName || `${displayName}'s Store`,
                address: cleanStoreAddress || 'Local Market',
                city: cleanStoreCity,
                postalCode: cleanStorePostalCode,
              }
            : null,
        deliveryPartner:
          requestedRole === Role.DELIVERY_PARTNER
            ? {
                id: `dp-${Date.now()}`,
                vehicleType: cleanVehicleType,
                vehicleNumber: cleanVehicleNumber,
                isAvailable: true,
              }
            : null,
      };
      const tokens = await this.generateTokens(demoUser.id, demoUser.email, demoUser.role);
      return { user: demoUser, ...tokens };
    }

    let user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        storeStaff: { include: { store: true } },
        deliveryPartner: true,
      },
    });

    if (!user) {
      const randomPass = crypto.randomBytes(24).toString('hex');
      const passwordHash = await bcrypt.hash(randomPass, 10);

      user = await this.prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: displayName,
            phone: cleanPhone,
            role: requestedRole,
            isActive: true,
            ...(requestedRole === Role.CUSTOMER ? { cart: { create: {} } } : {}),
            ...(requestedRole === Role.DELIVERY_PARTNER
              ? {
                  deliveryPartner: {
                    create: {
                      vehicleType: cleanVehicleType,
                      vehicleNumber: cleanVehicleNumber,
                      isAvailable: true,
                    },
                  },
                }
              : {}),
          },
          include: {
            storeStaff: { include: { store: true } },
            deliveryPartner: true,
          },
        });

        if (requestedRole === Role.SHOPKEEPER) {
          const storeTitle = cleanStoreName || `${displayName}'s Store`;
          const slugBase = storeTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
          const store = await tx.store.create({
            data: {
              name: storeTitle,
              slug: `${slugBase || 'store'}-${Date.now().toString().slice(-5)}`,
              address: cleanStoreAddress || 'Local Market',
              city: cleanStoreCity,
              state: 'Haryana',
              postalCode: cleanStorePostalCode,
              phone: cleanPhone,
              latitude: 28.4595,
              longitude: 77.0266,
              deliveryRadiusKm: 8,
              isActive: true,
            },
          });
          await tx.storeStaff.create({
            data: {
              userId: createdUser.id,
              storeId: store.id,
              role: 'OWNER',
            },
          });
          return (await tx.user.findUnique({
            where: { id: createdUser.id },
            include: {
              storeStaff: { include: { store: true } },
              deliveryPartner: true,
            },
          }))!;
        }

        return createdUser;
      });
    } else {
      if (!user.isActive) {
        throw new UnauthorizedException('Your account has been deactivated. Contact support.');
      }

      // Allow switching role (except ADMIN) or updating missing profile details when logging in via Google
      const effectiveRole =
        user.role === Role.ADMIN ? Role.ADMIN : input?.role ? requestedRole : user.role;

      user = await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user!.id },
          data: {
            ...(cleanPhone ? { phone: cleanPhone } : {}),
            ...(user!.role !== Role.ADMIN && input?.role ? { role: effectiveRole } : {}),
          },
        });

        if (effectiveRole === Role.DELIVERY_PARTNER) {
          if (user!.deliveryPartner) {
            await tx.deliveryPartner.update({
              where: { id: user!.deliveryPartner.id },
              data: {
                ...(input?.vehicleType ? { vehicleType: cleanVehicleType } : {}),
                ...(cleanVehicleNumber ? { vehicleNumber: cleanVehicleNumber } : {}),
              },
            });
          } else {
            await tx.deliveryPartner.create({
              data: {
                userId: user!.id,
                vehicleType: cleanVehicleType,
                vehicleNumber: cleanVehicleNumber,
                isAvailable: true,
              },
            });
          }
        }

        if (effectiveRole === Role.SHOPKEEPER && user!.storeStaff.length === 0) {
          const storeTitle = cleanStoreName || `${displayName}'s Store`;
          const slugBase = storeTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
          const store = await tx.store.create({
            data: {
              name: storeTitle,
              slug: `${slugBase || 'store'}-${Date.now().toString().slice(-5)}`,
              address: cleanStoreAddress || 'Local Market',
              city: cleanStoreCity,
              state: 'Haryana',
              postalCode: cleanStorePostalCode,
              phone: cleanPhone,
              latitude: 28.4595,
              longitude: 77.0266,
              deliveryRadiusKm: 8,
              isActive: true,
            },
          });
          await tx.storeStaff.create({
            data: {
              userId: user!.id,
              storeId: store.id,
              role: 'OWNER',
            },
          });
        }

        return (await tx.user.findUnique({
          where: { id: user!.id },
          include: {
            storeStaff: { include: { store: true } },
            deliveryPartner: true,
          },
        }))!;
      });
    }

    const tokens = await this.generateTokens(user.id, user.email, user.role);
    const refreshTokenExpiresAt = new Date();
    refreshTokenExpiresAt.setDate(refreshTokenExpiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        token: tokens.refreshToken,
        userId: user.id,
        expiresAt: refreshTokenExpiresAt,
      },
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        store: user.storeStaff[0]?.store || null,
        deliveryPartner: user.deliveryPartner || null,
      },
      ...tokens,
    };
  }

  private async generateTokens(userId: string, email: string, role: string) {
    const payload = { sub: userId, email, role };

    const accessToken = this.jwtService.sign(payload, {
      secret: jwtConstants.secret,
      expiresIn: '1h',
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: jwtConstants.refreshSecret,
      expiresIn: '7d',
    });

    return {
      accessToken,
      refreshToken,
    };
  }
}
