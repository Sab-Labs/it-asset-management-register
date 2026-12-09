import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { unauthenticated } from '../common/app-error';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { APP_CONFIG } from '../config/app-config';
import type { AppConfig } from '../config/app-config';
import {
  clearSessionCookies,
  readCookie,
  REFRESH_COOKIE_NAME,
  setSessionCookies,
} from './auth-cookies';
import { AuthUserRepository } from './auth-user.repository';
import {
  AllowPendingPasswordChange,
  CurrentUser,
  Public,
  StrictRateLimit,
} from './auth.decorators';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CurrentUserResponseDto } from './dto/current-user-response.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordUseCase } from './use-cases/change-password.use-case';
import { LoginUseCase } from './use-cases/login.use-case';
import { LogoutUseCase } from './use-cases/logout.use-case';
import { RefreshSessionUseCase } from './use-cases/refresh-session.use-case';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly refreshSessionUseCase: RefreshSessionUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly changePasswordUseCase: ChangePasswordUseCase,
    private readonly users: AuthUserRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('login')
  @Public()
  @StrictRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in. Sets the session cookies.' })
  @ApiOkResponse({ type: CurrentUserResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({
    type: ErrorResponseDto,
    description:
      'INVALID_CREDENTIALS. The same response for an unknown email, a wrong password, a locked account and a deactivated account.',
  })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async login(
    @Body() body: LoginDto,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CurrentUserResponseDto> {
    const result = await this.loginUseCase.execute(body, getRequestOrigin(request));
    setSessionCookies(response, result.session, this.config);
    return this.readCurrentUser(result.userId);
  }

  @Post('refresh')
  @Public()
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Exchange the refresh cookie for a new session. Rotates the token.' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: 'SESSION_EXPIRED' })
  async refresh(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    try {
      const session = await this.refreshSessionUseCase.execute(
        readCookie(request, REFRESH_COOKIE_NAME),
        getRequestOrigin(request),
      );
      setSessionCookies(response, session, this.config);
    } catch (error: unknown) {
      clearSessionCookies(response, this.config);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out. Revokes the refresh token and clears the cookies.' })
  @ApiNoContentResponse()
  async logout(
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.logoutUseCase.execute(
      readCookie(request, REFRESH_COOKIE_NAME),
      getRequestOrigin(request),
    );
    clearSessionCookies(response, this.config);
  }

  @Get('me')
  @AllowPendingPasswordChange()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'The signed-in user, with roles and permissions.' })
  @ApiOkResponse({ type: CurrentUserResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  getCurrentUser(@CurrentUser() auth: AuthContext): Promise<CurrentUserResponseDto> {
    return this.readCurrentUser(auth.userId);
  }

  @Post('change-password')
  @AllowPendingPasswordChange()
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Change your own password. Ends your other sessions.' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'INVALID_CURRENT_PASSWORD, WEAK_PASSWORD or PASSWORD_UNCHANGED',
  })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async changePassword(
    @CurrentUser() auth: AuthContext,
    @Body() body: ChangePasswordDto,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const session = await this.changePasswordUseCase.execute(auth, body, getRequestOrigin(request));
    setSessionCookies(response, session, this.config);
  }

  private async readCurrentUser(userId: string): Promise<CurrentUserResponseDto> {
    const user = await this.users.findCurrentUser(userId);
    if (user === undefined) {
      throw unauthenticated();
    }
    return new CurrentUserResponseDto(user);
  }
}
