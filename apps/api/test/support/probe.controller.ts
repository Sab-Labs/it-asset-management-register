import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { CurrentUser, Public, RequirePermissions } from '../../src/auth/auth.decorators';
import type { AuthContext } from '../../src/common/app-request';

class ProbeWriteDto {
  @IsString()
  @MaxLength(1_000_000)
  note!: string;
}

/**
 * Test-only endpoints that exist to exercise the global guards, pipes and filters
 * independently of any real feature.
 */
@Controller('probe')
export class ProbeController {
  @Get('authenticated')
  getAuthenticated(@CurrentUser() auth: AuthContext): { userId: string } {
    return { userId: auth.userId };
  }

  /** A mistake a developer could make: asking for the caller on an endpoint with no guard. */
  @Get('public-with-current-user')
  @Public()
  getPublicWithCurrentUser(@CurrentUser() auth: AuthContext): { userId: string } {
    return { userId: auth.userId };
  }

  @Get('users-read')
  @RequirePermissions('users.read')
  getUsersRead(): { ok: true } {
    return { ok: true };
  }

  @Post('write')
  write(@Body() body: ProbeWriteDto): { length: number } {
    return { length: body.note.length };
  }

  @Get('crash')
  crash(): never {
    throw new Error('synthetic failure with internal detail C:\\secret\\path');
  }
}
