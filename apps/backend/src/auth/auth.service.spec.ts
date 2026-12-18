import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
  const mockJwt = {
    signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(mockPrisma as any, mockJwt as unknown as JwtService);
  });

  it('registers a user with hashed password and returns JWT', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockImplementation(async ({ data }) => ({
      id: 'user-uuid-1',
      email: data.email,
      name: data.name,
      role: data.role,
      createdAt: new Date(),
    }));

    const res = await service.register({
      email: 'Operator@AgriSense.local',
      password: 'Password123!',
      name: 'Alice',
    });

    expect(res.accessToken).toBe('signed-jwt-token');
    expect(res.user.email).toBe('operator@agrisense.local');
    expect(res.user.role).toBe(UserRole.OPERATOR);
    const createdArg = mockPrisma.user.create.mock.calls[0][0].data;
    expect(createdArg.passwordHash).not.toBe('Password123!');
    expect(await bcrypt.compare('Password123!', createdArg.passwordHash)).toBe(true);
  });

  it('rejects duplicate email registration', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(
      service.register({ email: 'dup@test.com', password: 'Password123!', name: 'Dup' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid password on login', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 10);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'u1@test.com',
      passwordHash: hash,
      role: UserRole.OPERATOR,
    });

    await expect(
      service.login({ email: 'u1@test.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
