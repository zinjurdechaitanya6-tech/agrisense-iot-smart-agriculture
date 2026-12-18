import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtPayload } from '../auth/jwt.strategy';
import { AuthUser, DevicesService } from '../devices/devices.service';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthUser;
  };
}

@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: '*' },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly devicesService: DevicesService,
  ) {}

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      client.data.user = {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      await client.join(`user:${payload.sub}`);
      this.logger.debug(`WebSocket connected: client=${client.id}`);
    } catch {
      this.logger.warn(`Rejected unauthenticated WebSocket connection: client=${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    this.logger.debug(`WebSocket disconnected: client=${client.id}`);
  }

  @SubscribeMessage('subscribe:device')
  async handleSubscribeDevice(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { deviceId?: string },
  ): Promise<{ subscribed: boolean; deviceId?: string; error?: string }> {
    const user = client.data.user;
    if (!user || !body?.deviceId) {
      return { subscribed: false, error: 'Unauthorized or missing deviceId' };
    }

    try {
      const device = await this.devicesService.findOneForUser(body.deviceId, user);
      await client.join(`device:${device.deviceId}`);
      return { subscribed: true, deviceId: device.deviceId };
    } catch {
      return { subscribed: false, error: 'Forbidden or device not found' };
    }
  }

  emitToDevice(deviceUid: string, event: string, payload: Record<string, unknown>): void {
    if (!this.server) return;
    this.server.to(`device:${deviceUid}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: Record<string, unknown>): void {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }
}
